// Sorts satellite fire detections into what they most likely are, so alerts can focus on fire
// that matters. Server only, runtime-neutral (standard fetch), like firms.ts.
//
// Satellites detect heat, not fire. In winter most California detections are planned burns,
// fires that are already contained, or industrial heat (refineries, power plants) that shows up
// at the same spot day after day. Each detection gets one kind:
//
//   wildfire     near a wildfire that isn't contained yet (CAL FIRE or the national WFIGS list)
//   contained    near a fire contained in the last 14 days (it can smolder for weeks)
//   prescribed   near a planned (prescribed) burn listed by WFIGS: one on its current list, or
//                one started in the last 5 days (burns drop off the current list quickly)
//   steady       hot at this same spot on 5 or more of the last 7 days: likely industrial heat
//   unexplained  none of the above: treat it as a possible new fire
//
// Fail-safe rules:
//   - A check whose data can't be loaded is skipped, so detections stay "unexplained".
//   - A big cluster (10+ detections within ~2 km, or any one over 50 MW) is never put down to a
//     planned burn or steady heat: it stays "unexplained" unless it's near a known wildfire.
//   - The kinds only lower how loudly a detection is announced; none are hidden.

export type FireKind = "wildfire" | "contained" | "prescribed" | "steady" | "unexplained";
/** Kinds that count as a possible threat (badges, caregiver emails). */
export const THREAT_KINDS: readonly FireKind[] = ["wildfire", "unexplained"];

export type TriageChecks = { incidents: boolean; prescribed: boolean; history: boolean };
type Point = { latitude: number; longitude: number; frp: number | null };
type Place = { name: string; lat: number; lng: number; radiusMiles: number; source: string };
export type TriageResult = { kind: FireKind; note: string | null };

const TIMEOUT_MS = 20_000;
const DAY = 86_400_000;
const CALFIRE_URL = "https://incidents.fire.ca.gov/umbraco/api/IncidentApi/List?inactive=true";
const WFIGS_URL = "https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Incident_Locations_Current/FeatureServer/0/query";
const WFIGS_YEAR_URL = "https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Incident_Locations_YearToDate/FeatureServer/0/query";
/** How far back a planned burn on the year-to-date list still explains a detection. */
const RECENT_BURN_DAYS = 5;
const rxName = (s: string) => titleCase(s.replace(/\s+RX$/i, ""));
type Bounds = { south: number; west: number; north: number; east: number };
const envelope = (b: Bounds) => ({
  geometry: [b.west, b.south, b.east, b.north].join(","),
  geometryType: "esriGeometryEnvelope", inSR: "4326", spatialRel: "esriSpatialRelIntersects", returnGeometry: "true", outSR: "4326", f: "json",
});
type ArcGisBody = { features?: { attributes?: Record<string, unknown>; geometry?: { x?: number; y?: number } }[]; error?: unknown };

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const time = (v: unknown) => { const n = typeof v === "number" ? v : Date.parse(str(v)); return Number.isFinite(n) ? n : null; };

