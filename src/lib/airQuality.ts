// Air quality near home from Open-Meteo's free air quality API (no key, allows browsers).
// Its US AQI comes from the Copernicus CAMS model: an estimate for the area, not a reading
// from a nearby monitor. The page says so and links to AirNow for official monitor data.
// The location is rounded to about 7 miles before it leaves the browser.

export type AirQuality = {
  aqi: number | null;
  pm25: number | null;
  /** Hourly US AQI from the current hour on, local time ("2026-12-24T15:00"). */
  hourly: { time: string; aqi: number | null }[];
  retrievedAt: string;
};

export type AqiLevel = { max: number; label: string; color: string; advice: string; sensitiveAdvice: string };
// EPA AQI categories and their official colors (https://www.airnow.gov/aqi/aqi-basics/).
export const AQI_LEVELS: AqiLevel[] = [
  { max: 50, label: "Good", color: "#00e400", advice: "Air quality is fine for everyone.", sensitiveAdvice: "" },
  { max: 100, label: "Moderate", color: "#ffff00", advice: "Fine for most people.", sensitiveAdvice: "People very sensitive to smoke may want to limit long or hard outdoor activity." },
  { max: 150, label: "Unhealthy for sensitive groups", color: "#ff7e00", advice: "Most people are fine, but sensitive groups should limit time outdoors.", sensitiveAdvice: "Keep time outdoors short, close windows, and run an air purifier if you have one." },
  { max: 200, label: "Unhealthy", color: "#ff0000", advice: "Everyone should limit time outdoors. Keep windows closed.", sensitiveAdvice: "Stay indoors with windows closed and run an air purifier. Wear a well-fitted N95 if you go out." },
  { max: 300, label: "Very unhealthy", color: "#8f3f97", advice: "Stay indoors with windows closed. Wear a well-fitted N95 if you must go out.", sensitiveAdvice: "Stay indoors. If the air inside gets smoky, go to a cleaner-air shelter." },
  { max: Infinity, label: "Hazardous", color: "#7e0023", advice: "Stay indoors. If your home fills with smoke, go to a cleaner-air shelter.", sensitiveAdvice: "Stay indoors. If the air inside gets smoky, go to a cleaner-air shelter." },
];
export const aqiLevel = (aqi: number) => AQI_LEVELS.find((l) => aqi <= l.max) ?? AQI_LEVELS[AQI_LEVELS.length - 1];

const round = (v: number) => Math.round(v * 10) / 10;

export async function fetchAirQuality(lat: number, lng: number, signal?: AbortSignal): Promise<AirQuality> {
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${round(lat)}&longitude=${round(lng)}&current=us_aqi,pm2_5&hourly=us_aqi&forecast_days=2&timezone=America%2FLos_Angeles`;
  let response: Response;
  try {
    response = await fetch(url, { signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error("Air quality data couldn't be reached.");
  }
  const body = (await response.json().catch(() => null)) as { current?: { time?: string; us_aqi?: unknown; pm2_5?: unknown }; hourly?: { time?: unknown; us_aqi?: unknown } } | null;
  if (!response.ok || !body?.current) throw new Error(`Air quality data couldn't be loaded (HTTP ${response.status}).`);
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);
  const times = Array.isArray(body.hourly?.time) ? (body.hourly!.time as unknown[]) : [];
  const values = Array.isArray(body.hourly?.us_aqi) ? (body.hourly!.us_aqi as unknown[]) : [];
  const now = typeof body.current.time === "string" ? body.current.time : "";
  const hourly = times.map((t, i) => ({ time: String(t), aqi: n(values[i]) })).filter((h) => h.time >= now).slice(0, 24);
  return { aqi: n(body.current.us_aqi), pm25: typeof body.current.pm2_5 === "number" ? Math.round(body.current.pm2_5 * 10) / 10 : null, hourly, retrievedAt: new Date().toISOString() };
}

const cache = new Map<string, { at: number; promise: Promise<AirQuality> }>();
/** Shared by the dashboard and the Wildfire Risk page; refreshed after 15 minutes. */
export function getAirQuality(lat: number, lng: number, maxAgeMs = 15 * 60_000) {
  const key = `${round(lat)},${round(lng)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at <= maxAgeMs) return hit.promise;
  const promise = fetchAirQuality(lat, lng);
  cache.set(key, { at: Date.now(), promise });
  promise.catch(() => { if (cache.get(key)?.promise === promise) cache.delete(key); });
  return promise;
}
