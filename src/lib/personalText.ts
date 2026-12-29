// Keeps household data out of machine translation (lib/machineTranslate.ts).
//
// Sentences on screen often contain personal values: "Confirm Robert's plan", "Kept: hall
// closet". Before any text is looked up, sent, or cached, `mask` swaps the values this module
// knows about for numbered tokens ("Confirm {0}'s plan"), and `unmask` puts them back into the
// translation. So the sentence is still translated, but the values never leave the page.
//
// This is the safety net behind translate="no", which is still the right thing to put around a
// personal value shown on its own. Values live in memory only.

import type { HouseholdProfile } from "./household";

/** Values that were on screen at some point this session. Never pruned, because text that quotes
 *  an old value (an Advisor answer, a message) can outlive the edit that changed it. */
const kept = new Set<string>();
/** Values per source ("household", "user", ...) right now. */
const current = new Map<string, Set<string>>();
const settle = new Map<string, number>();
/** A value being typed changes with every key; only what stays this long is kept for the session. */
const SETTLE_MS = 2000;
let pattern: RegExp | null = null;

// Email addresses and phone numbers are masked wherever they come from.
const EMAIL = "[^\\s@<>(),;:\"]+@[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)+";
const PHONE = "\\+?\\(?\\d[\\d\\s().-]{6,}\\d";
// What a value can't be part of ("Al" in "Alert"). Latin only: Chinese or Korean text, for one,
// puts particles straight after a name with no space.
const WORD = "[\\p{Script=Latin}\\p{N}]";
const TOKEN = /[{｛]\s*(\d+)\s*[}｝]/g;

/** A bare count or a single Latin letter identifies no one, and masking it would break up ordinary text. */
const worthMasking = (v: string) => (/\p{L}/u.test(v) ? v.length > 1 || !/[A-Za-z]/.test(v) : v.replace(/\D/g, "").length >= 5);

/** Tell the translator which values are personal. Call while rendering, before they reach the page. */
export function rememberPersonal(source: string, values: Iterable<string | null | undefined>) {
  const set = new Set<string>();
  for (const v of values) { const s = v?.trim(); if (s && worthMasking(s)) set.add(s); }
  current.set(source, set);
  pattern = null;
  if (typeof window === "undefined") return;
  window.clearTimeout(settle.get(source));
  settle.set(source, window.setTimeout(() => { for (const v of set) kept.add(v); }, SETTLE_MS));
}

function matcher(): RegExp {
  if (!pattern) {
    const values = new Set(kept);
    for (const set of current.values()) for (const v of set) values.add(v);
    // Longest first, so "Robert Lee" is masked whole rather than as "Robert".
    const known = [...values].sort((a, b) => b.length - a.length).map((v) => v.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"));
    pattern = new RegExp([...(known.length ? [`(?<!${WORD})(?:${known.join("|")})(?!${WORD})`] : []), EMAIL, PHONE].join("|"), "gu");
  }
  return pattern;
}

export type Masked = { text: string; values: string[] };

/** Replaces personal values with {0}, {1}, … */
export function mask(text: string): Masked {
  const values: string[] = [];
  const out = text.replace(matcher(), (v) => {
    if (/^[\d\s().+-]+$/.test(v) && v.replace(/\D/g, "").length < 7) return v; // too short for a phone number
    let i = values.indexOf(v);
    if (i < 0) i = values.push(v) - 1;
    return `{${i}}`;
  });
  return { text: out, values };
}

/** False when nothing but personal values (and punctuation) is left, so there's nothing to translate. */
export const hasWords = (m: Masked) => !m.values.length || /\p{L}{2}/u.test(m.text);

/** Puts the values back; null if the translation lost or invented a token. */
export function unmask(translated: string, values: string[]): string | null {
  if (!values.length) return translated;
  const used = new Set<number>();
  const out = translated.replace(TOKEN, (_, n) => { used.add(Number(n)); return values[Number(n)] ?? ""; });
  return used.size === values.length && [...used].every((n) => n < values.length) ? out : null;
}

// ---- what counts as personal in a household ------------------------------------------------

// Fields holding ids, dates, and fixed choices rather than anything a person wrote. Every other
// string is treated as personal, so a field added later is covered without a change here.
const NOT_PERSONAL = new Set(["id", "personId", "activePlanId", "type", "kind", "species", "power", "status", "needs", "transport", "leaveAt", "roles", "channels", "medChecks", "preferences", "plan", "county", "line", "steps", "savedAt", "updatedAt", "expires", "checkedAt", "practicedAt", "notifiedAt"]);
/** Some sentences show these in lower case. */
const LOWERED = new Set(["supportNeeds", "location"]);

/** Every value in a household that someone entered, or that says where they live or are going. */
export function householdValues(p: HouseholdProfile): string[] {
  const out: string[] = [];
  const ids = new Set(["owner", ...p.members.map((m) => m.id)]); // `helper` may hold a member's id
  const visit = (v: unknown, key: string) => {
    if (typeof v === "string") {
      if (ids.has(v)) return;
      out.push(v);
      if (LOWERED.has(key)) out.push(v.toLowerCase());
      if (key === "label") out.push(v.split(",")[0]); // places are often shortened to their first part
    } else if (Array.isArray(v)) v.forEach((x) => visit(x, key));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (!NOT_PERSONAL.has(k)) visit(x, k);
  };
  visit(p, "");
  if (p.location.county) out.push(`${p.location.county} County`);
  for (const plan of p.evacuation.plans) for (const r of [plan.primary, plan.backup]) if (r) out.push(...roadsIn(r.steps));
  return out;
}

/** Road names in turn-by-turn directions, which together trace the way from someone's home. */
export const roadsIn = (steps: { text: string }[]) => steps.map((s) => /\b(?:onto|toward|Start on) (.+)$/.exec(s.text)?.[1] ?? "");
