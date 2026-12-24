// The household's official evacuation zone, and whether it has a warning or order.
//
// No public source answers both questions for all of California, so this combines two:
//   1. Which zone a home is in: boundary layers some counties publish (ZONE_LAYERS). Elsewhere
//      the person looks their zone up on Genasys Protect and types it in.
//   2. Whether a zone has a warning or order: Cal OES's statewide "California Active Evacuation
//      Zones" layer. It lists only zones with an active status and isn't the authoritative
//      source (counties are), so a zone missing from it must never be described as safe.
//
// Privacy: these services get a rounded box around the home, never its exact position. The
// check for which zone the home falls in runs in the browser.

import type { LatLng } from "./geo";

export type ZoneLevel = "order" | "warning" | "shelter" | "other";
export type ActiveZone = {
  /** Short code, e.g. "SDC-0189". */
  code: string;
  level: ZoneLevel;
  /** The status exactly as published, e.g. "Evacuation Order". */
  status: string;
  county: string;
  /** Why, e.g. "Flooding". */
  reason: string;
  /** When the county last changed this record (ISO 8601), if known. */
  updated: string | null;
};
export type HomeZone = { id: string; publisher: string };

const ACTIVE_LAYER = "https://services.arcgis.com/BLN4oKB0N1YSgvY8/arcgis/rest/services/CA_EVACUATIONS_CalOESHosted_view/FeatureServer/0";

type ZoneLayer = { publisher: string; url: string; where: string; /** west, south, east, north */ bounds: [number, number, number, number] };
// County layers holding every published zone, not just active ones. Checked December 2026.
const ZONE_LAYERS: ZoneLayer[] = [
  { publisher: "San Diego County (SANDAG)", url: "https://geo.sandag.org/server/rest/services/Hosted/Evacuation_Zones/FeatureServer/0", where: "1=1", bounds: [-117.6, 32.53, -116.08, 33.52] },
  { publisher: "Los Angeles County", url: "https://services.arcgis.com/RmCCgQtiZLDCtblq/arcgis/rest/services/Genasys_Evacuation_Zone_Live_Feed/FeatureServer/0", where: "zone_approval='Published'", bounds: [-118.95, 33.29, -117.64, 34.83] },
  { publisher: "City of Riverside", url: "https://services.arcgis.com/Fu2oOWg1Aw7azh41/arcgis/rest/services/Evacuation_Zone_Genasys_RIVCO_Alert_Public_view/FeatureServer/0", where: "zone_appro='Published'", bounds: [-117.68, 33.44, -116, 34.04] },
  { publisher: "Marin County", url: "https://services6.arcgis.com/T8eS7sop5hLmgRRH/arcgis/rest/services/Zonehaven_Marin_zones_240801/FeatureServer/0", where: "zone_appro='Published'", bounds: [-123.03, 37.81, -122.41, 38.33] },
  { publisher: "Monterey County", url: "https://services2.arcgis.com/nOGTdfb4kF4dZljH/arcgis/rest/services/Zonehaven_Evacuation_Zones_Static/FeatureServer/0", where: "zone_appro='Published'", bounds: [-121.98, 35.78, -120.21, 36.92] },
  { publisher: "Napa County", url: "https://gis.napacounty.gov/arcgis/rest/services/Hosted/EvacuationZones_Public/FeatureServer/0", where: "zone_approval_status='Published'", bounds: [-122.65, 38.15, -122.06, 38.87] },
  { publisher: "Inyo County", url: "https://services.arcgis.com/0jRlQ17Qmni5zEMr/arcgis/rest/services/EVAC_Zones/FeatureServer/0", where: "1=1", bounds: [-118.8, 35.78, -115.64, 37.47] },
];

// ---- zone codes ------------------------------------------------------------------------

const FULL_ID = /^US-CA-X[A-Z0-9]{2,3}-/;
const CODE = /^[A-Z]{2,5}-[A-Z0-9]{1,8}(-[A-Z0-9]{1,4})?$/;