function miles(aLat: number, aLng: number, bLat: number, bLng: number) {
  const r = Math.PI / 180, dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** How far from an incident's point its fire can reach: its burned area as a circle, with margin. */
function reachMiles(acres: number | null) {
  const r = acres && acres > 0 ? Math.sqrt(acres / 640 / Math.PI) : 0;
  return Math.min(25, Math.max(3, 1.5 * r + 2));
}

const titleCase = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
const fireName = (s: string) => { const n = titleCase(s.replace(/\s+/g, " ")); return /\bfire$/i.test(n) ? n : `${n} Fire`; };

async function getJson(url: string): Promise<unknown> {
  const r = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

/** CAL FIRE incidents: active ones, and ones contained in the last 14 days. */
async function calFire(now: number): Promise<{ active: Place[]; contained: Place[] }> {
  const body = await getJson(CALFIRE_URL);
  if (!Array.isArray(body)) throw new Error("unexpected CAL FIRE response");
  const active: Place[] = [], contained: Place[] = [];
  for (const raw of body) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const lat = num(r.Latitude), lng = num(r.Longitude), name = str(r.Name);
    if (!name || lat == null || lng == null || (lat === 0 && lng === 0)) continue;
    const place = { name: fireName(name), lat, lng, radiusMiles: reachMiles(num(r.AcresBurned)), source: "CAL FIRE" };
    const pct = num(r.PercentContained);
    if (r.IsActive === true && (pct == null || pct < 100)) active.push(place);
    else {
      const ended = time(r.ExtinguishedDate) ?? time(r.Updated);
      if (ended != null && now - ended <= 14 * DAY) contained.push(place);
    }
  }
  return { active, contained };
}

/** The national interagency list (WFIGS): wildfires on any land, and planned burns. */
async function wfigs(now: number, bounds: Bounds): Promise<{ active: Place[]; contained: Place[]; prescribed: Place[] }> {
  const params = new URLSearchParams({
    ...envelope(bounds), where: "1=1",
    outFields: "IncidentName,IncidentTypeCategory,IncidentSize,PercentContained,ContainmentDateTime,FireOutDateTime",
    resultRecordCount: "2000",
  });
  const body = (await getJson(`${WFIGS_URL}?${params}`)) as ArcGisBody;
  if (body.error || !Array.isArray(body.features)) throw new Error("unexpected WFIGS response");
  const active: Place[] = [], contained: Place[] = [], prescribed: Place[] = [];
  for (const f of body.features) {
    const a = f.attributes ?? {}, lat = num(f.geometry?.y), lng = num(f.geometry?.x), name = str(a.IncidentName);
    if (!name || lat == null || lng == null) continue;
    const type = str(a.IncidentTypeCategory);
    if (type === "RX") { prescribed.push({ name: rxName(name), lat, lng, radiusMiles: 8, source: "WFIGS" }); continue; }
    if (type !== "WF") continue;
    const place = { name: fireName(name), lat, lng, radiusMiles: reachMiles(num(a.IncidentSize)), source: "WFIGS" };
    const out = time(a.FireOutDateTime), containedAt = time(a.ContainmentDateTime), pct = num(a.PercentContained);
    if (out != null) continue;
    if ((pct != null && pct >= 100) || containedAt != null) { if (now - (containedAt ?? now) <= 14 * DAY) contained.push(place); }
    else active.push(place);
  }
  return { active, contained, prescribed };
}

/** Planned burns started in the last few days, from WFIGS's year-to-date list. A burn declared
 *  out more than a day ago no longer explains new heat. */
async function recentBurns(now: number, bounds: Bounds): Promise<Place[]> {
  const since = new Date(now - RECENT_BURN_DAYS * DAY).toISOString().slice(0, 19).replace("T", " ");
  const params = new URLSearchParams({
    ...envelope(bounds), where: `IncidentTypeCategory = 'RX' AND FireDiscoveryDateTime >= TIMESTAMP '${since}'`,
    outFields: "IncidentName,FireOutDateTime", resultRecordCount: "2000",
  });
  const body = (await getJson(`${WFIGS_YEAR_URL}?${params}`)) as ArcGisBody;
  if (body.error || !Array.isArray(body.features)) throw new Error("unexpected WFIGS response");
  const out: Place[] = [];
  for (const f of body.features) {
    const a = f.attributes ?? {}, lat = num(f.geometry?.y), lng = num(f.geometry?.x), name = str(a.IncidentName);
    if (!name || lat == null || lng == null) continue;
    const ended = time(a.FireOutDateTime);
    if (ended != null && now - ended > DAY) continue;
    out.push({ name: rxName(name), lat, lng, radiusMiles: 8, source: "WFIGS" });
  }
  return out;
}

// ---- the 7-day history: which ~400 m cells were hot on which days ----
const CELL = 0.004;
const cellOf = (lat: number, lng: number) => [Math.round(lat / CELL), Math.round(lng / CELL)] as const;
export type History = Map<string, Set<string>>; // "row:col" -> acquisition dates
export function buildHistory(rows: { latitude: number; longitude: number; date: string }[]): History {
  const h: History = new Map();
  for (const r of rows) {
    const [a, b] = cellOf(r.latitude, r.longitude);
    const key = `${a}:${b}`;
    (h.get(key) ?? h.set(key, new Set()).get(key)!).add(r.date);
  }
  return h;
}
function daysSeen(h: History, lat: number, lng: number) {
  const [a, b] = cellOf(lat, lng), days = new Set<string>();
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) h.get(`${a + i}:${b + j}`)?.forEach((d) => days.add(d));
  return days.size;
}

