// ReadyCA's readiness model: one catalog of preparedness tasks that the score, Dashboard,
// Preparedness Plan, Progress tracker, notifications, and report all share.
//
// Each task carries a weight (points) reflecting how directly it improves a safe evacuation,
// following CAL FIRE "Ready, Set, Go!", Cal OES, FEMA, and Ready.gov guidance. Tasks are either
//   - automatic: satisfied by data in the household profile (a saved evacuation plan, an
//     out-of-area contact, supplies marked ready), so the score always reflects reality, or
//   - manual: things only the household can confirm (cleared defensible space, practiced
//     the route), checked off in the Preparedness Plan.
// The score is the share of applicable points done, so a household without pets isn't
// penalized for pet tasks.

import { PET_CHECKS, ROLES, savedEvacPlans, type HouseholdProfile } from "./household";
import { PERISHABLE, isExpired } from "./expiry";

export type TaskCategory = "Evacuation" | "Communication" | "Household" | "Supplies" | "Transportation" | "Pets" | "Home protection";
export const TASK_CATEGORIES: TaskCategory[] = ["Evacuation", "Communication", "Household", "Supplies", "Transportation", "Pets", "Home protection"];

/** App pages a task can send the household to. */
export type TaskPage = "Evacuation" | "My Household" | "Settings" | "Preparedness Report" | "Accessibility";

export type PlanTask = {
  id: string;
  title: string;
  why: string;
  category: TaskCategory;
  points: number;
  /** Rough time it takes, shown as effort. */
  time: string;
  source: string;
  /** Automatic tasks: true when the household profile satisfies the task. */
  auto?: (p: HouseholdProfile) => boolean;
  /** Tasks that only apply to some households (e.g. pets). Omitted = always applies. */
  applies?: (p: HouseholdProfile) => boolean;
  /** Where in the app to do it. */
  page?: TaskPage;
  /** Or an official site that does it (alerts sign-up, evacuation zones). */
  link?: { label: string; href: string };
};

// Ready means marked ready and not past its expiry date.
const resourceReady = (p: HouseholdProfile, ...names: string[]) => names.every((n) => p.resources[n]?.status === "ready" && !isExpired(p.resources[n]?.expires));
const stocked = (p: HouseholdProfile) => PERISHABLE.filter((n) => (p.resources[n]?.status ?? "missing") !== "missing");
const hasContact = (p: HouseholdProfile, kind: string) => p.contacts.some((c) => c.kind === kind);
const seatsOk = (p: HouseholdProfile) => p.vehicles.reduce((s, v) => s + v.seats, 0) >= 1 + p.members.length + p.pets.length;

