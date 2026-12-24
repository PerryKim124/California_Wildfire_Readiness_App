// CAL FIRE's list of active incidents: named fires with acres burned and containment.
// The browser can't call incidents.fire.ca.gov directly (it allows no other sites), so the
// request goes to /api/calfire, which Netlify (public/_redirects) and the Vite dev server
// (vite.config.ts) forward to CAL FIRE unchanged. No key is needed.

export type Incident = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  acres: number | null;
  /** Percent contained, 0–100, or null when CAL FIRE hasn't reported it. */
  contained: number | null;
  county: string;
  location: string;
  updated: string | null; // ISO 8601
  started: string | null;
  url: string;
};

const ENDPOINT = `${import.meta.env.BASE_URL}api/calfire/List?inactive=false`;
const INCIDENTS_PAGE = "https://www.fire.ca.gov/incidents";

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const iso = (v: unknown) => { const s = str(v); return s && !Number.isNaN(Date.parse(s)) ? s : null; };

function toIncident(raw: unknown): Incident | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const lat = num(r.Latitude), lng = num(r.Longitude), name = str(r.Name);
  // CAL FIRE uses 0,0 for incidents it hasn't placed yet; skip those and anything inactive.
  if (!name || lat == null || lng == null || (lat === 0 && lng === 0) || r.IsActive === false) return null;
  const url = str(r.Url);
  const contained = num(r.PercentContained);
  return {
    id: str(r.UniqueId) || `${name}-${lat}-${lng}`,
    name, lat, lng,
    acres: num(r.AcresBurned),
    contained: contained == null ? null : Math.max(0, Math.min(100, contained)),
    county: str(r.County), location: str(r.Location),
    updated: iso(r.Updated), started: iso(r.Started),
    // Only link to CAL FIRE's own site.
    url: /^https:\/\/(www\.)?fire\.ca\.gov\//.test(url) ? url : INCIDENTS_PAGE,
  };
}

export async function fetchIncidents(signal?: AbortSignal): Promise<{ incidents: Incident[]; retrievedAt: string }> {
  let response: Response;
  try {
    response = await fetch(ENDPOINT, { signal, headers: { Accept: "application/json" } });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error("CAL FIRE's incident list couldn't be reached.");
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(body)) throw new Error(`CAL FIRE's incident list couldn't be loaded (HTTP ${response.status}).`);
  return { incidents: body.map(toIncident).filter((x): x is Incident => x !== null), retrievedAt: new Date().toISOString() };
}

let cached: { at: number; promise: Promise<{ incidents: Incident[]; retrievedAt: string }> } | null = null;
/** Shared between the pages that show incidents; refreshed after five minutes. */
export function getIncidents(maxAgeMs = 5 * 60_000) {
  if (!cached || Date.now() - cached.at > maxAgeMs) {
    const promise = fetchIncidents();
    cached = { at: Date.now(), promise };
    promise.catch(() => { if (cached?.promise === promise) cached = null; });
  }
  return cached.promise;
}
