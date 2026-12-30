// Every localStorage key ReadyCA uses, and what happens to it when someone downloads their data
// or deletes their account.
//
// To store something new, add it here and use deviceKey() for its name. Both answers are required,
// so neither can be forgotten. Exports read only the keys listed here, by exact name for the
// current account; nothing is exported because it happens to be in storage. In development, a
// "readyca-" key that isn't listed is reported in the console.
//
// (index.html also reads "readyca-theme" by name, before any script loads.)

type Scope =
  /** One entry for the whole browser. */
  | "device"
  /** One entry per account; none for guests. */
  | "account"
  /** One entry per account, and one for guests. */
  | "account-or-guest"
  /** Several entries that share this prefix. Never exported. */
  | "prefix";
type Entry = { scope: Exclude<Scope, "prefix">; name: string; export: boolean; onDelete: "keep" | "clear" } | { scope: "prefix"; name: string; export: false; onDelete: "keep" | "clear" };

const KEYS = {
  // Display and device settings: they describe the device, so they outlive an account.
  lang: { scope: "device", name: "readyca-lang", export: true, onDelete: "keep" },
  theme: { scope: "device", name: "readyca-theme", export: true, onDelete: "keep" },
  fireEffects: { scope: "device", name: "readyca-fire-effects", export: true, onDelete: "keep" },
  a11y: { scope: "device", name: "readyca-a11y", export: true, onDelete: "keep" },
  alertPrefs: { scope: "device", name: "readyca-alert-prefs", export: true, onDelete: "keep" },
  offlineEnabled: { scope: "device", name: "readyca-offline-enabled", export: true, onDelete: "keep" },
  // Activity.
  alerted: { scope: "device", name: "readyca-alerted", export: true, onDelete: "clear" },
  gameStats: { scope: "device", name: "readyca-game-stats", export: true, onDelete: "clear" },
  gameBest: { scope: "device", name: "readyca-game-best", export: true, onDelete: "clear" },
  leaveNow: { scope: "device", name: "readyca-leave-now", export: true, onDelete: "clear" },
  readNotices: { scope: "account-or-guest", name: "readyca-read-", export: true, onDelete: "clear" },
  /** Names the owner of a household shared with this account, and their email. */
  householdChoice: { scope: "account", name: "readyca-household-", export: true, onDelete: "clear" },
  /** Whoever has this code can join the household, so it never goes into a file people pass on. */
  invite: { scope: "device", name: "readyca-invite", export: false, onDelete: "clear" },
  /** Repeats the household, which the export already has. */
  offlinePlan: { scope: "device", name: "readyca-offline-plan", export: false, onDelete: "clear" },
  translations: { scope: "prefix", name: "readyca-mt-", export: false, onDelete: "clear" },
} as const satisfies Record<string, Entry>;

export type DeviceKey = keyof typeof KEYS;
type Named<S extends Scope> = { [K in DeviceKey]: (typeof KEYS)[K]["scope"] extends S ? K : never }[DeviceKey];

/** The localStorage name of an entry. Per-account entries need the account ("guest" for guests). */
export function deviceKey(key: Named<"device" | "prefix">): string;
export function deviceKey(key: Named<"account" | "account-or-guest">, userId: string): string;
export function deviceKey(key: DeviceKey, userId = ""): string {
  return KEYS[key].name + userId;
}

/** The exact name of an entry for this account, or null if it has none. */
function nameFor(entry: Entry, userId?: string): string | null {
  if (entry.scope === "device") return entry.name;
  if (entry.scope === "account") return userId ? entry.name + userId : null;
  if (entry.scope === "account-or-guest") return entry.name + (userId ?? "guest");
  return null;
}

/** What this browser keeps for the current account (or guest), for "Download my data". */
export function exportDeviceData(userId?: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const entry of Object.values(KEYS) as Entry[]) {
    const name = entry.export ? nameFor(entry, userId) : null;
    if (!name) continue;
    try {
      const value = localStorage.getItem(name);
      if (value === null) continue;
      try { out[name] = JSON.parse(value); } catch { out[name] = value; }
    } catch { /* storage unavailable */ }
  }
  return out;
}

/** Removes this account's records after it's deleted. Other accounts' entries aren't touched. */
export function clearDeviceData(userId: string) {
  for (const entry of Object.values(KEYS) as Entry[]) {
    if (entry.onDelete !== "clear") continue;
    try {
      if (entry.scope === "prefix") { for (const k of Object.keys(localStorage)) if (k.startsWith(entry.name)) localStorage.removeItem(k); }
      else { const name = nameFor(entry, userId); if (name) localStorage.removeItem(name); }
    } catch { /* storage unavailable */ }
  }
}

/** Keys in storage that aren't listed above. */
export function unlistedKeys(): string[] {
  const listed = (k: string) => (Object.values(KEYS) as Entry[]).some((e) => (e.scope === "device" ? k === e.name : k.startsWith(e.name)));
  try { return Object.keys(localStorage).filter((k) => k.startsWith("readyca-") && !listed(k)); } catch { return []; }
}

if (import.meta.env?.DEV && typeof window !== "undefined") {
  const reported = new Set<string>();
  window.setInterval(() => {
    for (const k of unlistedKeys()) if (!reported.has(k)) { reported.add(k); console.error(`[storage] "${k}" isn't listed in src/lib/deviceStorage.ts. Add it, and say whether it's exported and cleared.`); }
  }, 5000);
}
