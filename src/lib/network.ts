import { useSyncExternalStore } from "react";

// Whether ReadyCA can reach the internet. navigator.onLine is only a hint: it can say "online" on
// a captive portal or a dead connection, so a request that fails or hangs also marks the app
// offline, and the next successful request (or the browser's "online" event) clears it.

/** Error text the live-data hooks use when they skipped loading because the app is offline. */
export const OFFLINE = "offline";

let failed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const browserOnline = () => typeof navigator === "undefined" || navigator.onLine !== false;
export const isOnline = () => browserOnline() && !failed;

/** A request couldn't reach the server (network error or timeout). */
export function markNetworkFailure() { if (!failed) { failed = true; emit(); } }
/** A request reached the server. */
export function markNetworkOk() { if (failed) { failed = false; emit(); } }

if (typeof window !== "undefined") {
  window.addEventListener("online", () => { failed = false; emit(); });
  window.addEventListener("offline", emit);
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useOnline = () => useSyncExternalStore(subscribe, isOnline, () => true);
/** Only the browser's own signal. Safety data (fires, incidents) skips loading on this alone, so
 *  one failed save elsewhere can never stop fire detections from loading. */
export const useBrowserOnline = () => useSyncExternalStore(subscribe, browserOnline, () => true);

// Whether the app has edits that aren't saved yet, so a "new version" reload can warn first.
let unsaved = false;
export const setUnsavedChanges = (v: boolean) => { unsaved = v; };
export const hasUnsavedChanges = () => unsaved;

export class TimeoutError extends Error {
  constructor(what: string) { super(`${what} took too long. Check your connection.`); this.name = "TimeoutError"; }
}

/** Rejects with TimeoutError if `promise` hasn't settled after `ms`. */
export function withTimeout<T>(promise: PromiseLike<T>, ms: number, what = "The request"): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError(what)), ms);
    promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

/** fetch that gives up after `ms`, so a connection that accepts requests but never answers can't hang the app. */
export function fetchWithTimeout(ms: number): typeof fetch {
  return (input, init) => {
    const timeout = AbortSignal.timeout(ms);
    const signal = init?.signal ? anySignal([init.signal, timeout]) : timeout;
    return fetch(input, { ...init, signal });
  };
}

function anySignal(signals: AbortSignal[]): AbortSignal {
  if ("any" in AbortSignal) return AbortSignal.any(signals);
  const c = new AbortController();
  for (const s of signals) {
    if (s.aborted) { c.abort(s.reason); break; }
    s.addEventListener("abort", () => c.abort(s.reason), { once: true });
  }
  return c.signal;
}