export const PLAN_TASKS: PlanTask[] = [
  // Evacuation
  { id: "evac-plan", category: "Evacuation", points: 10, time: "15 min", source: "CAL FIRE", page: "Evacuation", title: "Save an evacuation plan with two routes", why: "Knowing two ways out before you need them saves critical minutes.", auto: (p) => savedEvacPlans(p.evacuation).length > 0 },
  { id: "evac-second", category: "Evacuation", points: 4, time: "10 min", source: "CAL FIRE", page: "Evacuation", title: "Plan a second destination in another direction", why: "A fire may block the way you'd normally go; a second destination keeps you moving.", auto: (p) => savedEvacPlans(p.evacuation).length > 1 },
  { id: "evac-meeting", category: "Evacuation", points: 4, time: "5 min", source: "Ready.gov", page: "Evacuation", title: "Choose a household meeting point", why: "A shared spot helps everyone reconnect if you're separated before leaving.", auto: (p) => p.meetingPoint.trim() !== "" },
  { id: "evac-practice", category: "Evacuation", points: 5, time: "45 min", source: "CAL FIRE", page: "Evacuation", title: "Drive your primary evacuation route once", why: "Practicing the route in daylight makes it familiar when smoke and stress make it hard." },
  { id: "evac-zone", category: "Evacuation", points: 4, time: "5 min", source: "Cal OES", title: "Look up your evacuation zone", why: "Officials issue orders by zone; knowing yours means you'll recognize an order meant for you.", link: { label: "Find my zone", href: "https://protect.genasys.com/" } },
  { id: "evac-grab", category: "Evacuation", points: 2, time: "5 min", source: "CAL FIRE", title: "Keep keys, wallet, phone charger, and go-bags by the door", why: "When an order comes, you grab one spot and leave instead of searching the house." },
  { id: "evac-garage", category: "Evacuation", points: 2, time: "5 min", source: "CAL FIRE", title: "Learn to open your garage door by hand", why: "Power often goes out during a fire. Find the release cord so your car isn't trapped." },
  // Communication
  { id: "comm-alerts", category: "Communication", points: 5, time: "5 min", source: "Cal OES", title: "Sign up for county emergency alerts", why: "Local alerts are the fastest official warning of an evacuation order.", link: { label: "Sign up", href: "https://calalerts.org/" } },
  { id: "comm-outofarea", category: "Communication", points: 5, time: "5 min", source: "FEMA", page: "My Household", title: "Add an out-of-area contact", why: "Local phone lines often jam during a regional emergency; long-distance calls and texts get through.", auto: (p) => hasContact(p, "Out-of-area contact") },
  { id: "comm-backup", category: "Communication", points: 3, time: "5 min", source: "FEMA", page: "My Household", title: "Add a backup emergency contact", why: "Someone else who knows your plan can help coordinate if you can't.", auto: (p) => hasContact(p, "Emergency contact") },
  { id: "comm-share", category: "Communication", points: 3, time: "10 min", source: "Ready.gov", page: "Preparedness Report", title: "Share the plan with everyone in your household", why: "A plan only works if everyone knows it. Print or share your Preparedness Report." },
  { id: "comm-paper", category: "Communication", points: 2, time: "10 min", source: "FEMA", page: "My Household", title: "Write important phone numbers on paper", why: "A dead or lost phone shouldn't cost you every number. Mark \"Emergency contacts\" ready in your supplies when it's done.", auto: (p) => resourceReady(p, "Emergency contacts") },
  { id: "comm-print", category: "Communication", points: 2, time: "10 min", source: "Ready.gov", page: "Preparedness Report", title: "Print your plan and keep a copy in your go-bag", why: "A paper plan works when phones and maps don't. Mark \"Printed plans\" ready in your supplies when it's done.", auto: (p) => resourceReady(p, "Printed plans") },
  // Household
  { id: "home-location", category: "Household", points: 3, time: "1 min", source: "ReadyCA", page: "Settings", title: "Set your preparedness location", why: "Your county determines local fire risk, alerts, and fire-season timing.", auto: (p) => p.location.county !== "" },
  { id: "home-ready", category: "Household", points: 5, time: "20 min", source: "Ready.gov", page: "My Household", title: "Confirm everyone has a go-bag and knows the plan", why: "Each person should be able to grab their bag and go without searching.", auto: (p) => p.owner.planReady && p.members.every((m) => m.planReady) },
  { id: "home-roles", category: "Household", points: 3, time: "10 min", source: "FEMA", page: "My Household", title: "Assign emergency roles", why: "Clear responsibilities (pets, supplies, vehicles) prevent confusion when leaving fast.", auto: (p) => ROLES.every((r) => p.roles[r]) },
  { id: "home-needs", category: "Household", points: 3, time: "20 min", source: "FEMA", page: "My Household", title: "Plan help for anyone with medical or mobility needs", why: "People who need assistance should leave early; arrange who helps and how.", applies: (p) => p.members.some((m) => m.supportNeeds.trim() !== "") },
  { id: "home-meds", category: "Household", points: 3, time: "15 min", source: "Ready.gov", page: "Accessibility", title: "Set aside extra medicine and copies of prescriptions", why: "Pharmacies near a fire may close for days. A week's supply and prescription copies keep treatment going." },
  { id: "home-drill", category: "Household", points: 3, time: "30 min", source: "CAL FIRE", page: "Evacuation", title: "Practice leaving with everyone", why: "A quick drill shows what slows you down, like a missing pet carrier or a hard-to-find bag." },
  // Supplies
  { id: "sup-kit", category: "Supplies", points: 5, time: "45 min", source: "Cal OES", page: "My Household", title: "Pack a 72-hour emergency kit", why: "Essentials for three days if you can't get home or services are down.", auto: (p) => resourceReady(p, "72-hour emergency kit") },
  { id: "sup-water", category: "Supplies", points: 3, time: "15 min", source: "Ready.gov", page: "My Household", title: "Store three days of water", why: "Plan one gallon per person per day for at least three days.", auto: (p) => resourceReady(p, "Water storage") },
  { id: "sup-masks", category: "Supplies", points: 2, time: "10 min", source: "CDPH", page: "My Household", title: "Keep N95 masks for everyone", why: "N95 masks reduce smoke-particle exposure during evacuation.", auto: (p) => resourceReady(p, "N95 masks") },
  { id: "sup-radio", category: "Supplies", points: 2, time: "10 min", source: "FEMA", page: "My Household", title: "Get a battery or hand-crank radio", why: "Official updates still reach you if cell service and power fail.", auto: (p) => resourceReady(p, "Battery radio") },
  { id: "sup-docs", category: "Supplies", points: 3, time: "30 min", source: "FEMA", page: "My Household", title: "Copy important documents", why: "IDs, insurance, and medical information speed up shelter access, aid, and claims.", auto: (p) => resourceReady(p, "Identification copies", "Insurance documents", "Medical information") },
  { id: "sup-firstaid", category: "Supplies", points: 2, time: "15 min", source: "Ready.gov", page: "My Household", title: "Stock a first aid kit", why: "Help may be delayed during a wildfire. Treat small injuries yourself.", auto: (p) => resourceReady(p, "First aid kit") },
  { id: "sup-light", category: "Supplies", points: 2, time: "10 min", source: "FEMA", page: "My Household", title: "Keep flashlights and spare batteries", why: "Power outages are common during fires, and candles are a fire risk.", auto: (p) => resourceReady(p, "Flashlights", "Spare batteries") },
  { id: "sup-power", category: "Supplies", points: 2, time: "10 min", source: "Ready.gov", page: "My Household", title: "Keep a charged power bank for each phone", why: "Phones carry alerts, maps, and calls. Keep them alive when the power is out.", auto: (p) => resourceReady(p, "Power banks") },
  { id: "sup-fresh", category: "Supplies", points: 2, time: "10 min", source: "Ready.gov", page: "My Household", title: "Add expiry dates to food, water, and first aid supplies", why: "Supplies go bad. With dates entered, ReadyCA reminds you a month before anything expires.", applies: (p) => stocked(p).length > 0, auto: (p) => stocked(p).every((n) => !!p.resources[n]?.expires && !isExpired(p.resources[n]?.expires)) && p.access.medications.every((m) => !isExpired(m.expires)) },
  { id: "sup-cash", category: "Supplies", points: 1, time: "5 min", source: "Ready.gov", title: "Keep some cash in small bills", why: "Card readers and ATMs may not work during outages." },
  // Transportation
  { id: "car-vehicle", category: "Transportation", points: 3, time: "2 min", source: "CAL FIRE", page: "My Household", title: "Add your evacuation vehicle", why: "ReadyCA checks seats and fuel for everyone who needs to leave.", auto: (p) => p.vehicles.length > 0 },
  { id: "car-seats", category: "Transportation", points: 2, time: "10 min", source: "CAL FIRE", page: "My Household", title: "Make sure there's a seat for everyone, pets included", why: "Arrange a ride ahead of time if your vehicles can't carry everyone.", applies: (p) => p.vehicles.length > 0, auto: seatsOk },
  { id: "car-fuel", category: "Transportation", points: 3, time: "15 min", source: "CAL FIRE", page: "My Household", title: "Keep vehicles at least half full or charged", why: "Gas stations and chargers may be closed or crowded during an evacuation.", applies: (p) => p.vehicles.length > 0, auto: (p) => p.vehicles.every((v) => v.level >= 50) },
  // Pets
  { id: "pets-ready", category: "Pets", points: 5, time: "30 min", source: "Ready.gov", page: "My Household", title: "Finish every pet's evacuation profile", why: "Carriers, records, and a supply kit let pets leave with you; many shelters require records.", applies: (p) => p.pets.length > 0, auto: (p) => p.pets.every((pet) => PET_CHECKS.every(([k]) => pet.checks[k])) },
  // Home protection
  { id: "def-space", category: "Home protection", points: 5, time: "3 hr", source: "CAL FIRE", title: "Clear the first 5 feet around your home", why: "Embers ignite most homes; removing flammable plants, mulch, and debris within 5 ft (Zone 0) is the most effective step.", link: { label: "CAL FIRE guide", href: "https://www.readyforwildfire.org/prepare-for-wildfire/defensible-space/" } },
  { id: "def-roof", category: "Home protection", points: 3, time: "1 hr", source: "CAL FIRE", title: "Clean dry leaves from your roof and gutters", why: "Dry debris on roofs and in gutters catches embers.", link: { label: "Hardening tips", href: "https://www.readyforwildfire.org/prepare-for-wildfire/hardening-your-home/" } },
  { id: "def-woodpile", category: "Home protection", points: 3, time: "1 hr", source: "CAL FIRE", title: "Move firewood and lumber at least 30 feet from your home", why: "Woodpiles near walls catch embers and carry fire to the house.", link: { label: "CAL FIRE guide", href: "https://www.readyforwildfire.org/prepare-for-wildfire/defensible-space/" } },
  { id: "def-vents", category: "Home protection", points: 3, time: "2 hr", source: "CAL FIRE", title: "Cover vents with 1/8-inch metal mesh", why: "Embers get into attics through open vents; fine metal mesh keeps most of them out.", link: { label: "Hardening tips", href: "https://www.readyforwildfire.org/prepare-for-wildfire/hardening-your-home/" } },
  { id: "def-hose", category: "Home protection", points: 2, time: "15 min", source: "CAL FIRE", title: "Keep a hose that reaches all the way around your home", why: "Lets you put out small spot fires from embers before you leave or after it's safe to return." },
  { id: "def-alarms", category: "Home protection", points: 2, time: "15 min", source: "Ready.gov", page: "My Household", title: "Test smoke alarms and keep a fire extinguisher", why: "Early warning and a way to stop a small fire. Mark both ready in your supplies.", auto: (p) => resourceReady(p, "Smoke alarms", "Fire extinguisher") },
];

