// Five improvement paths: the Preparedness Plan's "To do" view and the Readiness Advisor's
// recommendations both come from here.
//
// Every task in the readiness catalog belongs to exactly one path. Paths are ranked for the
// household by how much is left to do, weighted by what matters most for them (life-safety
// paths first; the "people & pets" path rises when someone needs extra help). Each path
// explains itself with reasons drawn from the household profile.
//
// Reasons are English phrases with {placeholders}; the UI translates them (lib/i18n.tsx)
// and the Advisor fills them in English with `phrase()`.

import { ALL_RESOURCES, analyzeHousehold, type HouseholdProfile } from "./household";
import type { Readiness, TaskState } from "./readiness";

export type PathId = "leave" | "connect" | "people" | "supplies" | "home";
export type Phrase = { text: string; vars?: Record<string, string | number> };

export type ImprovementPath = {
  id: PathId;
  title: string;
  goal: string;
  icon: "route" | "phone" | "users" | "box" | "shield";
  /** Applicable tasks, open ones first (highest impact first), then finished ones. */
  tasks: TaskState[];
  done: number;
  total: number;
  /** Share of the path's points earned, 0–100. */
  pct: number;
  /** Readiness points still available in this path. */
  remaining: number;
  next: TaskState | null;
  status: "done" | "in-progress" | "not-started";
  /** Why this path matters for this household, most specific first. */
  reasons: Phrase[];
  priority: number;
  /** The path ReadyCA suggests starting with. */
  recommended: boolean;
};

const DEFS: { id: PathId; title: string; goal: string; icon: ImprovementPath["icon"]; weight: number; tasks: string[] }[] = [
  { id: "leave", title: "Get out safely", goal: "Know two ways out, and have a vehicle ready for everyone.", icon: "route", weight: 1.3, tasks: ["evac-plan", "evac-second", "evac-zone", "evac-practice", "evac-grab", "evac-garage", "car-vehicle", "car-seats", "car-fuel"] },
  { id: "connect", title: "Stay informed and connected", goal: "Get official alerts first, and make sure everyone can reach each other.", icon: "phone", weight: 1.2, tasks: ["home-location", "comm-alerts", "comm-outofarea", "comm-backup", "evac-meeting", "comm-share", "comm-paper", "comm-print"] },
  { id: "people", title: "Protect everyone at home", goal: "Make sure every person and pet can leave quickly, with help where it's needed.", icon: "users", weight: 1.0, tasks: ["home-ready", "home-roles", "home-needs", "home-meds", "home-drill", "pets-ready"] },
  { id: "supplies", title: "Pack what you'll need", goal: "Have three days of essentials ready to grab.", icon: "box", weight: 0.9, tasks: ["sup-kit", "sup-water", "sup-masks", "sup-radio", "sup-docs", "sup-firstaid", "sup-light", "sup-power", "sup-fresh", "sup-cash"] },
  { id: "home", title: "Harden your home", goal: "Give your home a better chance against embers.", icon: "shield", weight: 0.8, tasks: ["def-space", "def-roof", "def-woodpile", "def-vents", "def-hose", "def-alarms"] },
];

const TASK_PATH = new Map(DEFS.flatMap((d) => d.tasks.map((t) => [t, d.id] as const)));
/** Fallback for tasks added to the catalog later without a path. */
const CATEGORY_PATH: Record<string, PathId> = { Evacuation: "leave", Transportation: "leave", Communication: "connect", Household: "people", Pets: "people", Supplies: "supplies", "Home protection": "home" };
export const pathOf = (t: TaskState): PathId => TASK_PATH.get(t.id) ?? CATEGORY_PATH[t.category] ?? "people";

/** Fill a phrase in English (for the Advisor). */
export const phrase = (p: Phrase) => p.vars ? p.text.replace(/\{(\w+)\}/g, (m, k) => (k in p.vars! ? String(p.vars![k]) : m)) : p.text;

const done = (r: Readiness, id: string) => r.tasks.find((t) => t.id === id)?.done ?? true;

