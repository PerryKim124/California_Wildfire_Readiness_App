// Server-side access to the NASA FIRMS US/Canada WFS service.
//
// Server only, runtime-neutral (standard fetch, no Node or Deno APIs). It is used by
// the firms-california Supabase Edge Function (Deno) and by the local
// /api/firms/california route in vite.config.ts (Node). The MAP_KEY comes from the
// FIRMS_MAP_KEY environment variable and must never be sent to the browser, logged,
// or included in error messages.
//
// Service details verified against the WFS GetCapabilities and
// DescribeFeatureType responses for USA_contiguous_and_Hawaii, and live requests:
//   - host firms2.modaps.eosdis.nasa.gov (US/Canada MAP_KEYs are rejected by firms.*)
//   - layers fires_modis_24hrs (MODIS) plus fires_snpp_24hrs, fires_noaa20_24hrs and
//     fires_noaa21_24hrs (VIIRS), all for the last 24 hours. MODIS alone misses most
//     small fires: on 2026-12-24 it had 0 detections in California while NOAA-20 and
//     NOAA-21 VIIRS had 89 and 82, so every layer is queried and merged.
//   - default CRS urn:ogc:def:crs:EPSG::4326 (BBOX axis order latitude, longitude)
//   - output format "application/json; subtype=geojson"
//   - attributes: latitude, longitude, brightness, scan, track, acq_date,
//     acq_time, confidence, brightness_2, frp, daynight, acq_datetime. VIIRS layers
//     give confidence as "l" / "n" / "h" (not a percent) and have no daynight.
// Docs: https://firms2.modaps.eosdis.nasa.gov/mapserver/usfs/wfs-info

import { CALIFORNIA_BOUNDARY } from "./california-boundary.ts";
import { CALIFORNIA_PLACES } from "./california-places.ts";
import { buildHistory, loadTriageSources, triage, type FireKind, type History, type TriageChecks } from "./fireTriage.ts";
export { THREAT_KINDS, type FireKind, type TriageChecks } from "./fireTriage.ts";

export type FireDetection = {
  id: string;
  latitude: number;
  longitude: number;
  acquiredAt: string | null; // ISO 8601, UTC
  instrument: string;
  confidence: number | null; // percent, 0–100 (MODIS only)
  /** VIIRS reports a class instead of a percent. */
  confidenceLevel?: "low" | "nominal" | "high" | null;
  brightness: number | null; // Kelvin: MODIS channel 21/22, VIIRS I-4
  brightness2: number | null; // Kelvin: MODIS channel 31, VIIRS I-5
  frp: number | null; // fire radiative power, MW
  daynight: "Day" | "Night" | null;
  nearest: NearestPlace | null;
  /** What it most likely is (see fireTriage.ts). Missing in responses from before this existed. */
  kind?: FireKind;
  /** Why, e.g. "Near a planned burn (…)"; null for "unexplained". */
  note?: string | null;
};

// The closest Census place to a detection, e.g. 9 mi NE of Three Rivers.
export type NearestPlace = { name: string; miles: number; direction: string };

export type FiresResponse = {
  source: { name: string; service: string; layer: string; url: string };
  timeRange: string;
  retrievedAt: string; // when the server received the data from FIRMS (ISO 8601)
  limit: number; // max records requested from FIRMS
  received: number; // records FIRMS returned inside the California bounding box
  outsideCalifornia: number; // in the bounding box but outside the state boundary
  invalid: number; // records skipped for missing or invalid coordinates
  truncated: boolean; // FIRMS returned `limit` records, so some may be missing
  /** Which triage checks could run; a skipped one leaves detections "unexplained". */
  checks?: TriageChecks;
  detections: FireDetection[];
};

const WFS_URL = "https://firms2.modaps.eosdis.nasa.gov/mapserver/wfs/USA_contiguous_and_Hawaii";
const LAYERS = [
  { layer: "ms:fires_noaa20_24hrs", instrument: "VIIRS (NOAA-20)" },
  { layer: "ms:fires_noaa21_24hrs", instrument: "VIIRS (NOAA-21)" },
  { layer: "ms:fires_snpp_24hrs", instrument: "VIIRS (Suomi NPP)" },
  { layer: "ms:fires_modis_24hrs", instrument: "MODIS (Terra/Aqua)" },
] as const;
type Layer = (typeof LAYERS)[number];
/** Last 7 days, used only to spot places that are hot every day (see fireTriage.ts). */
const HISTORY_LAYERS = ["ms:fires_noaa20_7days", "ms:fires_noaa21_7days", "ms:fires_snpp_7days"];
const HISTORY_LIMIT = 20_000;
const CRS = "urn:ogc:def:crs:EPSG::4326";
const LIMIT = 2000;
const TIMEOUT_MS = 20_000;

