// Accessibility & medical planning: ability-based evacuation, multi-sensory alerts,
// medical equipment, and vital medications. Stored with the household profile
// (HouseholdProfile.access) so it syncs to the account like everything else.
//
// Guidance reflects Cal OES Access and Functional Needs (AFN) planning, Ready.gov's
// "Individuals with Disabilities" guidance, and California utility Medical Baseline /
// Public Safety Power Shutoff (PSPS) programs.

import { normalizeExpiry } from "./expiry";

export type AbilityNeed = "wheelchair" | "mobility" | "blind" | "deaf" | "cognitive" | "speech" | "oxygen" | "power" | "serviceAnimal" | "sensory";
export type TransportMode = "" | "household" | "accessible" | "paratransit" | "neighbor" | "self";

// CHANGE 1: The person's emergency caregiver, who can be emailed. It is separate from the
// free-text helper / backupHelper fields, which stay as they were. notifiedAt/notifiedEmail
// only drive the status shown on the page: the server keeps its own record and never trusts these.
export type Caregiver = {
  name: string;
  relationship: string;
  email: string;
  /** When the caregiver was last emailed (ISO 8601), and the address it went to. */
  notifiedAt: string | null;
  notifiedEmail: string;
  /** Opt-in: email this caregiver when satellites detect fire within the alert radius of home. */
  fireAlerts: boolean;
};

/** One person's ability-based evacuation profile. Keyed by member id (OWNER_ID for the account holder). */
export type PersonAccess = {
  needs: AbilityNeed[];
  transport: TransportMode;
  /** Who helps this person evacuate: a member id, or a name typed in. */
  helper: string;
  backupHelper: string;
  leaveAt: "warning" | "order";
  /** Allergies and conditions, printed on the medication card. */
  medicalNotes: string;
  notes: string;
  /** Last date the person practiced their evacuation (ISO date). */
  practicedAt: string | null;
  caregiver: Caregiver;
};

// CHANGE 2: The shape of a partial edit. The caregiver can be partial too, so changing
// only the email is a valid edit that says nothing about the other caregiver fields.
export type PersonAccessPatch = Partial<Omit<PersonAccess, "caregiver">> & { caregiver?: Partial<Caregiver> };

export type DeviceKind =
  | "Oxygen concentrator" | "Oxygen tanks" | "CPAP / BiPAP" | "Power wheelchair / scooter" | "Manual wheelchair" | "Walker / cane"
  | "Hearing aids / cochlear processor" | "Glasses / low-vision aids" | "Insulin pump / CGM" | "Home dialysis" | "Ventilator"
  | "Suction machine" | "Nebulizer" | "Feeding pump" | "Communication device (AAC)" | "Other";

export type MedicalDevice = {
  id: string;
  kind: DeviceKind;
  name: string;
  personId: string;
  /** Needs electricity to run or charge. */
  powered: boolean;
  /** How long it runs on batteries/backup without grid power, in hours. */
  backupHours: number | null;
  backupPower: string;
  /** Can be carried in your evacuation vehicle. */
  portable: boolean;
  location: string;
  /** Last date it and its accessories were checked (ISO date). */
  checkedAt: string | null;
};

export type Medication = {
  id: string;
  name: string;
  personId: string;
  dose: string;
  schedule: string;
  daysOnHand: number | null;
  refrigerate: boolean;
  /** Missing doses would be dangerous (insulin, seizure, heart, transplant meds...). */
  critical: boolean;
  rxNumber: string;
  pharmacy: string;
  prescriber: string;
  /** Expiry date on the label (YYYY-MM-DD), if entered. */
  expires?: string | null;
};

export type AccessPlan = {
  people: Record<string, PersonAccess>;
  /** External alert channels the household has set up (ALERT_CHANNELS ids). */
  channels: Record<string, boolean>;
  devices: MedicalDevice[];
  medications: Medication[];
  power: { medicalBaseline: boolean; utilityNotified: boolean; backupSource: boolean; chargingPlan: boolean };
  /** Medication logistics done once for the household (MED_CHECKS ids). */
  medChecks: Record<string, boolean>;
};

