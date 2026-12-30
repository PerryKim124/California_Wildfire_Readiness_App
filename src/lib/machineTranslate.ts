// Machine translation for text that has no hand-written translation: Advisor answers,
// game content, map popups, and interface strings not yet in a dictionary.
//
// Providers, in order:
//   1. On-device: the browser's built-in Translator API (Chrome 138+). Free, works offline
//      once the language pack is downloaded, and the text never leaves the device.
//   2. Server: the `translate` Supabase Edge Function, or /api/translate from the Vite dev
//      and preview servers (both call Google Cloud Translation with a server-side key).
//   3. None: callers keep the English text.
//
// Results are cached in memory and in localStorage (per language), so a page that has been
// translated once shows up translated immediately next time.
//
// Household data is never sent or cached: personal values are swapped for tokens first (see
// personalText.ts), and clearTranslationCache() empties the cache when an account is deleted.

import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { deviceKey } from "./deviceStorage";
import { hasWords, mask, unmask } from "./personalText";
import type { TranslateResponse } from "../../supabase/functions/_shared/translate.ts";

/** A language's codes for each provider: BCP 47 for the browser, Google's code for the server. */
export type MtCodes = { device: string; server: string };
export const ENGLISH: MtCodes = { device: "en", server: "en" };
export type MtProvider = "device" | "server" | "none";

// ---- Provider 1: the browser's built-in Translator ---------------------------------------

type DeviceTranslator = { translate(text: string): Promise<string> };
type TranslatorStatic = {
  availability(o: { sourceLanguage: string; targetLanguage: string }): Promise<"unavailable" | "downloadable" | "downloading" | "available">;
  create(o: { sourceLanguage: string; targetLanguage: string }): Promise<DeviceTranslator>;
};
const deviceApi = (): TranslatorStatic | null => (globalThis as { Translator?: TranslatorStatic }).Translator ?? null;

const devicePairs = new Map<string, Promise<DeviceTranslator | null>>();
function deviceTranslator(from: string, to: string, allowDownload = false): Promise<DeviceTranslator | null> {
  const key = `${from}>${to}`;
  const cached = devicePairs.get(key);
  if (cached) return cached;
  const api = deviceApi();
  if (!api) return Promise.resolve(null);
  const attempt = api.availability({ sourceLanguage: from, targetLanguage: to }).then(
    (state) => (state === "available" || (allowDownload && state !== "unavailable") ? api.create({ sourceLanguage: from, targetLanguage: to }) : null),
  ).catch(() => null);
  // Only remember successes and definite "unavailable": a pack that needs downloading may
  // become usable after the person picks the language (a click lets the download start).
  attempt.then((t) => { if (!t) devicePairs.delete(key); });
  devicePairs.set(key, attempt);
  return attempt;
}

/**
 * Call from a click handler when a language is chosen: browsers only download a translation
 * pack in response to a user action. Safe to call for any language.
 */
export function prepareLanguage(to: MtCodes) {
  if (to.device === "en" || !deviceApi()) return;
  devicePairs.delete(`en>${to.device}`);
  void deviceTranslator("en", to.device, true);
  void deviceTranslator(to.device, "en", true);
}

// ---- Provider 2: the server (Edge Function, then the local dev route) ---------------------

const EDGE_FUNCTION = "translate";
const LOCAL_ENDPOINT = `${import.meta.env.BASE_URL}api/translate`;
/** Set when the server says translation isn't configured, so it isn't asked again this session. */
let serverOff = false;
class NotAvailable extends Error {}

async function fromEdgeFunction(body: object): Promise<string[]> {
  const { data, error } = await supabase!.functions.invoke(EDGE_FUNCTION, { body, timeout: 20_000 });
  if (!error) return (data as TranslateResponse).translations;
  if (error instanceof FunctionsHttpError) {
    const response = error.context as Response;
    const payload = await response.json().catch(() => null);
    if (response.status === 503 || (response.status === 404 && payload?.code === "NOT_FOUND")) throw new NotAvailable();
    throw new Error(payload?.error ?? `Translation failed (HTTP ${response.status}).`);
  }
  throw new NotAvailable(); // project unreachable: try the local route
}