function nearest(places: Place[], lat: number, lng: number) {
  let best: { p: Place; mi: number } | null = null;
  for (const p of places) {
    const mi = miles(lat, lng, p.lat, p.lng);
    if (mi <= p.radiusMiles && (!best || mi < best.mi)) best = { p, mi };
  }
  return best;
}

export type TriageSources = { active: Place[]; contained: Place[]; prescribed: Place[]; history: History | null; checks: TriageChecks };

/** Loads what the checks need. Each source may fail on its own; its check is then skipped. */
export async function loadTriageSources(bounds: Bounds, history: Promise<History>): Promise<TriageSources> {
  const now = Date.now();
  const [cf, wf, rx, hist] = await Promise.allSettled([calFire(now), wfigs(now, bounds), recentBurns(now, bounds), history]);
  const active: Place[] = [], contained: Place[] = [], prescribed: Place[] = [];
  if (cf.status === "fulfilled") { active.push(...cf.value.active); contained.push(...cf.value.contained); }
  if (wf.status === "fulfilled") { active.push(...wf.value.active); contained.push(...wf.value.contained); prescribed.push(...wf.value.prescribed); }
  if (rx.status === "fulfilled") prescribed.push(...rx.value);
  return {
    active, contained, prescribed,
    history: hist.status === "fulfilled" ? hist.value : null,
    checks: { incidents: cf.status === "fulfilled" || wf.status === "fulfilled", prescribed: wf.status === "fulfilled" || rx.status === "fulfilled", history: hist.status === "fulfilled" },
  };
}

/** Sorts each detection. `points` and the result are in the same order. */
export function triage(points: Point[], s: TriageSources): TriageResult[] {
  // Cluster size and peak power around each point (within ~2 km), for the "big fire" rule.
  const big = points.map((p) => {
    let n = 0, peak = p.frp ?? 0;
    for (const q of points) if (Math.abs(q.latitude - p.latitude) < 0.02 && Math.abs(q.longitude - p.longitude) < 0.025) { n++; peak = Math.max(peak, q.frp ?? 0); }
    return n >= 10 || peak >= 50;
  });
  return points.map((p, i) => {
    const wild = nearest(s.active, p.latitude, p.longitude);
    if (wild) return { kind: "wildfire", note: `Near the ${wild.p.name} (${wild.p.source})` };
    if (big[i]) return { kind: "unexplained", note: null };
    const done = nearest(s.contained, p.latitude, p.longitude);
    if (done) return { kind: "contained", note: `Near the ${done.p.name}, which is contained` };
    const rx = nearest(s.prescribed, p.latitude, p.longitude);
    if (rx) return { kind: "prescribed", note: `Near a planned burn (${rx.p.name})` };
    const days = s.history ? daysSeen(s.history, p.latitude, p.longitude) : 0;
    if (days >= 5) return { kind: "steady", note: `Hot at this spot on ${days} of the last 7 days, likely industrial heat` };
    return { kind: "unexplained", note: null };
  });
}