export const emptyCaregiver = (): Caregiver => ({ name: "", relationship: "", email: "", notifiedAt: null, notifiedEmail: "", fireAlerts: false });
export const emptyPersonAccess = (): PersonAccess => ({ needs: [], transport: "", helper: "", backupHelper: "", leaveAt: "warning", medicalNotes: "", notes: "", practicedAt: null, caregiver: emptyCaregiver() });
export const emptyAccessPlan = (): AccessPlan => ({ people: {}, channels: {}, devices: [], medications: [], power: { medicalBaseline: false, utilityNotified: false, backupSource: false, chargingPlan: false }, medChecks: {} });

// ---- catalogs ----------------------------------------------------------------

export type NeedInfo = {
  id: AbilityNeed;
  label: string;
  short: string;
  /** Extra minutes this need usually adds to getting out the door. */
  extraMinutes: number;
  /** Personalized evacuation steps for someone with this need. */
  steps: string[];
  /** Alert channels that work for this need. */
  alerts: ("visual" | "vibration" | "sound" | "speech" | "person")[];
  keywords: RegExp;
};

export const NEEDS: NeedInfo[] = [
  { id: "wheelchair", label: "Uses a wheelchair", short: "Wheelchair", extraMinutes: 20, alerts: ["sound", "visual", "vibration"], keywords: /wheel ?chair|scooter|paraly|quadripleg|parapleg/i,
    steps: ["Confirm the vehicle can carry the wheelchair, or register with a paratransit or county evacuation-assistance program now.", "Keep a clear path (36 in / 90 cm) from bed to exit and to the vehicle.", "Pack the charger, a tire repair kit, and a seat cushion with the chair.", "Know how to lift or transfer safely; practice with your helper."] },
  { id: "mobility", label: "Limited mobility or stamina", short: "Mobility", extraMinutes: 15, alerts: ["sound", "visual", "vibration"], keywords: /mobility|walker|cane|crutch|stamina|frail|fall|hip|knee/i,
    steps: ["Leave at the Evacuation Warning; don't wait for an order.", "Keep the walker or cane next to the bed at night.", "Stage the go-bag by the exit so no one has to carry it from another room.", "Plan where to rest if the route to the car is long."] },
  { id: "blind", label: "Blind or low vision", short: "Low vision", extraMinutes: 10, alerts: ["sound", "speech", "vibration", "person"], keywords: /blind|low vision|vision|sight|visually/i,
    steps: ["Mark the go-bag and medications with tactile labels or large print.", "Keep a spare cane by the bed and at the exit.", "Smoke can hide landmarks: practice the route to the vehicle by touch and sound.", "Store an audio or large-print copy of the plan on your phone."] },
  { id: "deaf", label: "Deaf or hard of hearing", short: "Hearing", extraMinutes: 5, alerts: ["visual", "vibration", "person"], keywords: /deaf|hearing|hard of hearing|asl|cochlear/i,
    steps: ["Use strobe or bed-shaker smoke alarms and a NOAA weather radio with an alert strobe.", "Sign up for county alerts by text, and turn on Wireless Emergency Alerts.", "Keep hearing-aid batteries and a pen and notepad in the go-bag.", "Text-to-911 works in California: text 911 if calling isn't possible."] },
  { id: "cognitive", label: "Memory, cognitive, or developmental disability", short: "Cognitive", extraMinutes: 15, alerts: ["person", "speech", "visual"], keywords: /dementia|alzheim|memory|cognitive|autis|developmental|intellectual|confus/i,
    steps: ["Use a simple, picture-based plan card and practice it often.", "Assign one calm person to stay with them the whole time.", "Pack comfort items, an ID bracelet, and a recent photo.", "Tell shelter staff about needs on arrival; ask for a quiet area."] },
  { id: "speech", label: "Speech or communication disability", short: "Communication", extraMinutes: 5, alerts: ["sound", "visual", "vibration"], keywords: /speech|non-?verbal|aac|communicat|stutter|aphasia/i,
    steps: ["Pack a charged AAC device and a laminated communication board.", "Carry a card that explains how they communicate.", "Pre-write text messages for 911 and family."] },
  { id: "oxygen", label: "Uses oxygen or breathing support", short: "Oxygen", extraMinutes: 15, alerts: ["sound", "visual", "vibration"], keywords: /oxygen|copd|respirat|breath|cpap|bipap|ventilat|asthma/i,
    steps: ["Leave at the Evacuation Warning: smoke worsens breathing fast.", "Carry enough portable oxygen for the trip plus several hours.", "Keep oxygen away from flames and heat; never smoke near it.", "Pack N95 masks sized for them, and tell the shelter about oxygen needs."] },
  { id: "power", label: "Depends on powered medical equipment", short: "Power-dependent", extraMinutes: 15, alerts: ["sound", "visual", "vibration"], keywords: /dialysis|ventilat|pump|suction|power|electric|feeding/i,
    steps: ["Enroll in your utility's Medical Baseline program for advance Public Safety Power Shutoff notice.", "Keep at least 72 hours of backup power, or a plan to reach power fast.", "Know which shelters or community resource centers can charge equipment."] },
  { id: "serviceAnimal", label: "Has a service animal", short: "Service animal", extraMinutes: 5, alerts: [], keywords: /service (dog|animal)|guide dog/i,
    steps: ["Pack food, water, leash, harness, and vaccination records for the service animal.", "Service animals are allowed in public shelters; carry their records anyway."] },
  { id: "sensory", label: "Sensory sensitivities (noise, crowds, light)", short: "Sensory", extraMinutes: 5, alerts: ["vibration", "visual", "person"], keywords: /sensory|autis|anxiety|ptsd|noise/i,
    steps: ["Pack noise-reducing headphones, sunglasses, and comfort items.", "Plan a quieter destination (a friend's home) before a crowded shelter."] },
];
export const needInfo = (id: AbilityNeed) => NEEDS.find((n) => n.id === id)!;