type Ring = [number, number][]; // [longitude, latitude] pairs
const polygons: Ring[][] = CALIFORNIA_BOUNDARY.geometry.coordinates;

// California's bounding box from the boundary itself, padded slightly so the
// WFS filter never clips a point that the polygon test would keep.
const bounds = (() => {
  let south = 90, west = 180, north = -90, east = -180;
  for (const polygon of polygons) for (const [lon, lat] of polygon[0]) {
    south = Math.min(south, lat); north = Math.max(north, lat);
    west = Math.min(west, lon); east = Math.max(east, lon);
  }
  const pad = 0.05;
  return { south: south - pad, west: west - pad, north: north + pad, east: east + pad };
})();

// Ray casting; the first ring of each polygon is its outline, any others are holes.
function inRing(lon: number, lat: number, ring: Ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function inCalifornia(lat: number, lon: number) {
  if (lat < bounds.south || lat > bounds.north || lon < bounds.west || lon > bounds.east) return false;
  return polygons.some(([outline, ...holes]) => inRing(lon, lat, outline) && !holes.some((h) => inRing(lon, lat, h)));
}

const EARTH_RADIUS_MI = 3958.8;
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const rad = (deg: number) => (deg * Math.PI) / 180;

// Nearest place, treating each place as a circle with its land area so large cities
// aren't beaten by a small neighbor's center point. `miles` is the distance from that
// approximate edge (0 = inside), and `direction` runs from the place to the detection
// (so "NE of Three Rivers" means northeast of town).
export function nearestPlace(lat: number, lon: number): NearestPlace | null {
  let best: { name: string; lat: number; lon: number; edge: number } | null = null;
  for (const [name, plat, plon, radius] of CALIFORNIA_PLACES) {
    const dLat = rad(lat - plat), dLon = rad(lon - plon);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(plat)) * Math.cos(rad(lat)) * Math.sin(dLon / 2) ** 2;
    const edge = Math.max(0, 2 * EARTH_RADIUS_MI * Math.asin(Math.min(1, Math.sqrt(a))) - radius);
    if (!best || edge < best.edge) best = { name, lat: plat, lon: plon, edge };
  }
  if (!best) return null;
  const y = Math.sin(rad(lon - best.lon)) * Math.cos(rad(lat));
  const x = Math.cos(rad(best.lat)) * Math.sin(rad(lat)) - Math.sin(rad(best.lat)) * Math.cos(rad(lat)) * Math.cos(rad(lon - best.lon));
  const bearing = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  return { name: best.name, miles: Math.round(best.edge * 10) / 10, direction: COMPASS[Math.round(bearing / 45) % 8] };
}

export class FirmsError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

function featureUrl(mapKey: string, layer: string, count = LIMIT) {
  const params = new URLSearchParams({
    SERVICE: "WFS",
    REQUEST: "GetFeature",
    VERSION: "2.0.0",
    TYPENAMES: layer,
    STARTINDEX: "0",
    COUNT: String(count),
    SRSNAME: CRS,
    // EPSG:4326 in WFS 2.0 uses latitude/longitude axis order.
    BBOX: [bounds.south, bounds.west, bounds.north, bounds.east].map((n) => n.toFixed(4)).join(",") + "," + CRS,
    OUTPUTFORMAT: "application/json; subtype=geojson",
  });
  // Encode spaces as %20 rather than "+" (literal plus signs are already %2B).
  return `${WFS_URL}/${encodeURIComponent(mapKey)}/?${params.toString().replace(/\+/g, "%20")}`;
}

