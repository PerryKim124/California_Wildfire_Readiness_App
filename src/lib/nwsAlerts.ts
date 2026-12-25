// Active National Weather Service alerts for one point (the household's home), from the free
// api.weather.gov service (no key; it allows browser requests). Only alerts that matter for
// wildfire are kept: fire weather, wind, smoke and air quality, extreme heat, and evacuation or
// civil emergency messages. Warnings come before watches and advisories.

export type AlertGroup = "fire" | "wind" | "smoke" | "heat" | "emergency";
export type WeatherAlert = {
  id: string;
  event: string; // e.g. "Red Flag Warning"
  group: AlertGroup;
  /** Warning (act now), watch (be ready), or advisory (be aware). */
  level: "warning" | "watch" | "advisory";
  headline: string;
  description: string;
  instruction: string;
  area: string;
  sender: string;
  starts: string | null; // ISO 8601
  ends: string | null; // ISO 8601
};

/** The NWS forecast page for a point, which lists the hazards in force there. */
export const forecastPage = (lat: number, lng: number) => `https://forecast.weather.gov/MapClick.php?lat=${lat.toFixed(4)}&lon=${lng.toFixed(4)}`;

const EVENTS: Record<string, [AlertGroup, WeatherAlert["level"]]> = {
  "Red Flag Warning": ["fire", "warning"],
  "Fire Warning": ["fire", "warning"],
  "Extreme Fire Danger": ["fire", "warning"],
  "Fire Weather Watch": ["fire", "watch"],
  "Extreme Wind Warning": ["wind", "warning"],
  "High Wind Warning": ["wind", "warning"],
  "High Wind Watch": ["wind", "watch"],
  "Wind Advisory": ["wind", "advisory"],
  "Air Quality Alert": ["smoke", "advisory"],
  "Dense Smoke Advisory": ["smoke", "advisory"],
  "Extreme Heat Warning": ["heat", "warning"],
  "Excessive Heat Warning": ["heat", "warning"],
  "Extreme Heat Watch": ["heat", "watch"],
  "Excessive Heat Watch": ["heat", "watch"],
  "Heat Advisory": ["heat", "advisory"],
  "Evacuation Immediate": ["emergency", "warning"],
  "Civil Emergency Message": ["emergency", "warning"],
  "Shelter In Place Warning": ["emergency", "warning"],
  "Local Area Emergency": ["emergency", "warning"],
};
const ORDER = { warning: 0, watch: 1, advisory: 2 } as const;
const GROUP_ORDER: Record<AlertGroup, number> = { emergency: 0, fire: 1, wind: 2, heat: 3, smoke: 4 };

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const iso = (v: unknown) => { const s = str(v); return s && !Number.isNaN(Date.parse(s)) ? s : null; };

export function parseAlerts(body: unknown, now = Date.now()): { alerts: WeatherAlert[]; other: number } {
  const features = (body as { features?: unknown[] } | null)?.features;
  if (!Array.isArray(features)) throw new Error("The weather service returned an unexpected response.");
  const alerts: WeatherAlert[] = [];
  const seen = new Set<string>();
  let other = 0;
  for (const f of features) {
    const p = ((f as { properties?: Record<string, unknown> })?.properties ?? {}) as Record<string, unknown>;
    const event = str(p.event);
    const kind = EVENTS[event];
    const ends = iso(p.ends) ?? iso(p.expires);
    if (ends && Date.parse(ends) < now) continue; // already over
    if (str(p.status) && str(p.status) !== "Actual") continue; // tests and exercises
    if (!kind) { other++; continue; }
    // Updates of one alert share its event and end time: keep the newest only.
    const key = `${event}|${ends}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const id = str(p.id) || str((f as { id?: unknown }).id) || key;
    alerts.push({
      id, event, group: kind[0], level: kind[1],
      headline: str(p.headline) || event,
      description: str(p.description),
      instruction: str(p.instruction),
      area: str(p.areaDesc),
      sender: str(p.senderName),
      starts: iso(p.onset) ?? iso(p.effective),
      ends,
    });
  }
  alerts.sort((a, b) => ORDER[a.level] - ORDER[b.level] || GROUP_ORDER[a.group] - GROUP_ORDER[b.group]);
  return { alerts, other };
}

const cache = new Map<string, { at: number; request: Promise<{ alerts: WeatherAlert[]; other: number; retrievedAt: string }> }>();
/** Alerts in force at a point; the same point is asked again after five minutes. */
export function getWeatherAlerts(lat: number, lng: number, maxAgeMs = 5 * 60_000) {
  const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at <= maxAgeMs) return hit.request;
  const request = fetch(`https://api.weather.gov/alerts/active?point=${lat.toFixed(4)},${lng.toFixed(4)}`, { headers: { Accept: "application/geo+json" }, signal: AbortSignal.timeout(15_000) })
    .then(async (r) => {
      if (!r.ok) throw new Error(`Weather alerts couldn't be loaded (HTTP ${r.status}).`);
      return { ...parseAlerts(await r.json()), retrievedAt: new Date().toISOString() };
    });
  cache.set(key, { at: Date.now(), request });
  request.catch(() => { if (cache.get(key)?.request === request) cache.delete(key); });
  return request;
}

/** What to do now, for the alerts that call for action. From NWS and CAL FIRE "Ready, Set, Go!". */
export const ALERT_ACTIONS: Record<AlertGroup, string[]> = {
  fire: [
    "Fill your vehicle's tank or charge it, and park facing out.",
    "Charge phones and power banks.",
    "Put your go-bag, medications, and pet carriers by the door.",
    "Review your evacuation routes and meeting point.",
    "Avoid anything that can spark a fire: mowing, welding, campfires, dragging trailer chains.",
  ],
  wind: [
    "Bring in or tie down outdoor furniture and anything that can blow away.",
    "Charge phones and power banks in case the power is shut off.",
    "If a fire starts, it can spread fast: be ready to leave early.",
  ],
  smoke: [
    "Stay indoors with windows and doors closed. Run a HEPA air purifier if you have one.",
    "Wear an N95 mask outside. Keep medications for breathing problems close.",
  ],
  heat: [
    "Drink water and stay in cool rooms during the hottest hours.",
    "Check on older neighbors and anyone who lives alone.",
  ],
  emergency: [
    "Follow the instructions in the message now.",
    "Open your Leave now checklist if you're told to evacuate.",
  ],
};