/** Needs suggested by what the household wrote in "Support needs". */
export function suggestNeeds(supportNeeds: string): AbilityNeed[] {
  if (!supportNeeds.trim()) return [];
  return NEEDS.filter((n) => n.keywords.test(supportNeeds)).map((n) => n.id);
}

export const TRANSPORT: [TransportMode, string, string][] = [
  ["household", "Household vehicle", "Rides in one of your vehicles."],
  ["accessible", "Wheelchair-accessible vehicle", "Ramp or lift van that the household has."],
  ["paratransit", "Paratransit / county assistance", "Registered with paratransit or the county's evacuation-assistance list."],
  ["neighbor", "Neighbor, friend, or caregiver", "Someone outside the household picks them up."],
  ["self", "Drives themself", "Can drive independently."],
];

export const BASE_MINUTES = 15;

export type AlertChannel = { id: string; label: string; detail: string; url?: string; helps: string };
export const ALERT_CHANNELS: AlertChannel[] = [
  { id: "wea", label: "Wireless Emergency Alerts on every phone", detail: "Phone Settings → Notifications → turn on Emergency and Public Safety alerts. They vibrate and sound even on silent.", helps: "Vibration + sound + text" },
  { id: "county", label: "County emergency alerts by text and email", detail: "Register each phone and email with your county's system.", url: "https://calalerts.org/", helps: "Text for Deaf/hard-of-hearing; voice calls for blind/low vision" },
  { id: "zones", label: "Know your evacuation zone", detail: "Look up your zone in Genasys Protect (or your county's zone map) so you recognize it in alerts.", url: "https://protect.genasys.com/", helps: "Everyone" },
  { id: "radio", label: "NOAA weather radio with alert strobe or bed shaker", detail: "Works when cell service and power are down. Accessories add light or vibration.", helps: "Visual + vibration at night" },
  { id: "alarms", label: "Strobe / bed-shaker / low-frequency smoke alarms", detail: "A 520 Hz low-frequency alarm wakes more people with hearing loss; strobes and bed shakers work without sound.", helps: "Deaf/hard-of-hearing, deep sleepers" },
  { id: "buddy", label: "A neighbor agrees to knock and check in person", detail: "Trade numbers and agree they'll come to the door if an order is issued.", helps: "Anyone who might miss a phone alert" },
  { id: "text911", label: "Everyone knows Text-to-911", detail: "Available across California. Text your location and emergency to 911 when calling isn't possible.", helps: "Deaf, hard of hearing, speech disabilities" },
];