export const TASK_BY_ID = new Map(PLAN_TASKS.map((t) => [t.id, t]));

/** One task's state for this household. */
export type TaskState = PlanTask & { applicable: boolean; done: boolean; doneAt: string | null };

export type CategoryProgress = { category: TaskCategory; done: number; total: number; points: number; earned: number; pct: number };

export type Band = {
  label: string;
  tone: "green" | "blue" | "orange" | "gray";
  /** Plain-language meaning of this level for the household. */
  meaning: string;
  /** 1-based level number, out of BANDS.length. */
  level: number;
  /** Score where the next level starts, or null at the top level. */
  next: number | null;
};

/** The fewest tasks (highest impact first) that lift the household to the next level. */
export type NextLevel = { label: string; min: number; tasks: TaskState[]; minutes: number };

export type Readiness = {
  score: number;
  band: Band;
  /** What it takes to reach the next level; null at the top level. */
  nextLevel: NextLevel | null;
  tasks: TaskState[];
  applicable: TaskState[];
  doneCount: number;
  /** Not done, highest impact first. */
  next: TaskState[];
  categories: CategoryProgress[];
  pointsAvailable: number;
  /** Raw points earned and available across applicable tasks (the score is earned / total). */
  earned: number;
  total: number;
};

/** Score bands, lowest bound first. */
export const BANDS = [
  { min: 0, label: "Getting started", tone: "gray" as const, meaning: "The basics aren't in place yet. A few quick tasks make a big difference." },
  { min: 40, label: "Building", tone: "orange" as const, meaning: "Some basics are in place, but key gaps could slow your household down in an evacuation." },
  { min: 65, label: "Good preparedness", tone: "blue" as const, meaning: "Your household could leave quickly and safely. A few steps remain." },
  { min: 85, label: "Strong preparedness", tone: "green" as const, meaning: "Your household is well prepared. Review your plan before each fire season." },
];