async function fromLocalRoute(body: object): Promise<string[]> {
  const response = await fetch(LOCAL_ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
  const payload = await response.json().catch(() => null);
  // A static host has no /api route (404, or an HTML page that isn't JSON).
  if (response.status === 503 || response.status === 404 || !payload) throw new NotAvailable();
  if (!response.ok) throw new Error(payload.error ?? `Translation failed (HTTP ${response.status}).`);
  return (payload as TranslateResponse).translations;
}

async function serverTranslate(texts: string[], from: MtCodes, to: MtCodes): Promise<string[] | null> {
  if (serverOff) return null;
  const body = { q: texts, target: to.server, source: from.server };
  try {
    if (supabase) {
      try { return await fromEdgeFunction(body); } catch (e) { if (!(e instanceof NotAvailable)) throw e; }
    }
    return await fromLocalRoute(body);
  } catch (e) {
    if (e instanceof NotAvailable || e instanceof TypeError) serverOff = true;
    else console.warn("[translate]", e instanceof Error ? e.message : e);
    return null;
  }
}

// ---- Choosing a provider ----------------------------------------------------------------

/** Which provider will translate English into `to`. Resolves quickly; used by Settings too. */
export async function providerFor(to: MtCodes, from: MtCodes = ENGLISH): Promise<MtProvider> {
  if (to.device === from.device) return "none";
  if (await deviceTranslator(from.device, to.device)) return "device";
  if (serverOff) return "none";
  // Probe the server with a tiny request (its answer is cached like any other).
  const probe = await serverTranslate(["Ready"], from, to);
  return probe ? "server" : "none";
}

async function translateNow(texts: string[], from: MtCodes, to: MtCodes): Promise<(string | null)[]> {
  const device = await deviceTranslator(from.device, to.device);
  if (device) {
    const out = await Promise.all(texts.map((t) => device.translate(t).catch(() => null)));
    if (out.every((t) => t !== null)) return out;
    const missing = texts.filter((_, i) => out[i] === null);
    const fill = (await serverTranslate(missing, from, to)) ?? [];
    let j = 0;
    return out.map((t) => t ?? fill[j++] ?? null);
  }
  return (await serverTranslate(texts, from, to)) ?? texts.map(() => null);
}

// ---- Cache --------------------------------------------------------------------------------

const MAX_CACHE_CHARS = 1_500_000; // per language, well inside localStorage limits
const caches = new Map<string, Map<string, string>>();
const saveTimers = new Map<string, number>();
const STORAGE_PREFIX = deviceKey("translations");
// "v2": earlier caches (readyca-mt-<lang>) could hold household text, so they're removed on load.
const CURRENT_PREFIX = `${STORAGE_PREFIX}v2-`;
const storageKey = (lang: string) => `${CURRENT_PREFIX}${lang}`;
/** Bumped by clearTranslationCache, so results requested before it aren't stored after it. */
let cacheEpoch = 0;

function removeStored(which: (key: string) => boolean) {
  try { for (const key of Object.keys(localStorage)) if (key.startsWith(STORAGE_PREFIX) && which(key)) localStorage.removeItem(key); } catch { /* storage unavailable */ }
}
removeStored((key) => !key.startsWith(CURRENT_PREFIX));

function cacheFor(lang: string): Map<string, string> {
  let cache = caches.get(lang);
  if (!cache) {
    cache = new Map();
    try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(storageKey(lang)) ?? "{}") as Record<string, string>)) cache.set(k, v); } catch { /* storage unavailable */ }
    caches.set(lang, cache);
  }
  return cache;
}

function saveSoon(lang: string) {
  window.clearTimeout(saveTimers.get(lang));
  saveTimers.set(lang, window.setTimeout(() => {
    saveTimers.delete(lang);
    const cache = cacheFor(lang);
    // Drop the oldest entries once the cache gets large (Map keeps insertion order).
    let size = 0;
    for (const [k, v] of cache) size += k.length + v.length;
    for (const k of cache.keys()) { if (size <= MAX_CACHE_CHARS) break; size -= k.length + (cache.get(k)?.length ?? 0); cache.delete(k); }
    try { localStorage.setItem(storageKey(lang), JSON.stringify(Object.fromEntries(cache))); } catch { /* full or unavailable */ }
  }, 1500));
}