export type DeviceInfo = { kind: DeviceKind; powered: boolean; portable: boolean; pack: string };
export const DEVICES: DeviceInfo[] = [
  { kind: "Oxygen concentrator", powered: true, portable: true, pack: "Spare batteries, car charger, tubing, cannulas" },
  { kind: "Oxygen tanks", powered: false, portable: true, pack: "Regulator, wrench, tubing; secure tanks upright" },
  { kind: "CPAP / BiPAP", powered: true, portable: true, pack: "Battery pack, DC cord, mask, distilled water" },
  { kind: "Power wheelchair / scooter", powered: true, portable: false, pack: "Charger, spare tube or tire kit, manual backup chair" },
  { kind: "Manual wheelchair", powered: false, portable: true, pack: "Cushion, tire repair kit, gloves" },
  { kind: "Walker / cane", powered: false, portable: true, pack: "Spare tips; a folding cane in the go-bag" },
  { kind: "Hearing aids / cochlear processor", powered: true, portable: true, pack: "Spare batteries or charger, dry case" },
  { kind: "Glasses / low-vision aids", powered: false, portable: true, pack: "Spare pair, magnifier, cleaning cloth" },
  { kind: "Insulin pump / CGM", powered: true, portable: true, pack: "Infusion sets, sensors, backup pens and meter, charger" },
  { kind: "Home dialysis", powered: true, portable: false, pack: "Know your backup dialysis center; 3-day emergency diet" },
  { kind: "Ventilator", powered: true, portable: true, pack: "External batteries, manual resuscitation bag, circuits" },
  { kind: "Suction machine", powered: true, portable: true, pack: "Battery, manual suction device, catheters" },
  { kind: "Nebulizer", powered: true, portable: true, pack: "Battery or car adapter, tubing, medication vials" },
  { kind: "Feeding pump", powered: true, portable: true, pack: "Battery, extension sets, gravity-feed bags, formula" },
  { kind: "Communication device (AAC)", powered: true, portable: true, pack: "Charger, power bank, laminated paper board" },
  { kind: "Other", powered: false, portable: true, pack: "Accessories and instructions" },
];
export const deviceInfo = (kind: DeviceKind) => DEVICES.find((d) => d.kind === kind) ?? DEVICES[DEVICES.length - 1];

/** Backup power goal for powered equipment: a multi-day Public Safety Power Shutoff. */
export const BACKUP_TARGET_HOURS = 72;
/** Medication supply goals, in days. */
export const MED_MIN_DAYS = 7;
export const MED_GOAL_DAYS = 14;

export const MED_CHECKS: [string, string, string][] = [
  ["list", "Medication list printed and in the go-bag", "Use the printable card below; keep a photo on your phone too."],
  ["cooler", "Cooler and ice packs ready for refrigerated medicine", "Insulin and some biologics must stay cool on the road."],
  ["pharmacy", "Asked the pharmacy about early or emergency refills", "During a declared emergency, California pharmacists can provide emergency refills. Bring Rx numbers."],
  ["containers", "Medicines kept in original labeled containers", "Shelters and pharmacies need to identify them."],
  ["insurance", "Insurance and pharmacy cards copied", "Keep copies with your medication list."],
];

// ---- analysis ------------------------------------------------------------------

export type AccessPerson = { id: string; name: string; supportNeeds: string };
export type AccessGap = { area: "Evacuation" | "Alerts" | "Equipment" | "Medications"; title: string; copy: string; personId?: string };
export type AccessAnalysis = {
  evacuation: number; alerts: number; equipment: number; medications: number; overall: number;
  withNeeds: AccessPerson[]; gaps: AccessGap[];
  leadMinutes: (id: string) => number;
};

const pct = (n: number, d: number) => (d === 0 ? 100 : Math.round((n / d) * 100));
const DAY = 86_400_000;
export const isStale = (iso: string | null, days = 180) => !iso || Date.now() - Date.parse(iso) > days * DAY;

