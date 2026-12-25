// Expiry dates for supplies and medications. Supplies that have expired no longer count as ready,
// so readiness doesn't stay "done" forever after the kit is first packed.

import type { HouseholdProfile } from "./household";

/** Supplies that go bad; the Household page asks for their expiry date. */
export const PERISHABLE = ["Water storage", "Food supply", "First aid kit", "72-hour emergency kit", "N95 masks", "Spare batteries"];
export const SOON_DAYS = 30;

const DAY = 86_400_000;
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
/** Days from today until the date (negative once it's past). Dates are local calendar days. */
export function daysUntil(date: string, today = new Date()) {
  const [y, m, d] = date.split("-").map(Number);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((new Date(y, m - 1, d).getTime() - start.getTime()) / DAY);
}
export const isExpired = (date: string | null | undefined, today = new Date()) => isDate(date) && daysUntil(date, today) < 0;
export const normalizeExpiry = (v: unknown): string | null => (isDate(v) ? v : null);

export type ExpiringItem = { key: string; kind: "supply" | "medication"; name: string; expires: string; days: number; page: "My Household" | "Accessibility" };

/** Everything expired or expiring within `within` days, soonest first. */
export function expiringItems(p: HouseholdProfile, within = SOON_DAYS, today = new Date()): ExpiringItem[] {
  const out: ExpiringItem[] = [];
  for (const [name, r] of Object.entries(p.resources)) {
    if (!r || r.status === "missing" || !isDate(r.expires)) continue;
    const days = daysUntil(r.expires, today);
    if (days <= within) out.push({ key: `supply-${name}`, kind: "supply", name, expires: r.expires, days, page: "My Household" });
  }
  for (const m of p.access.medications) {
    if (!isDate(m.expires)) continue;
    const days = daysUntil(m.expires, today);
    if (days <= within) out.push({ key: `med-${m.id}`, kind: "medication", name: m.name || "Medication", expires: m.expires, days, page: "Accessibility" });
  }
  return out.sort((a, b) => a.days - b.days);
}
