// Wind near home and at nearby fires, from Open-Meteo (free for non-commercial use, no key,
// callable from the browser). Values are weather model estimates, not weather station readings.
//
// Wind direction is where the wind comes FROM: 0 means it blows from the north toward the south.

import { bearingDegrees, milesBetween, type LatLng } from "./geo";

/** Any value Open-Meteo didn't report is null, never 0. */
export type WindReading = {
  /** mph */
  speed: number | null;
  /** Degrees the wind comes FROM, 0–359. */
  from: number | null;
  /** mph */
  gusts: number | null;
  /** Percent. */
  humidity: number | null;
};
/** Readings are in the same order as the points asked for. */
export type WindResult = { readings: WindReading[]; retrievedAt: string };

// ---- direction logic: pure functions, no fetching ------------------------------------

// These thresholds are ReadyCA's display choices, not an official standard.
/** Wind within this many degrees of the fire's bearing counts as blowing toward home. */
export const TOWARD_MAX_DEGREES = 45;
/** Wind at least this many degrees off the fire's bearing counts as blowing away. */
export const AWAY_MIN_DEGREES = 135;
/** Below this speed (mph) no direction is claimed. */
export const LIGHT_WIND_MPH = 5;
/** Closer than this, wind direction isn't used to judge a fire at all. */
export const TOO_CLOSE_MILES = 3;
/** The same limit when home is only known to the city or county center. */
export const TOO_CLOSE_APPROXIMATE_MILES = 10;
/** Detections this close together are treated as one fire. */
export const GROUP_MILES = 3;
/** How many groups of detections to check, nearest first. */
export const MAX_GROUPS = 5;

export type WindEffect = "toward" | "across" | "away" | "light" | "too-close" | "unknown";

const known = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** Smallest angle between two bearings, 0–180. */
export function angleBetween(a: number, b: number) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/** What the wind at a fire means for a home. `fireBearing` is the bearing from home to the fire. */
export function windEffect({ fireBearing, miles, approximate, speed, from }: { fireBearing: number | null; miles: number | null; approximate: boolean; speed: number | null; from: number | null }): WindEffect {
  if (!known(miles)) return "unknown";
  if (miles < (approximate ? TOO_CLOSE_APPROXIMATE_MILES : TOO_CLOSE_MILES)) return "too-close";
  if (!known(speed)) return "unknown";
  if (speed < LIGHT_WIND_MPH) return "light";
  if (!known(from) || !known(fireBearing)) return "unknown";
  // The wind comes from the fire's side of home, so it blows from the fire toward home.
  const diff = angleBetween(from, fireBearing);
  return diff <= TOWARD_MAX_DEGREES ? "toward" : diff >= AWAY_MIN_DEGREES ? "away" : "across";
}

export type FireGroup = { point: LatLng; miles: number; bearing: number };

/** Merges nearby detections and keeps the nearest groups. `fires` must be sorted nearest first,
 *  so each group is represented by its detection closest to home. */
export function groupFires(home: LatLng, fires: { point: LatLng; miles: number }[], radiusMiles: number): FireGroup[] {
  const groups: FireGroup[] = [];
  for (const { point, miles } of fires) {
    if (miles > radiusMiles) break;
    if (groups.some((g) => milesBetween(g.point, point) <= GROUP_MILES)) continue;
    groups.push({ point, miles, bearing: bearingDegrees(home, point) });
    if (groups.length === MAX_GROUPS) break;
  }
  return groups;
}

/** The fire to lead with: the nearest too-close one, else the nearest with wind toward home, else the nearest. */
export const headlineFire = <T extends { effect: WindEffect }>(fires: T[]): T | null =>
  fires.find((f) => f.effect === "too-close") ?? fires.find((f) => f.effect === "toward") ?? fires[0] ?? null;

// ---- data ------------------------------------------------------------------------------

const round = (v: number) => Math.round(v * 10) / 10;

function toReading(raw: unknown): WindReading {
  const c = ((raw as { current?: unknown } | null)?.current ?? {}) as Record<string, unknown>;
  const n = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? v : null);
  const from = n(c.wind_direction_10m, 360);
  return { speed: n(c.wind_speed_10m, 300), from: from == null ? null : from % 360, gusts: n(c.wind_gusts_10m, 300), humidity: n(c.relative_humidity_2m, 100) };
}

export async function fetchWind(points: LatLng[], signal?: AbortSignal): Promise<WindResult> {
  const list = (i: 0 | 1) => points.map((p) => round(p[i])).join(",");
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${list(0)}&longitude=${list(1)}&current=wind_speed_10m,wind_direction_10m,wind_gusts_10m,relative_humidity_2m&wind_speed_unit=mph&timezone=America%2FLos_Angeles`;
  let response: Response;
  try {
    response = await fetch(url, { signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error("Wind data couldn't be reached.");
  }
  const body: unknown = await response.json().catch(() => null);
  // One location comes back as an object, several as an array in the order requested.
  const places = Array.isArray(body) ? body : [body];
  if (!response.ok || !body || places.length !== points.length) throw new Error(`Wind data couldn't be loaded (HTTP ${response.status}).`);
  const readings = places.map(toReading);
  if (readings.every((r) => r.speed == null)) throw new Error("Wind data was empty.");
  return { readings, retrievedAt: new Date().toISOString() };
}

const cache = new Map<string, { at: number; promise: Promise<WindResult> }>();
/** Shared by everything that shows wind; refreshed after 15 minutes. */
export function getWind(points: LatLng[], maxAgeMs = 15 * 60_000) {
  const key = points.map((p) => `${round(p[0])},${round(p[1])}`).join(";");
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at <= maxAgeMs) return hit.promise;
  const promise = fetchWind(points);
  cache.set(key, { at: Date.now(), promise });
  promise.catch(() => { if (cache.get(key)?.promise === promise) cache.delete(key); });
  return promise;
}