export function personAccess(plan: AccessPlan, id: string): PersonAccess {
  // CHANGE 3: Fill in the caregiver separately, because the outer spread would replace the
  // whole nested object and leave gaps in a partly filled one.
  const saved: Partial<PersonAccess> = plan.people[id] ?? {};
  return { ...emptyPersonAccess(), ...saved, caregiver: { ...emptyCaregiver(), ...(saved.caregiver ?? {}) } };
}

// CHANGE 4: Deep merge for edits to one person. A shallow spread of { caregiver: { email } }
// would erase the caregiver's name and relationship; this keeps every field not being edited.
export function patchPersonAccess(plan: AccessPlan, id: string, change: PersonAccessPatch): AccessPlan {
  const current = personAccess(plan, id);
  return { ...plan, people: { ...plan.people, [id]: { ...current, ...change, caregiver: { ...current.caregiver, ...(change.caregiver ?? {}) } } } };
}

// CHANGE 5: Address checks for the page. Same rule as the caregiver-alert Edge Function, which
// is the one that decides; here it only avoids a pointless request.
export const isEmail = (v: string) => v.trim().length <= 254 && /^[^\s@<>(),;:"\\[\]]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(v.trim());
export const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function analyzeAccess(plan: AccessPlan, people: AccessPerson[]): AccessAnalysis {
  const gaps: AccessGap[] = [];
  const withNeeds = people.filter((p) => personAccess(plan, p.id).needs.length > 0);
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? "";

  // Evacuation: every person with needs has transport, a helper, leaves early, and has practiced.
  let evacDone = 0, evacTotal = 0;
  for (const person of withNeeds) {
    const a = personAccess(plan, person.id);
    const checks: [boolean, string, string][] = [
      [a.transport !== "", `Choose how ${person.name} will evacuate`, "Pick a vehicle, paratransit, or a person who will drive."],
      [!(a.needs.includes("wheelchair") && (a.transport === "household" || a.transport === "self")), `Confirm a ride that fits ${person.name}'s wheelchair`, "A household car may not fit the chair. Use an accessible vehicle or register for paratransit."],
      [a.transport === "self" || a.helper.trim() !== "", `Assign a helper for ${person.name}`, "Name the person responsible for helping them get out."],
      [a.leaveAt === "warning", `Plan for ${person.name} to leave at the Warning`, "People who need more time should go at the Evacuation Warning, before an order."],
      [!isStale(a.practicedAt, 365), `Practice ${person.name}'s evacuation`, "A timed practice run shows how long it really takes."],
    ];
    for (const [ok, title, copy] of checks) { evacTotal++; if (ok) evacDone++; else gaps.push({ area: "Evacuation", title, copy, personId: person.id }); }
  }
  const unprofiled = people.filter((p) => p.supportNeeds.trim() && personAccess(plan, p.id).needs.length === 0);
  for (const p of unprofiled) { evacTotal++; gaps.push({ area: "Evacuation", title: `Add ${p.name}'s access needs`, copy: `Their household profile notes "${p.supportNeeds}".`, personId: p.id }); }
  const evacuation = pct(evacDone, evacTotal);

  // Alerts: the external channels set up.
  const alertDone = ALERT_CHANNELS.filter((c) => plan.channels[c.id]).length;
  const alerts = pct(alertDone, ALERT_CHANNELS.length);
  const needsVisual = withNeeds.some((p) => personAccess(plan, p.id).needs.includes("deaf"));
  if (needsVisual && !plan.channels.alarms) gaps.push({ area: "Alerts", title: "Add strobe or bed-shaker alarms", copy: "Someone in your household may not hear a smoke alarm or siren." });
  if (!plan.channels.county) gaps.push({ area: "Alerts", title: "Sign up for county emergency alerts", copy: "Evacuation orders go out through your county's alert system." });
  if (!plan.channels.wea) gaps.push({ area: "Alerts", title: "Turn on Wireless Emergency Alerts", copy: "Check every phone in the household." });

  // Equipment: powered devices have 72 h of backup, everything checked in the last 6 months.
  let eqDone = 0, eqTotal = 0;
  for (const d of plan.devices) {
    const who = nameOf(d.personId);
    eqTotal++; if (!isStale(d.checkedAt)) eqDone++; else gaps.push({ area: "Equipment", title: `Check the ${d.name || d.kind}`, copy: `Test it and its accessories${who ? ` for ${who}` : ""}; last check was over 6 months ago.` });
    if (d.powered) {
      eqTotal++;
      if ((d.backupHours ?? 0) >= BACKUP_TARGET_HOURS) eqDone++;
      else gaps.push({ area: "Equipment", title: `Extend backup power for the ${d.name || d.kind}`, copy: `${d.backupHours ? `${d.backupHours} hours` : "No backup runtime"} recorded; aim for ${BACKUP_TARGET_HOURS} hours to ride out a power shutoff.` });
    }
  }
  const powered = plan.devices.some((d) => d.powered) || withNeeds.some((p) => personAccess(plan, p.id).needs.some((n) => n === "power" || n === "oxygen"));
  if (powered) {
    eqTotal += 2;
    if (plan.power.medicalBaseline) eqDone++; else gaps.push({ area: "Equipment", title: "Enroll in Medical Baseline", copy: "Your utility gives Medical Baseline customers extra notice before a Public Safety Power Shutoff." });
    if (plan.power.backupSource) eqDone++; else gaps.push({ area: "Equipment", title: "Arrange a backup power source", copy: "A battery station, generator (outdoors only), or vehicle inverter." });
  }
  const equipment = pct(eqDone, eqTotal);

  // Medications: supply on hand and the household logistics.
  let medDone = 0, medTotal = 0;
  for (const m of plan.medications) {
    medTotal++;
    const goal = m.critical ? MED_GOAL_DAYS : MED_MIN_DAYS;
    if ((m.daysOnHand ?? 0) >= goal) medDone++;
    else gaps.push({ area: "Medications", title: `Build up ${m.name}${nameOf(m.personId) ? ` for ${nameOf(m.personId)}` : ""}`, copy: `${m.daysOnHand ?? 0} days on hand; aim for ${goal}${m.critical ? " because it's critical" : ""}.` });
  }
  if (plan.medications.length) {
    const checks = MED_CHECKS.filter(([id]) => id !== "cooler" || plan.medications.some((m) => m.refrigerate));
    medTotal += checks.length; medDone += checks.filter(([id]) => plan.medChecks[id]).length;
    if (plan.medications.some((m) => m.refrigerate) && !plan.medChecks.cooler) gaps.push({ area: "Medications", title: "Ready a cooler for refrigerated medicine", copy: "Keep ice packs frozen so you can leave in minutes." });
    if (!plan.medChecks.list) gaps.push({ area: "Medications", title: "Print the vital medication card", copy: "Shelters and pharmacies need names, doses, and Rx numbers." });
  }
  const medications = pct(medDone, medTotal);

  const overall = Math.round((evacuation + alerts + equipment + medications) / 4);
  const leadMinutes = (id: string) => BASE_MINUTES + personAccess(plan, id).needs.reduce((s, n) => s + needInfo(n).extraMinutes, 0);
  return { evacuation, alerts, equipment, medications, overall, withNeeds, gaps, leadMinutes };
}

// ---- normalization ---------------------------------------------------------------

const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const flags = (v: unknown): Record<string, boolean> => (v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === "boolean")) : {});
const NEED_IDS = new Set(NEEDS.map((n) => n.id));
const KINDS = new Set(DEVICES.map((d) => d.kind));

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