function reasonsFor(id: PathId, p: HouseholdProfile, r: Readiness): Phrase[] {
  const a = analyzeHousehold(p);
  const everyone = [{ ...p.owner, name: "You" }, ...p.members];
  const out: Phrase[] = [];
  switch (id) {
    case "leave": {
      if (!done(r, "evac-plan")) out.push({ text: "You haven't saved an evacuation route yet. It's the biggest single gap in a plan." });
      if (!p.vehicles.length) out.push({ text: "No vehicle is in your plan yet, so ReadyCA can't check seats or fuel." });
      else if (a.seats < a.seatsNeeded) out.push({ text: "Your vehicles seat {seats}, but {needed} people and pets need to leave.", vars: { seats: a.seats, needed: a.seatsNeeded } });
      const low = p.vehicles.find((v) => v.level < 50);
      if (low) out.push({ text: "The {vehicle} is at {level}%. Keep it above half during fire season.", vars: { vehicle: low.name, level: low.level } });
      if (!done(r, "evac-zone")) out.push({ text: "Officials issue orders by zone; knowing yours means you'll recognize an order meant for you." });
      if (!out.length) out.push({ text: "Your routes and vehicles are ready. Drive your route again each fire season." });
      break;
    }
    case "connect": {
      if (!p.location.county) out.push({ text: "Set your county so alerts and fire-season timing match where you live." });
      if (!done(r, "comm-alerts")) out.push({ text: "County alerts are the fastest official warning of an evacuation order." });
      if (!p.contacts.some((c) => c.kind === "Out-of-area contact")) out.push({ text: "There's no out-of-area contact yet; local phone lines often jam in a regional emergency." });
      if (!p.meetingPoint.trim()) out.push({ text: "Your household has no meeting point if you're separated." });
      if (!out.length) out.push({ text: "Alerts, contacts, and a meeting point are in place. Share the plan whenever it changes." });
      break;
    }
    case "people": {
      const needs = everyone.filter((m) => m.supportNeeds.trim()).map((m) => m.name);
      const kids = p.members.filter((m) => m.type === "Child").length;
      const older = everyone.filter((m) => m.type === "Older adult").length;
      const notReady = everyone.filter((m) => !m.planReady).length;
      if (needs.length) out.push({ text: "{names} need extra help, so plan to leave at the warning stage, not the order.", vars: { names: needs.join(", ") } });
      if (older && !needs.length) out.push({ text: "Older adults may need more time to leave; plan who helps them." });
      if (kids) out.push({ text: "With {n} children at home, practice the plan together and give each a simple role.", vars: { n: kids } });
      if (p.pets.length && !done(r, "pets-ready")) out.push({ text: "{pets} need carriers, records, and supplies to leave with you.", vars: { pets: p.pets.map((x) => x.name).join(", ") } });
      if (notReady) out.push({ text: "{n} of {total} people haven't confirmed a go-bag and the plan.", vars: { n: notReady, total: everyone.length } });
      if (!out.length) out.push({ text: "Everyone, pets included, is ready to go. Review roles when your household changes." });
      break;
    }
    case "supplies": {
      const missing = ALL_RESOURCES.filter((x) => (p.resources[x.name]?.status ?? "missing") !== "ready").length;
      if (missing) out.push({ text: "{n} of {total} household supplies aren't ready yet.", vars: { n: missing, total: ALL_RESOURCES.length } });
      if (!done(r, "sup-masks")) out.push({ text: "Wildfire smoke can travel far; N95 masks protect everyone during evacuation." });
      if (!out.length) out.push({ text: "Your supplies are stocked. Check water and medication dates every six months." });
      break;
    }
    case "home": {
      if (!done(r, "def-space")) out.push({ text: "Embers ignite most homes; the first 5 feet around your house matters most." });
      if (!done(r, "def-roof")) out.push({ text: "Dry leaves on the roof and in gutters catch embers." });
      if (!out.length) out.push({ text: "Your home's ember defenses are done. Clear debris again before fire season." });
      break;
    }
  }
  return out;
}

export function improvementPaths(p: HouseholdProfile, r: Readiness): ImprovementPath[] {
  const everyone = [p.owner, ...p.members];
  const vulnerable = everyone.some((m) => m.supportNeeds.trim() || m.type === "Child" || m.type === "Older adult") || p.pets.length > 0;
  const paths = DEFS.map((d) => {
    const tasks = r.applicable.filter((t) => pathOf(t) === d.id).sort((x, y) => Number(x.done) - Number(y.done) || y.points - x.points);
    const points = tasks.reduce((s, t) => s + t.points, 0);
    const earned = tasks.filter((t) => t.done).reduce((s, t) => s + t.points, 0);
    const doneCount = tasks.filter((t) => t.done).length;
    const remaining = points - earned;
    const weight = d.weight + (d.id === "people" && vulnerable ? 0.35 : 0);
    return {
      id: d.id, title: d.title, goal: d.goal, icon: d.icon,
      tasks, done: doneCount, total: tasks.length,
      pct: points ? Math.round((earned / points) * 100) : 100,
      remaining,
      next: tasks.find((t) => !t.done) ?? null,
      status: (doneCount === tasks.length ? "done" : doneCount === 0 ? "not-started" : "in-progress") as ImprovementPath["status"],
      reasons: reasonsFor(d.id, p, r),
      priority: remaining * weight,
      recommended: false,
    };
  }).filter((x) => x.total > 0);
  // Most needed first; finished paths last.
  paths.sort((x, y) => Number(x.status === "done") - Number(y.status === "done") || y.priority - x.priority);
  if (paths[0] && paths[0].status !== "done") paths[0].recommended = true;
  return paths;
}
