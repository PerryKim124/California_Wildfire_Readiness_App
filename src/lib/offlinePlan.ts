import { createContext, useContext, useSyncExternalStore } from "react";
import { deviceKey } from "./deviceStorage";
import { normalizeProfile, type HouseholdProfile } from "./household";

// A copy of a signed-in household's saved plan, kept on this device so it can be read with no
// internet connection, including after the app is closed and reopened.
//
// Stored in localStorage, not IndexedDB: it's read synchronously while the app starts, before
// supabase-js has decided whether the session still works (offline, with an expired access token,
// that takes it about 25 seconds); it sits next to the Supabase session it depends on, so the two
// are cleared together; and a plan is tens of kilobytes, far below localStorage's limit.
//
// The copy is only shown to the account it belongs to (checked against the session Supabase keeps
// in storage), never edited, and never sent anywhere. It's removed when that account signs out
// (online or offline), when Supabase says the session is no longer valid, or from Settings.

export type OfflinePlan = { version: 1; userId: string; savedAt: string; profile: HouseholdProfile; name: string };

const KEY = deviceKey("offlinePlan");
const ENABLED_KEY = deviceKey("offlineEnabled");
const CHANGED = "readyca-offline-plan";

let lastWriteFailed = false;
const changed = () => { if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGED)); };

/** False when someone turned offline storage off on this device (Settings). On by default. */
export function offlineStorageEnabled(): boolean {
  try { return localStorage.getItem(ENABLED_KEY) !== "0"; } catch { return false; }
}

export function setOfflineStorageEnabled(on: boolean) {
  try { if (on) localStorage.removeItem(ENABLED_KEY); else localStorage.setItem(ENABLED_KEY, "0"); } catch { /* storage blocked */ }
  if (!on) removeOfflinePlan(); else changed();
}

/** The saved copy, or null if there is none, storage is off or blocked, or what's stored is unusable. */
export function readOfflinePlan(): OfflinePlan | null {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { return null; }
  if (!raw) return null;
  if (!offlineStorageEnabled()) { removeOfflinePlan(); return null; }
  try {
    const v = JSON.parse(raw) as Partial<OfflinePlan> | null;
    // Only this format is understood; anything else (older, newer, or damaged) is discarded.
    if (!v || v.version !== 1 || typeof v.userId !== "string" || !v.userId || typeof v.savedAt !== "string" || Number.isNaN(Date.parse(v.savedAt)) || !v.profile || typeof v.profile !== "object") throw new Error("unusable");
    return { version: 1, userId: v.userId, savedAt: v.savedAt, profile: normalizeProfile(v.profile), name: typeof v.name === "string" ? v.name : "" };
  } catch {
    removeOfflinePlan();
    return null;
  }
}

/** Saves the copy for a signed-in account. Returns false if storage is off, full, or blocked. */
export function writeOfflinePlan(userId: string, profile: HouseholdProfile, name: string): boolean {
  if (!userId || !offlineStorageEnabled()) return false;
  const value: OfflinePlan = { version: 1, userId, savedAt: new Date().toISOString(), profile: normalizeProfile(profile), name };
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
    lastWriteFailed = false;
  } catch {
    // Full or blocked. An older copy for this account would now be out of date, so drop it.
    lastWriteFailed = true;
    try { localStorage.removeItem(KEY); } catch { /* blocked */ }
  }
  changed();
  return !lastWriteFailed;
}

/** Removes the copy from this device. The account's data on the server is untouched. */
export function removeOfflinePlan() {
  try { localStorage.removeItem(KEY); } catch { /* blocked */ }
  changed();
}

/**
 * Which account the Supabase session saved on this device belongs to, without asking the server.
 * Null when there is no saved session (signed out, or Supabase removed it as invalid).
 */
export function storedSessionUserId(storageKey: string | null): string | null {
  if (!storageKey) return null;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const s = JSON.parse(raw) as { access_token?: unknown; refresh_token?: unknown; user?: { id?: unknown } } | null;
    if (!s || typeof s.access_token !== "string" || typeof s.refresh_token !== "string") return null;
    if (typeof s.user?.id === "string" && s.user.id) return s.user.id;
    // Fall back to the token's subject.
    const payload = JSON.parse(atob(s.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as { sub?: unknown };
    return typeof payload.sub === "string" && payload.sub ? payload.sub : null;
  } catch { return null; }
}

// ---- for Settings ------------------------------------------------------------------

export type OfflinePlanInfo = { enabled: boolean; userId: string | null; savedAt: string | null; writeFailed: boolean };
let cached: OfflinePlanInfo = { enabled: true, userId: null, savedAt: null, writeFailed: false };
function snapshot(): OfflinePlanInfo {
  let savedAt: string | null = null, userId: string | null = null;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<OfflinePlan> | null;
    if (v && typeof v.savedAt === "string") { savedAt = v.savedAt; userId = typeof v.userId === "string" ? v.userId : null; }
  } catch { /* shown as no copy */ }
  const next = { enabled: offlineStorageEnabled(), userId, savedAt, writeFailed: lastWriteFailed };
  if (next.enabled !== cached.enabled || next.userId !== cached.userId || next.savedAt !== cached.savedAt || next.writeFailed !== cached.writeFailed) cached = next;
  return cached;
}
const subscribe = (l: () => void) => {
  window.addEventListener(CHANGED, l);
  window.addEventListener("storage", l);
  return () => { window.removeEventListener(CHANGED, l); window.removeEventListener("storage", l); };
};
export const useOfflinePlanInfo = () => useSyncExternalStore(subscribe, snapshot, () => cached);

// ---- what the rest of the app needs to know ------------------------------------------

export type OfflineState = {
  /** True while the app shows the device copy: nothing can be changed. */
  readOnly: boolean;
  /** When the copy being shown was saved (ISO 8601). */
  savedAt: string | null;
  /** Explain that changes are blocked (shown in the offline banner). */
  blocked: () => void;
  /** Leave the copy and go back to the guest view (after it's removed from Settings). */
  leaveCopy: () => void;
  /** Save the copy now, if the plan on screen is this account's and fully saved (Settings). */
  saveCopyNow: () => void;
};
export const OfflineContext = createContext<OfflineState>({ readOnly: false, savedAt: null, blocked: () => {}, leaveCopy: () => {}, saveCopyNow: () => {} });
export const useOffline = () => useContext(OfflineContext);
