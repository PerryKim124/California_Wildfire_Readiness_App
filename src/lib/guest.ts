import { normalizeProfile, type HouseholdProfile } from "./household";

// What a guest changes in the sample household, kept for this browser tab only, so a refresh
// doesn't undo it. Never used for a signed-in account, and cleared when the tab closes.
const KEY = "readyca-guest-household";

export function readGuestHousehold(): HouseholdProfile | null {
  try { const raw = sessionStorage.getItem(KEY); return raw ? normalizeProfile(JSON.parse(raw)) : null; } catch { return null; }
}
export function saveGuestHousehold(profile: HouseholdProfile) {
  try { sessionStorage.setItem(KEY, JSON.stringify(profile)); } catch { /* storage unavailable: it just won't survive a refresh */ }
}
export function clearGuestHousehold() {
  try { sessionStorage.removeItem(KEY); } catch { /* storage unavailable */ }
}