export function bandFor(score: number): Band {
  let i = 0;
  while (i + 1 < BANDS.length && score >= BANDS[i + 1].min) i++;
  const b = BANDS[i];
  return { label: b.label, tone: b.tone, meaning: b.meaning, level: i + 1, next: BANDS[i + 1]?.min ?? null };
}

/** Minutes from a task's effort string ("15 min", "1 hr", "3 hr"). */
export function taskMinutes(time: string) {
  const n = parseFloat(time);
  if (!Number.isFinite(n)) return 0;
  return /hr|hour/i.test(time) ? n * 60 : n;
}

export function computeReadiness(p: HouseholdProfile): Readiness {
  const tasks: TaskState[] = PLAN_TASKS.map((t) => {
    const applicable = t.applies ? t.applies(p) : true;
    const done = applicable && (t.auto ? t.auto(p) : Boolean(p.plan.done[t.id]));
    return { ...t, applicable, done, doneAt: done ? p.plan.done[t.id] ?? null : null };
  });
  const applicable = tasks.filter((t) => t.applicable);
  const total = applicable.reduce((s, t) => s + t.points, 0);
  const earned = applicable.filter((t) => t.done).reduce((s, t) => s + t.points, 0);
  const score = total ? Math.round((earned / total) * 100) : 0;
  const categories = TASK_CATEGORIES.map((category) => {
    const list = applicable.filter((t) => t.category === category);
    const pts = list.reduce((s, t) => s + t.points, 0), got = list.filter((t) => t.done).reduce((s, t) => s + t.points, 0);
    return { category, done: list.filter((t) => t.done).length, total: list.length, points: pts, earned: got, pct: pts ? Math.round((got / pts) * 100) : 100 };
  }).filter((c) => c.total > 0);
  const next = applicable.filter((t) => !t.done).sort((a, b) => b.points - a.points);
  const band = bandFor(score);
  // Highest-weight tasks first is the fewest tasks that cross the next threshold.
  let nextLevel: NextLevel | null = null;
  if (band.next != null && total) {
    const target = BANDS[band.level];
    const picked: TaskState[] = [];
    let pts = earned;
    for (const t of next) {
      if (Math.round((pts / total) * 100) >= target.min) break;
      picked.push(t); pts += t.points;
    }
    nextLevel = { label: target.label, min: target.min, tasks: picked, minutes: picked.reduce((s, t) => s + taskMinutes(t.time), 0) };
  }
  return {
    score, band, nextLevel, tasks, applicable,
    doneCount: applicable.filter((t) => t.done).length,
    next, categories,
    pointsAvailable: total - earned,
    earned, total,
  };
}