/** The short code people see in alerts: "US-CA-XSD-SDC-0189" → "SDC-0189". */
export const zoneCode = (id: string) => id.replace(FULL_ID, "");

/** Reads a zone from what someone typed or pasted (a code, a full id, or a Genasys link); null if it isn't one. */
export function parseZone(input: string): string | null {
  const id = (/\/zones\/([^/?#\s]+)/i.exec(input)?.[1] ?? input).trim().replace(/^zone\s+/i, "").toUpperCase().replace(/\s*[-–—]\s*|\s+/g, "-");
  return CODE.test(zoneCode(id)) ? id : null;
}

/** The zone's own live page when its full id is known, otherwise the address search. */
export const zoneUrl = (id: string | null) => (id && FULL_ID.test(id) ? `https://protect.genasys.com/zones/${encodeURIComponent(id)}` : "https://protect.genasys.com/search");

/** Which home a typed-in zone belongs to: the exact pin, otherwise the city and county. */
export const zonePlaceKey = (home: { lat: number; lng: number } | null, location: { city: string; county: string }) =>
  home ? `${home.lat},${home.lng}` : `${location.city}|${location.county}`;

// ---- geometry --------------------------------------------------------------------------

/** Whether a point is inside a polygon given as [longitude, latitude] rings; inner rings are holes. */
export function insideRings([lat, lng]: LatLng, rings: number[][][]) {
  let inside = false;
  for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** A box that contains the point without revealing where in it the point is. `step` is in degrees. */
export function roundedBox([lat, lng]: LatLng, step: number) {
  const y = Math.round(lat / step) * step, x = Math.round(lng / step) * step;
  return [x - step, y - step, x + step, y + step].map((v) => +v.toFixed(4)).join(",");
}

// ---- fetching --------------------------------------------------------------------------

type Feature = { attributes: Record<string, unknown>; geometry?: { rings?: number[][][] } };

async function getJson(url: string, params?: Record<string, string>): Promise<Record<string, unknown>> {
  const response = await fetch(`${url}?${new URLSearchParams({ ...params, f: "json" })}`, { signal: AbortSignal.timeout(20_000) });
  const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  // ArcGIS reports most failures as HTTP 200 with an `error` in the body.
  if (!response.ok || !body || body.error) throw new Error("The evacuation zone service couldn't be loaded.");
  return body;
}

async function query(layer: string, params: Record<string, string>): Promise<Feature[]> {
  const body = await getJson(`${layer}/query`, { where: "1=1", outFields: "*", outSR: "4326", geometryPrecision: "6", ...params });
  // A cut-off list could be missing this household's zone, so treat it as a failure.
  if (!Array.isArray(body.features) || body.exceededTransferLimit) throw new Error("The evacuation zone service returned an incomplete answer.");
  return body.features as Feature[];
}

const inBox = (box: string) => ({ geometry: box, geometryType: "esriGeometryEnvelope", inSR: "4326", spatialRel: "esriSpatialRelIntersects" });

/** The zone a home is in, or null when no published county layer covers it. */
async function fetchHomeZone(home: LatLng): Promise<HomeZone | null> {
  const layers = ZONE_LAYERS.filter(({ bounds: [w, s, e, n] }) => home[1] >= w && home[1] <= e && home[0] >= s && home[0] <= n);
  const results = await Promise.allSettled(layers.map(async (layer) => {
    const zones = await query(layer.url, { where: layer.where, outFields: "zone_id", ...inBox(roundedBox(home, 0.01)) });
    const hit = zones.find((z) => insideRings(home, z.geometry?.rings ?? []));
    const id = parseZone(String(hit?.attributes.zone_id ?? ""));
    return id ? { id, publisher: layer.publisher } : null;
  }));
  for (const r of results) if (r.status === "fulfilled" && r.value) return r.value;
  if (results.some((r) => r.status === "rejected")) throw new Error("Zone boundaries couldn't be loaded.");
  return null;
}

/** The level for a published status, or null when the zone is back to normal. */
export function zoneLevel(status: string): ZoneLevel | null {
  if (!status || /^normal$/i.test(status)) return null;
  if (/lift|clear|repop|cancel|downgrad/i.test(status)) return "other";
  return /order/i.test(status) ? "order" : /warning/i.test(status) ? "warning" : /shelter/i.test(status) ? "shelter" : "other";
}
const SEVERITY: ZoneLevel[] = ["order", "warning", "shelter", "other"];

function toActive(f: Feature): ActiveZone | null {
  const s = (k: string) => (typeof f.attributes[k] === "string" ? (f.attributes[k] as string).trim() : "");
  const status = s("STATUS"), level = zoneLevel(status), at = f.attributes.EDIT_DATE;
  if (!level) return null;
  return { code: zoneCode(s("ZONE_ID")) || s("ZONE_NAME"), level, status, county: s("COUNTY").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()), reason: s("EVENT_TYPE") || s("NOTES"), updated: typeof at === "number" && at > 0 ? new Date(at).toISOString() : null };
}

export type ZoneStatus = { active: ActiveZone[]; /** When Cal OES's feed last changed. */ feedChanged: string | null; checkedAt: string };

/** Active zones that contain the home or match its zone code, most serious first. */
async function fetchZoneStatus(home: LatLng | null, id: string | null): Promise<ZoneStatus> {
  const [byPlace, byId, layer] = await Promise.all([
    home ? query(ACTIVE_LAYER, inBox(roundedBox(home, 0.1))).then((all) => all.filter((z) => insideRings(home, z.geometry?.rings ?? []))) : [],
    // parseZone only lets letters, digits, and hyphens through, so this is safe to put in the query.
    id ? query(ACTIVE_LAYER, { where: FULL_ID.test(id) ? `ZONE_ID='${id}' OR ZONE_ID='${zoneCode(id)}'` : `ZONE_ID='${id}' OR ZONE_ID LIKE '%-${id}'`, returnGeometry: "false" }) : [],
    getJson(ACTIVE_LAYER).catch(() => null), // only for the feed's age
  ]);
  const seen = new Set<string>();
  const active = [...byPlace, ...byId].map(toActive).filter((z): z is ActiveZone => !!z)
    .filter((z) => { const k = `${z.code}|${z.status}`; return !seen.has(k) && !!seen.add(k); })
    .sort((a, b) => SEVERITY.indexOf(a.level) - SEVERITY.indexOf(b.level));
  const changed = (layer?.editingInfo as { dataLastEditDate?: unknown } | undefined)?.dataLastEditDate;
  return { active, feedChanged: typeof changed === "number" ? new Date(changed).toISOString() : null, checkedAt: new Date().toISOString() };
}

function cached<A extends unknown[], T>(load: (...args: A) => Promise<T>, maxAgeMs: number) {
  const cache = new Map<string, { at: number; promise: Promise<T> }>();
  return (...args: A) => {
    const key = JSON.stringify(args), hit = cache.get(key);
    if (hit && Date.now() - hit.at <= maxAgeMs) return hit.promise;
    const promise = load(...args);
    cache.set(key, { at: Date.now(), promise });
    promise.catch(() => { if (cache.get(key)?.promise === promise) cache.delete(key); });
    return promise;
  };
}
/** How often an open page checks for a new warning or order. Cal OES says it updates every 5 minutes. */
export const ZONE_CHECK_MS = 5 * 60_000;
export const getHomeZone = cached(fetchHomeZone, 24 * 60 * 60_000);
// Slightly under the check interval, so each check really asks again.
export const getZoneStatus = cached(fetchZoneStatus, ZONE_CHECK_MS - 10_000);