/** An English → `to` translation that is already cached, or undefined. */
export function cachedTranslation(text: string, to: MtCodes): string | undefined {
  if (to.server === "en") return text;
  const masked = mask(text);
  if (!hasWords(masked)) return text; // only personal values: shown as written
  const hit = cacheFor(to.server).get(masked.text);
  // A translation that lost a value can't be used; the English is shown instead.
  return hit === undefined ? undefined : unmask(hit, masked.values) ?? text;
}

// ---- Batched, cached translation from English ---------------------------------------------

const MAX_BATCH_ITEMS = 100;
const MAX_BATCH_CHARS = 12_000;
type Pending = { text: string; resolve: (t: string | null) => void }[];
const queues = new Map<string, { to: MtCodes; items: Pending; timer: number }>();
const inFlight = new Map<string, Promise<string | null>>();

/**
 * Translate English text into `to`. Requests made close together are sent as one batch.
 * Resolves to null when no provider can translate (the caller keeps the English).
 */
export function translateFromEnglish(text: string, to: MtCodes): Promise<string | null> {
  const hit = cachedTranslation(text, to);
  if (hit !== undefined) return Promise.resolve(hit);
  // From here on only the masked text is used: in the queue, the request, and the cache.
  const masked = mask(text);
  return translateMasked(masked.text, to).then((out) => (out === null ? null : unmask(out, masked.values)));
}

function translateMasked(text: string, to: MtCodes): Promise<string | null> {
  const flightKey = `${to.server}|${text}`;
  const flying = inFlight.get(flightKey);
  if (flying) return flying;
  const promise = new Promise<string | null>((resolve) => {
    let queue = queues.get(to.server);
    if (!queue) {
      queue = { to, items: [], timer: window.setTimeout(() => flush(to.server), 40) };
      queues.set(to.server, queue);
    }
    queue.items.push({ text, resolve });
  });
  inFlight.set(flightKey, promise);
  void promise.finally(() => { if (inFlight.get(flightKey) === promise) inFlight.delete(flightKey); });
  return promise;
}

/**
 * Forget every translation, in memory and on this device (all languages). Text still waiting to
 * be sent is dropped, and answers already on their way are used but not stored. The chosen
 * language isn't changed.
 */
export function clearTranslationCache() {
  cacheEpoch += 1;
  for (const timer of saveTimers.values()) window.clearTimeout(timer);
  saveTimers.clear();
  for (const queue of queues.values()) { window.clearTimeout(queue.timer); for (const item of queue.items) item.resolve(null); }
  queues.clear();
  inFlight.clear();
  caches.clear();
  removeStored(() => true);
}

async function flush(lang: string) {
  const queue = queues.get(lang);
  queues.delete(lang);
  if (!queue) return;
  // Split into batches the server accepts.
  const batches: Pending[] = [];
  let batch: Pending = [], chars = 0;
  for (const item of queue.items) {
    if (batch.length && (batch.length >= MAX_BATCH_ITEMS || chars + item.text.length > MAX_BATCH_CHARS)) { batches.push(batch); batch = []; chars = 0; }
    batch.push(item); chars += item.text.length;
  }
  if (batch.length) batches.push(batch);
  const epoch = cacheEpoch;
  await Promise.all(batches.map(async (items) => {
    const out = await translateNow(items.map((i) => i.text), ENGLISH, queue.to).catch(() => items.map(() => null));
    items.forEach((item, i) => {
      const t = out[i];
      if (t && epoch === cacheEpoch) cacheFor(lang).set(item.text, t);
      item.resolve(t ?? null);
    });
  }));
  if (epoch === cacheEpoch) saveSoon(lang);
}

/**
 * Translate text the person typed (e.g. an Advisor question) into English. Not cached, since
 * it's the person's own words, and household values in it are masked. Resolves to the original text when no provider can translate.
 */
export async function translateToEnglish(text: string, from: MtCodes): Promise<string> {
  if (from.device === "en") return text;
  const masked = mask(text);
  if (!hasWords(masked)) return text;
  const [out] = await translateNow([masked.text], from, ENGLISH).catch(() => [null]);
  return (out ? unmask(out, masked.values) : null) ?? text;
}