/**
 * The exact change in the displayed (rounded) score from finishing a task, or, for a finished
 * task, the change it made. Computed from the rounded scores themselves so "+6" on a task is
 * precisely what the score ring will move by.
 */
export function scoreGain(r: Readiness, t: PlanTask) {
  if (!r.total) return 0;
  const done = r.tasks.find((x) => x.id === t.id)?.done ?? false;
  const other = Math.round(((done ? r.earned - t.points : r.earned + t.points) / r.total) * 100);
  return Math.max(1, Math.abs(r.score - other));
}

/** YYYY-MM-DD in the local time zone (not UTC), so "today" matches the household's calendar. */
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const todayISO = () => isoDay(new Date());

// Keeps the dated record in sync with the profile: automatic tasks get the date they were
// first satisfied (and lose it when they stop being satisfied), and today's score is logged
// in the history so the Progress tracker can chart real change. Returns null when nothing
// changed, so callers can skip a save.
export function syncPlanRecord(p: HouseholdProfile, r: Readiness): HouseholdProfile["plan"] | null {
  const today = todayISO();
  const done = { ...p.plan.done };
  let changed = false;
  for (const t of r.tasks) {
    if (!t.auto) continue;
    if (t.done && !done[t.id]) { done[t.id] = today; changed = true; }
    if (!t.done && done[t.id]) { delete done[t.id]; changed = true; }
  }
  const history = [...p.plan.history];
  const last = history[history.length - 1];
  if (!last || last.date !== today) { if (!last || last.score !== r.score) { history.push({ date: today, score: r.score }); changed = true; } }
  else if (last.score !== r.score) { history[history.length - 1] = { date: today, score: r.score }; changed = true; }
  return changed ? { ...p.plan, done, history: history.slice(-400) } : null;
}