// CHANGE 6: Lazy normalization for the caregiver. Profiles saved before this feature have no
// caregiver, so they get an empty one when read; no database backfill is needed.
function normalizeCaregiver(raw: unknown): Caregiver {
  const c = obj(raw);
  return { ...c, name: str(c.name), relationship: str(c.relationship), email: str(c.email), notifiedAt: typeof c.notifiedAt === "string" ? c.notifiedAt : null, notifiedEmail: str(c.notifiedEmail), fireAlerts: c.fireAlerts === true };
}

// CHANGE 7: Every object below starts from what was saved ("...r", "...p", "...d", "...m") and
// then cleans the fields this version knows. Rebuilding from a fixed list used to drop
// unrecognized fields, and the next autosave erased them from the database.
export function normalizeAccess(raw: unknown): AccessPlan {
  const base = emptyAccessPlan();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Record<string, unknown>;
  const people: Record<string, PersonAccess> = {};
  if (r.people && typeof r.people === "object") for (const [id, v] of Object.entries(r.people as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const p = v as Record<string, unknown>;
    people[id] = {
      ...p,
      needs: Array.isArray(p.needs) ? p.needs.filter((n): n is AbilityNeed => NEED_IDS.has(n as AbilityNeed)) : [],
      transport: TRANSPORT.some(([m]) => m === p.transport) ? (p.transport as TransportMode) : "",
      helper: str(p.helper), backupHelper: str(p.backupHelper),
      leaveAt: p.leaveAt === "order" ? "order" : "warning",
      medicalNotes: str(p.medicalNotes), notes: str(p.notes),
      practicedAt: typeof p.practicedAt === "string" ? p.practicedAt : null,
      caregiver: normalizeCaregiver(p.caregiver),
    };
  }
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : []);
  return {
    ...r,
    people,
    channels: flags(r.channels),
    devices: list(r.devices).map((d) => ({
      ...d,
      id: str(d.id) || Math.random().toString(36).slice(2), kind: KINDS.has(d.kind as DeviceKind) ? (d.kind as DeviceKind) : "Other", name: str(d.name), personId: str(d.personId),
      powered: Boolean(d.powered), backupHours: num(d.backupHours), backupPower: str(d.backupPower), portable: d.portable !== false, location: str(d.location),
      checkedAt: typeof d.checkedAt === "string" ? d.checkedAt : null,
    })),
    medications: list(r.medications).map((m) => ({
      ...m,
      id: str(m.id) || Math.random().toString(36).slice(2), name: str(m.name), personId: str(m.personId), dose: str(m.dose), schedule: str(m.schedule),
      daysOnHand: num(m.daysOnHand), refrigerate: Boolean(m.refrigerate), critical: Boolean(m.critical), rxNumber: str(m.rxNumber), pharmacy: str(m.pharmacy), prescriber: str(m.prescriber),
      expires: normalizeExpiry(m.expires),
    })),
    power: { ...obj(r.power), ...base.power, ...flags(r.power) },
    medChecks: flags(r.medChecks),
  };
}