const num = (value: unknown) => {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

// acq_date is "YYYY-MM-DD" and acq_time is HHMM in UTC (e.g. 930 = 09:30).
function acquiredAt(date: unknown, time: unknown) {
  const hhmm = num(time);
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || hhmm == null) return null;
  const padded = String(Math.trunc(hhmm)).padStart(4, "0");
  const iso = `${date}T${padded.slice(0, 2)}:${padded.slice(2)}:00Z`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

const LEVELS = { l: "low", n: "nominal", h: "high" } as const;

function toDetection(props: Record<string, unknown>, instrument: string): FireDetection | null {
  const latitude = num(props.latitude), longitude = num(props.longitude);
  if (latitude == null || longitude == null || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  const confidence = num(props.confidence);
  const level = typeof props.confidence === "string" ? LEVELS[props.confidence.trim().toLowerCase() as keyof typeof LEVELS] ?? null : null;
  const daynight = props.daynight === "D" ? "Day" : props.daynight === "N" ? "Night" : null;
  const time = acquiredAt(props.acq_date, props.acq_time);
  return {
    id: `${instrument}_${time ?? "unknown"}_${latitude.toFixed(4)}_${longitude.toFixed(4)}`,
    latitude, longitude,
    acquiredAt: time,
    instrument,
    confidence: level == null && confidence != null && confidence >= 0 && confidence <= 100 ? confidence : null,
    confidenceLevel: level,
    brightness: num(props.brightness),
    brightness2: num(props.brightness_2),
    frp: num(props.frp),
    daynight,
    nearest: nearestPlace(latitude, longitude),
  };
}

type Feature = { properties?: Record<string, unknown> };

async function fetchLayer(mapKey: string, layer: string, count = LIMIT): Promise<Feature[]> {
  let response: Response;
  try {
    response = await fetch(featureUrl(mapKey, layer, count), { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    const timedOut = e instanceof Error && e.name === "TimeoutError";
    throw new FirmsError(timedOut ? "NASA FIRMS took too long to respond. Try again shortly." : "Couldn't reach NASA FIRMS. Try again shortly.", 502);
  }

  const text = await response.text();
  if (!response.ok) {
    // FIRMS answers an invalid or over-limit MAP_KEY with 403 and a plain-text message.
    const detail = /transaction limit/i.test(text) ? " The MAP_KEY is invalid or has exceeded its transaction limit." : "";
    throw new FirmsError(`NASA FIRMS rejected the request (HTTP ${response.status}).${detail}`, 502);
  }

  let geojson: { features?: Feature[] };
  try {
    geojson = JSON.parse(text);
  } catch {
    // WFS errors (e.g. an OGC ExceptionReport) come back as XML with HTTP 200.
    throw new FirmsError("NASA FIRMS returned an unexpected response instead of fire data.", 502);
  }
  return Array.isArray(geojson.features) ? geojson.features : [];
}

export async function fetchCaliforniaFires(mapKey: string | undefined): Promise<FiresResponse> {
  if (!mapKey) throw new FirmsError("Fire data isn't configured: the server is missing FIRMS_MAP_KEY.", 503);

  // Every satellite, in parallel. One layer failing doesn't hide the others' fires;
  // only if all fail is the request an error (the first layer's error is reported).
  // The triage data loads at the same time (it never delays or fails the detections).
  const history: Promise<History> = Promise.allSettled(HISTORY_LAYERS.map((l) => fetchLayer(mapKey, l, HISTORY_LIMIT))).then((rs) => {
    if (rs.every((r) => r.status === "rejected")) throw new Error("no history");
    const rows: { latitude: number; longitude: number; date: string }[] = [];
    for (const r of rs) if (r.status === "fulfilled") for (const f of r.value) {
      const p = f.properties ?? {}, lat = num(p.latitude), lng = num(p.longitude);
      if (lat != null && lng != null && typeof p.acq_date === "string") rows.push({ latitude: lat, longitude: lng, date: p.acq_date });
    }
    return buildHistory(rows);
  });
  const sources = loadTriageSources(bounds, history);
  const results = await Promise.allSettled(LAYERS.map((l) => fetchLayer(mapKey, l.layer)));
  if (results.every((r) => r.status === "rejected")) throw (results[0] as PromiseRejectedResult).reason;
  const used = LAYERS.filter((_, i) => results[i].status === "fulfilled");

  const detections: FireDetection[] = [];
  const seen = new Set<string>();
  let invalid = 0, outsideCalifornia = 0, received = 0, truncated = false;
  for (const [i, result] of results.entries()) {
    if (result.status !== "fulfilled") continue;
    received += result.value.length;
    if (result.value.length >= LIMIT) truncated = true;
    for (const feature of result.value) {
      const detection = feature?.properties ? toDetection(feature.properties, LAYERS[i].instrument) : null;
      if (!detection) { invalid++; continue; }
      if (!inCalifornia(detection.latitude, detection.longitude)) { outsideCalifornia++; continue; }
      if (seen.has(detection.id)) continue;
      seen.add(detection.id);
      detections.push(detection);
    }
  }

  const s = await sources;
  triage(detections, s).forEach((r, i) => { detections[i].kind = r.kind; detections[i].note = r.note; });

  return {
    source: { name: "NASA FIRMS (LANCE) US/Canada", service: "WFS · USA_contiguous_and_Hawaii", layer: used.map((l) => l.layer).join(", "), url: "https://firms2.modaps.eosdis.nasa.gov/usfs/" },
    timeRange: "Last 24 hours",
    retrievedAt: new Date().toISOString(),
    limit: LIMIT,
    received,
    outsideCalifornia,
    invalid,
    truncated,
    checks: s.checks,
    detections,
  };
}