/** Sample accessibility plan for the guest demo household (Robert, 74, mobility assistance). */
export function demoAccessPlan(): AccessPlan {
  const p = emptyAccessPlan();
  return {
    ...p,
    people: {
      robert: { ...emptyPersonAccess(), needs: ["mobility", "oxygen"], transport: "household", helper: "owner", backupHelper: "The Garcias (neighbors)", leaveAt: "warning", medicalNotes: "COPD. Allergic to penicillin.", notes: "Sleeps in the downstairs bedroom." },
    },
    channels: { wea: true, county: true },
    devices: [
      { id: "demo-o2", kind: "Oxygen concentrator", name: "Portable oxygen concentrator", personId: "robert", powered: true, backupHours: 8, backupPower: "2 spare batteries + car charger", portable: true, location: "Robert's bedroom", checkedAt: null },
      { id: "demo-walker", kind: "Walker / cane", name: "Rolling walker", personId: "robert", powered: false, backupHours: null, backupPower: "", portable: true, location: "By Robert's bed", checkedAt: new Date(Date.now() - 30 * DAY).toISOString().slice(0, 10) },
    ],
    medications: [
      { id: "demo-m1", name: "Tiotropium inhaler", personId: "robert", dose: "2 puffs", schedule: "Once daily, morning", daysOnHand: 20, refrigerate: false, critical: true, rxNumber: "", pharmacy: "Poway pharmacy", prescriber: "" },
      { id: "demo-m2", name: "Metoprolol", personId: "robert", dose: "25 mg", schedule: "Twice daily", daysOnHand: 5, refrigerate: false, critical: true, rxNumber: "", pharmacy: "Poway pharmacy", prescriber: "" },
    ],
  };
}
