// =============================================================================
// CAL FIRE topic catalog
// -----------------------------------------------------------------------------
// Curated "intents" for the Readiness Advisor. Each topic:
//   * belongs to a menu group, so people can browse instead of typing,
//   * lists catchphrases - the everyday ways someone might ask about it
//     ("brush clearance", "how far should my shed be", "go bag") - which the
//     conversation engine matches against what the user typed,
//   * points at one or more pages/sections of the scraped fire.ca.gov content
//     (see calfireKnowledge.ts). The answer quotes that content verbatim, so the
//     topic list never holds a second, hand-copied version of CAL FIRE's text,
//   * names related topics, offered as follow-up buttons so the conversation
//     can keep flowing to nearby subjects.
//
// Every section of every non-incident page in cleaned_output.md is referenced
// by at least one topic below (see `uncoveredSections`, which is checked in
// development). Incident pages and yearly archives are handled by the incident
// queries in advisorEngine.ts instead.
// =============================================================================

import {
  blocksFromLines,
  blocksWithFacts,
  norm,
  sectionWithChildren,
  type Block,
  type KbPage,
  type KbSection,
  type KnowledgeBase,
} from "./calfireKnowledge";

// -----------------------------------------------------------------------------
// Page titles (exactly as they appear after "# " in cleaned_output.md)
// -----------------------------------------------------------------------------
const P = {
  home: "The California Department of Forestry and Fire Protection",
  support: "Support Programs",
  resources: "Resources",
  contacts: "CAL FIRE Contacts",
  dspace: "Defensible Space",
  harden: "Home Hardening",
  about:
    "The California Department of Forestry and Fire Protection (CAL FIRE) serves and safeguards the people and protects the property and resources of California",
  current: "Current Emergency Incidents",
  impact: "Defending People, Wildland, and California's Way of Life",
  camp: "Remembering the Camp Fire",
  stats: "Statistics",
  prepare: "Wildfire is coming. Are you ready?",
  ready: "Get Ready",
  go: "Get Ready to Go",
  set: "Get Set",
  dashboards: "Resilience Dashboards",
  prevention: "Prevention",
  whatWeDo: "What We Do",
  allHazard: "All-Hazard Response",
  fireProtection: "Fire Protection",
  aviation: "Aviation Program",
  frap: "Fire and Resource Assessment Program",
  outreach: "Fire Safety Outreach",
  nrm: "Natural Resource Management",
  forestHealth: "Forest Health",
  fuels: "Fuels Reduction",
  rx: "Prescribed Fire",
  urban: "Urban and Community Forestry",
  vmp: "Vegetation Management Program",
  resilience: "Wildfire Resilience",
  tribal: "Tribal Affairs Program",
} as const;

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

/** A pointer into the scraped content. */
export interface TopicRef {
  page: string; // page title (one of P.*)
  intro?: boolean; // include the page's intro text
  sections?: string[]; // section headings (exact, else prefix match); sub-sections are included
  filter?: RegExp; // keep only paragraphs / list items matching this
  guide?: string[]; // items from the Home Hardening visual-guide transcript, by label
  facts?: boolean; // render "Label: value" lines as a table (statistics)
  brief?: boolean; // only the first paragraph of each section (overviews)
}

/** Menu groups shown in the "Wildfire topics" tab and in the directed option list. */
export type TopicGroupId = "prepare" | "dspace" | "harden" | "evacuate" | "prevent" | "incidents" | "about" | "programs" | "contacts";

export interface TopicGroup {
  id: TopicGroupId;
  label: string; // button text
  blurb: string; // one line shown when the group is opened
  phrases: string[]; // catchphrases that open this group's sub-menu
}

/** Personalisation inputs available to a topic (from the household profile). */
export interface TopicContext {
  county: string; // e.g. "San Diego" ("" when not set)
  own: boolean; // true when `county` is the household's county, false when the user asked about another county
}

export interface Topic {
  id: string;
  group: TopicGroupId;
  title: string; // the question as shown on buttons
  about: string; // short noun phrase used in the reply lead ("Zone 0")
  phrases: string[]; // catchphrases that map to this topic
  refs: TopicRef[];
  related: string[]; // ids of follow-up topics (or ReadyCA FAQ ids from advisor.ts)
  /** Optional household-specific lines shown under the quoted content. */
  personal?: (kb: KnowledgeBase, ctx: TopicContext) => string[];
}

// -----------------------------------------------------------------------------
// Groups
// -----------------------------------------------------------------------------

export const TOPIC_GROUPS: TopicGroup[] = [
  {
    id: "prepare",
    label: "Get ready, set, go!",
    blurb: "CAL FIRE's Ready, Set, Go! approach to wildfire preparedness.",
    phrases: ["ready set go", "preparedness topics", "how to prepare", "getting prepared"],
  },
  {
    id: "dspace",
    label: "Defensible space",
    blurb: "Clearing and spacing vegetation in the zones around your home.",
    phrases: ["defensible space topics", "yard", "landscaping", "vegetation around my house"],
  },
  {
    id: "harden",
    label: "Home hardening",
    blurb: "Making each part of your home more resistant to embers, flames and heat.",
    phrases: ["home hardening topics", "parts of my house", "building materials"],
  },
  {
    id: "evacuate",
    label: "Evacuation & alerts",
    blurb: "Knowing when to leave, what to bring, and how to get alerts.",
    phrases: ["evacuation topics", "leaving my home", "evacuation help"],
  },
  {
    id: "prevent",
    label: "Prevention & permits",
    blurb: "Preventing sparks: campfires, burning debris, equipment, target shooting and fireworks.",
    phrases: ["prevention topics", "permits", "permit"],
  },
  {
    id: "incidents",
    label: "Fires & statistics",
    blurb: "Current and past wildfires, yearly statistics, and the fire-season outlook. You can also ask about a specific fire by name or year.",
    phrases: ["past fires", "fire history", "incidents", "incident", "fire statistics", "wildfire history", "historic fires"],
  },
  {
    id: "about",
    label: "About CAL FIRE",
    blurb: "Who CAL FIRE is, what it does, and how to work with it.",
    phrases: ["about cal fire topics", "cal fire info", "the department"],
  },
  {
    id: "programs",
    label: "Forestry & resilience programs",
    blurb: "Fuels reduction, prescribed fire, forest health, grants and other programs.",
    phrases: ["programs", "forestry", "forestry programs", "resilience programs", "land management"],
  },
  {
    id: "contacts",
    label: "Contacts & resources",
    blurb: "Phone numbers, local CAL FIRE units, partner agencies and helpful links.",
    phrases: ["contacts", "contact info", "contact information", "resources", "links", "helpful links"],
  },
];

// -----------------------------------------------------------------------------
// Personalisation helpers
// -----------------------------------------------------------------------------

/** All unit rows from the contacts page ("- Butte: Unit: BTU; Mailing Address: ..."). */
const unitRows = (kb: KnowledgeBase) => {
  const page = kb.pageByTitle.get(P.contacts);
  if (!page) return [];
  return page.sections
    .filter((s) => /Region Units$/.test(s.heading))
    .flatMap((s) => s.lines.filter((l) => l.startsWith("- ")).map((l) => ({ region: s.heading.replace(/ Units$/, ""), line: l.slice(2) })));
};

/**
 * Find the CAL FIRE unit (or contract-county fire department) that lists a
 * county. Unit names combine counties ("Nevada-Yuba Placer", "Sonoma-Lake-Napa"),
 * so a normalized "contains" check is used.
 */
export function findLocalUnit(kb: KnowledgeBase, county: string): { unit?: string; region?: string; partner?: string } {
  if (!county) return {};
  const c = norm(county);
  const unit = unitRows(kb).find((r) => norm(r.line.split(":")[0]).includes(c));
  if (unit) return { unit: unit.line, region: unit.region };
  // Not a CAL FIRE unit? CAL FIRE also lists contract counties and partner county fire departments.
  const resources = kb.pageByTitle.get(P.resources);
  const partner = resources?.sections
    .filter((s) => /^(Contract Counties|CAL FIRE Units)$/.test(s.heading))
    .flatMap((s) => s.lines)
    .find((l) => norm(l).includes(c));
  return partner ? { partner: partner.replace(/^- /, "") } : {};
}

/** Lines of a fire-season declaration section that mention the household's county. */
function declarationFor(kb: KnowledgeBase, ctx: TopicContext, year: number): string[] {
  if (!ctx.county) return [];
  const page = kb.pageByTitle.get(P.stats);
  const section = page?.sections.find((s) => s.heading.startsWith(`${year} Fire Season Declarations`));
  if (!page || !section) return [];
  const c = norm(ctx.county);
  const line = sectionWithChildren(page, section)
    .flatMap((s) => s.lines)
    .find((l) => l.startsWith("- ") && norm(l.split(":")[0]).includes(c));
  return line
    ? [`For ${ctx.county} County, the ${year} declaration for ${ctx.own ? "your" : "its"} CAL FIRE unit reads: ${line.slice(2)}`]
    : [`${ctx.county} County isn't named in a CAL FIRE unit on the ${year} list. Your local fire department sets its own dates.`];
}

// -----------------------------------------------------------------------------
// Topics
// -----------------------------------------------------------------------------

export const TOPICS: Topic[] = [
  // ======================= Get ready, set, go! ===============================
  {
    id: "cf-ready-overview",
    group: "prepare",
    title: "How do I get ready for wildfire?",
    about: "getting ready for wildfire",
    phrases: ["get ready for wildfire", "prepare for wildfire", "prepare for a wildfire", "wildfire preparedness", "how do i prepare", "how to prepare", "are you ready", "ready set go", "be prepared", "prepare my family", "wildfire is coming", "where do i start with wildfire"],
    refs: [
      { page: P.prepare, intro: true, sections: ["Get ready", "Get set", "Be ready to go"] },
      { page: P.home, sections: ["Are you ready?"] },
    ],
    related: ["cf-get-ready", "cf-get-set", "cf-go", "cf-harden-and-space"],
  },
  {
    id: "cf-get-ready",
    group: "prepare",
    title: "What does \"Get Ready\" involve?",
    about: "the Get Ready step",
    phrases: ["get ready step", "being ready", "ready step", "step one", "first step", "required 100 feet"],
    refs: [{ page: P.ready, intro: true, sections: ["CREATE DEFENSIBLE SPACE", "Get Ready"] }],
    related: ["cf-dspace-what", "cf-harden-what", "cf-get-set"],
  },
  {
    id: "cf-get-set",
    group: "prepare",
    title: "What does \"Get Set\" involve?",
    about: "the Get Set step",
    phrases: ["get set", "getting set", "wildfire action plan", "action plan", "family communication plan", "communication plan", "family plan", "evacuation plan", "make a plan", "help me plan", "create a plan", "plan"],
    refs: [{ page: P.set, intro: true, sections: ["STEPS TO GETTING SET", "Get Set"] }],
    related: ["cf-supply-kit", "cf-go", "cf-checklist-app"],
  },
  {
    id: "cf-supply-kit",
    group: "prepare",
    title: "What does CAL FIRE say about an emergency supply kit?",
    about: "emergency supply kits",
    phrases: ["emergency supply kit", "supply kit", "emergency kit", "evacuation bag", "disaster kit", "survival kit", "three days", "72 hours"],
    refs: [
      { page: P.set, sections: ["STEPS TO GETTING SET"], filter: /Supply Kit/i },
      { page: P.go, sections: ["When immediate evacuation is necessary"], filter: /Supply Kit/i },
      { page: P.prepare, sections: ["Recommended Websites"], filter: /three days|checklist/i },
    ],
    related: ["pack", "missing", "cf-get-set"],
  },
  {
    id: "cf-checklist-app",
    group: "prepare",
    title: "Is there a Ready for Wildfire checklist on my phone?",
    about: "the Ready for Wildfire checklist",
    phrases: ["checklist", "ready for wildfire checklist", "wildfire app", "phone app", "mobile app", "on my phone", "text messages", "en espanol", "spanish", "espanol", "preparedness plan"],
    refs: [{ page: P.prepare, sections: ["CREATE ON YOUR PHONE"] }],
    related: ["cf-alerts", "cf-get-set", "cf-self-assessment"],
  },
  {
    id: "cf-harden-and-space",
    group: "prepare",
    title: "Why do I need both home hardening and defensible space?",
    about: "home hardening and defensible space together",
    phrases: ["both", "best chance", "will my home survive", "home survive", "house survive", "survive a wildfire", "hardening and defensible space", "defensible space and home hardening"],
    refs: [
      { page: P.prepare, sections: ["Prepare for Wildfire. Harden your Home.", "CREATE DEFENSIBLE SPACE AND HARDEN YOUR HOME"] },
      { page: P.ready, intro: true },
    ],
    related: ["cf-dspace-what", "cf-harden-what", "cf-inspection"],
  },
  {
    id: "cf-self-assessment",
    group: "prepare",
    title: "How can I assess how prepared my property is?",
    about: "the home self-assessment",
    phrases: ["self assessment", "assess my home", "assess my property", "survey", "how prepared is my", "evaluate my home", "custom plan", "personalized plan", "wildfire action plan interactive", "rate my home"],
    refs: [
      { page: P.harden, sections: ["Ready for Wildfire - Self-Assessment"] },
      { page: P.dspace, sections: ["Getting Prepared Resources"] },
    ],
    related: ["cf-inspection", "first", "cf-harden-guide"],
  },
  {
    id: "cf-recommended-sites",
    group: "prepare",
    title: "What other preparedness websites does CAL FIRE recommend?",
    about: "recommended preparedness websites",
    phrases: ["recommended websites", "other websites", "websites", "fema", "red cross", "ready america", "readyforwildfire", "flood", "storm", "pandemic", "terrorism", "homeland security", "oes checklist"],
    refs: [{ page: P.prepare, sections: ["Recommended Websites For Emergency Preparedness"] }],
    related: ["cf-links-agencies", "cf-supply-kit", "cf-alerts"],
  },

  // ============================ Defensible space =============================
  {
    id: "cf-dspace-what",
    group: "dspace",
    title: "What is defensible space?",
    about: "defensible space",
    phrases: ["defensible space", "what is defensible", "buffer zone", "brush clearance", "clear brush", "clearing brush", "vegetation clearance", "clear around my house", "clear my property", "weed abatement", "clear vegetation"],
    refs: [{ page: P.dspace, intro: true, sections: ["Defensible Space"] }],
    related: ["cf-zones", "cf-zone0", "cf-inspection", "cf-county-standards"],
  },
  {
    id: "cf-zones",
    group: "dspace",
    title: "What are the defensible space zones?",
    about: "the defensible space zones",
    phrases: ["zone", "zones", "defensible space zones", "which zone", "what zone", "zone 0 1 2", "three zones"],
    refs: [{ page: P.dspace, sections: ["Zone 0", "Zone 1", "Zone 2"], brief: true }],
    related: ["cf-zone0", "cf-zone1", "cf-zone2"],
  },
  {
    id: "cf-zone0",
    group: "dspace",
    title: "What should I do in Zone 0 (0–5 feet)?",
    about: "Zone 0, the ember-resistant zone",
    phrases: ["zone 0", "zone zero", "ember resistant zone", "ember resistant", "first five feet", "0 5 feet", "five feet", "5 feet", "mulch", "bark", "hardscape", "gravel", "pavers", "next to my house", "against the house", "embers"],
    refs: [
      { page: P.dspace, sections: ["Zone 0"] },
      { page: P.harden, guide: ["Zone 0"] },
    ],
    related: ["cf-zone1", "cf-decks", "cf-fences"],
  },
  {
    id: "cf-zone1",
    group: "dspace",
    title: "What should I do in Zone 1 (within 30 feet)?",
    about: "Zone 1",
    phrases: ["zone 1", "zone one", "30 feet", "thirty feet", "lean clean and green", "lean clean green", "dead plants", "dead leaves", "pine needles", "dry vegetation"],
    refs: [{ page: P.dspace, sections: ["Zone 1"] }],
    related: ["cf-zone2", "cf-horizontal", "cf-vertical"],
  },
  {
    id: "cf-zone2",
    group: "dspace",
    title: "What should I do in Zone 2 (within 100 feet)?",
    about: "Zone 2",
    phrases: ["zone 2", "zone two", "100 feet", "hundred feet", "prc 4291", "4291", "required by law", "law require", "legal requirement", "is it the law", "defensible space required", "defensible space law", "grass height", "four inches", "4 inches", "firewood", "wood pile", "woodpile", "propane", "propane tank"],
    refs: [{ page: P.dspace, sections: ["Zone 2"] }],
    related: ["cf-horizontal", "cf-vertical", "cf-county-standards"],
  },
  {
    id: "cf-vertical",
    group: "dspace",
    title: "How much vertical space do trees and shrubs need?",
    about: "vertical spacing",
    phrases: ["vertical spacing", "vertical space", "ladder fuel", "ladder fuels", "lowest branches", "tree branches", "prune trees", "trim trees", "limb up", "how high"],
    refs: [{ page: P.dspace, sections: ["Vertical Spacing"] }],
    related: ["cf-horizontal", "cf-zone2", "cf-dspace-tips"],
  },
  {
    id: "cf-horizontal",
    group: "dspace",
    title: "How far apart should trees and shrubs be?",
    about: "horizontal spacing",
    phrases: ["horizontal spacing", "horizontal space", "space between trees", "space between shrubs", "spacing", "slope", "how far apart", "distance between trees", "steep"],
    refs: [{ page: P.dspace, sections: ["Horizontal Spacing"] }],
    related: ["cf-vertical", "cf-zone1", "cf-dspace-tips"],
  },
  {
    id: "cf-dspace-tips",
    group: "dspace",
    title: "Any tips for clearing vegetation safely?",
    about: "tips for clearing vegetation",
    phrases: ["tips", "when to mow", "mow", "mowing", "string trimmer", "drought", "clearing safely", "hot or windy"],
    refs: [{ page: P.dspace, sections: ["Tips"] }],
    related: ["cf-equipment", "cf-zone2", "cf-dspace-what"],
  },
  {
    id: "cf-county-standards",
    group: "dspace",
    title: "Does my county have stricter defensible space rules?",
    about: "county defensible space standards",
    phrases: ["stricter", "county standards", "county requirements", "county rules", "local requirements", "local rules", "local ordinance", "ordinances", "my county require"],
    refs: [{ page: P.dspace, sections: ["Your County may have Stricter Standards"] }],
    related: ["cf-local-unit", "cf-dspace-what", "cf-inspection"],
    personal: (kb, { county, own }) => {
      if (!county) return ["Set your county under My Household and I can point out whether CAL FIRE mentions it here."];
      const text = kb.pageByTitle.get(P.dspace)?.sections.find((s) => s.heading.startsWith("Your County"))?.lines.join(" ") ?? "";
      return norm(text).includes(norm(county))
        ? [`${own ? `Your household is in ${county} County, which` : `${county} County`} CAL FIRE mentions above. Check its local page for the exact rules.`]
        : [`CAL FIRE doesn't single out ${county} County here, so check with your local fire department or fire protection district.`];
    },
  },
  {
    id: "cf-inspection",
    group: "dspace",
    title: "How do I get a defensible space inspection?",
    about: "defensible space inspections",
    phrases: ["inspection", "inspections", "inspect my property", "request an inspection", "selling my home", "sell my house", "selling my house", "real estate", "inspection dashboard", "qualified entity", "training request", "model defensible space"],
    refs: [
      { page: P.dspace, intro: true, filter: /Real Estate/ },
      { page: P.dspace, sections: ["REQUEST SERVICES", "Defensible Space Inspection Dashboard"] },
      { page: P.prepare, sections: ["CREATE DEFENSIBLE SPACE AND HARDEN YOUR HOME"], filter: /sell|inspection/i },
    ],
    related: ["cf-fhsz", "cf-self-assessment", "cf-resilience-dashboards"],
  },

  // ============================= Home hardening ==============================
  {
    id: "cf-harden-what",
    group: "harden",
    title: "What is home hardening?",
    about: "home hardening",
    phrases: ["home hardening", "harden my home", "harden my house", "hardening", "harden", "fire resistant materials", "fireproof", "protect my house", "protect my home", "make my home safer", "make my house safer", "retrofit my home", "ignition resistant"],
    refs: [
      { page: P.harden, intro: true, sections: ["Protect Your Home from Wildfires", "Prepare Your Home"] },
      { page: P.ready, intro: true, filter: /Home Hardening means/ },
    ],
    related: ["cf-harden-guide", "cf-roof", "cf-vents", "cf-windows"],
  },
  {
    id: "cf-harden-guide",
    group: "harden",
    title: "Show me CAL FIRE's visual home hardening checklist",
    about: "the visual home hardening guide",
    phrases: ["visual guide", "home hardening checklist", "hardening checklist", "every part of my home", "whole house", "all home hardening", "full checklist"],
    refs: [
      { page: P.harden, sections: ["Home Hardening"] },
      { page: P.harden, guide: ["*"] },
    ],
    related: ["cf-roof", "cf-decks", "cf-harden-resources"],
  },
  {
    id: "cf-roof",
    group: "harden",
    title: "How do I protect my roof, skylights and dormers?",
    about: "roofs and roof attachments",
    phrases: ["roof", "roofs", "roofing", "shingles", "shingle", "class a", "shake roof", "wood shake", "solar panel", "solar panels", "skylight", "skylights", "dormer"],
    refs: [
      { page: P.harden, sections: ["Roof and Roof Attachments"] },
      { page: P.harden, guide: ["Roofs", "Dormer", "Skylight"] },
    ],
    related: ["cf-gutters", "cf-chimney", "cf-vents"],
  },
  {
    id: "cf-chimney",
    group: "harden",
    title: "How should I protect my chimney?",
    about: "chimneys and stovepipes",
    phrases: ["chimney", "stovepipe", "fireplace", "flue", "spark arrestor", "wood stove"],
    refs: [
      { page: P.harden, guide: ["Chimney"] },
      { page: P.dspace, sections: ["Zone 0"], filter: /chimney/i },
    ],
    related: ["cf-roof", "cf-zone0"],
  },
  {
    id: "cf-gutters",
    group: "harden",
    title: "How do I protect my gutters?",
    about: "gutters",
    phrases: ["gutter", "gutters", "gutter cover", "gutter guard", "drip edge", "vinyl gutters"],
    refs: [
      { page: P.harden, sections: ["Gutters"] },
      { page: P.harden, guide: ["Gutters"] },
    ],
    related: ["cf-roof", "cf-eaves"],
  },
  {
    id: "cf-vents",
    group: "harden",
    title: "How do I make my vents ember-resistant?",
    about: "vents",
    phrases: ["vent", "vents", "attic", "attic vent", "crawlspace", "crawl space", "mesh", "metal mesh", "vent screen", "ember resistant vents", "1 8 inch"],
    refs: [
      { page: P.harden, sections: ["Vents"] },
      { page: P.harden, guide: ["Vents"] },
    ],
    related: ["cf-eaves", "cf-roof", "cf-harden-resources"],
  },
  {
    id: "cf-eaves",
    group: "harden",
    title: "How do I protect my eaves and soffits?",
    about: "eaves and soffits",
    phrases: ["eave", "eaves", "soffit", "soffits", "overhang", "rafter"],
    refs: [
      { page: P.harden, sections: ["Eaves"] },
      { page: P.harden, guide: ["Eaves & Soffits"] },
    ],
    related: ["cf-vents", "cf-siding"],
  },
  {
    id: "cf-siding",
    group: "harden",
    title: "What siding and walls hold up best to wildfire?",
    about: "exterior siding and walls",
    phrases: ["siding", "walls", "exterior wall", "exterior walls", "stucco", "dry rot", "wood siding", "fiber cement"],
    refs: [
      { page: P.harden, sections: ["Exterior Siding"] },
      { page: P.harden, guide: ["Walls & Siding"] },
    ],
    related: ["cf-windows", "cf-eaves"],
  },
  {
    id: "cf-windows",
    group: "harden",
    title: "How do I make my windows more fire-resistant?",
    about: "windows",
    phrases: ["window", "windows", "tempered glass", "double pane", "dual pane", "single pane", "glass", "window screens", "vinyl windows"],
    refs: [
      { page: P.harden, sections: ["Windows"] },
      { page: P.harden, guide: ["Windows"] },
    ],
    related: ["cf-doors", "cf-siding", "cf-roof"],
  },
  {
    id: "cf-doors",
    group: "harden",
    title: "How do I protect my doors and garage?",
    about: "exterior doors and garages",
    phrases: ["door", "doors", "garage", "garage door", "weather stripping", "weatherstripping", "gasket", "threshold", "sliding door", "screen door"],
    refs: [
      { page: P.harden, sections: ["Exterior Doors"] },
      { page: P.harden, guide: ["Garage"] },
    ],
    related: ["cf-windows", "cf-property-access"],
  },
  {
    id: "cf-decks",
    group: "harden",
    title: "How do I protect my deck, porch or balcony?",
    about: "decks, porches, balconies and stairs",
    phrases: ["deck", "decks", "porch", "porches", "balcony", "balconies", "stairs", "patio", "deck boards", "under my deck", "patio furniture"],
    refs: [
      { page: P.harden, sections: ["Decks, Porches, Balconies, and Stairs"] },
      { page: P.harden, guide: ["Decks"] },
    ],
    related: ["cf-zone0", "cf-fences", "cf-attachments"],
  },
  {
    id: "cf-fences",
    group: "harden",
    title: "Are fences attached to my house a risk?",
    about: "fences and gates",
    phrases: ["fence", "fences", "fencing", "gate", "gates", "privacy fence", "vinyl fence", "wood fence"],
    refs: [
      { page: P.harden, sections: ["Fences"] },
      { page: P.harden, guide: ["Fences"] },
    ],
    related: ["cf-zone0", "cf-attachments", "cf-decks"],
  },
  {
    id: "cf-attachments",
    group: "harden",
    title: "What about carports, awnings and other attachments?",
    about: "combustible attachments",
    phrases: ["carport", "carports", "awning", "awnings", "attachment", "attachments", "retaining wall", "combustible attachments"],
    refs: [{ page: P.harden, sections: ["Combustible Attachments"] }],
    related: ["cf-fences", "cf-sheds", "cf-misc-structures"],
  },
  {
    id: "cf-sheds",
    group: "harden",
    title: "How far should a shed be from my home?",
    about: "sheds and accessory buildings",
    phrases: ["shed", "sheds", "outbuilding", "outbuildings", "accessory building", "accessory buildings", "detached garage", "barn", "storage shed", "how far should my shed"],
    refs: [
      { page: P.harden, sections: ["Accessory Buildings"] },
      { page: P.harden, guide: ["Sheds"] },
    ],
    related: ["cf-misc-structures", "cf-attachments", "cf-zone2"],
  },
  {
    id: "cf-misc-structures",
    group: "harden",
    title: "What about gazebos, RVs, boats and play structures?",
    about: "miscellaneous structures",
    phrases: ["gazebo", "rv", "rvs", "boat", "boats", "playground", "play structure", "swing set", "chicken coop", "arbor", "pergola", "trailer", "doormat", "door mat", "cushions", "planter", "planters"],
    refs: [
      { page: P.harden, sections: ["Miscellaneous Structures"] },
      { page: P.harden, guide: ["Miscellaneous Structures"] },
    ],
    related: ["cf-sheds", "cf-property-access", "cf-zone0"],
  },
  {
    id: "cf-property-access",
    group: "harden",
    title: "What about my address sign, hoses and driveway?",
    about: "address signs, water supply and driveways",
    phrases: ["address visible", "my address", "address sign", "house number", "garden hose", "hose", "hoses", "water supply", "driveway", "driveways", "access road", "where to park", "move my car", "vehicles"],
    refs: [{ page: P.harden, guide: ["Address", "Water Supply", "Driveways & Access Roads"] }],
    related: ["cf-misc-structures", "cf-go", "cf-doors"],
  },
  {
    id: "cf-harden-resources",
    group: "harden",
    title: "Where can I find more home hardening resources?",
    about: "home hardening resources",
    phrases: ["home hardening resources", "low cost retrofit", "retrofit list", "retrofit guide", "home retrofit", "wui products", "wui code", "products handbook", "building materials listing", "building in the wildland", "home hardening contact", "osfm home hardening", "wildfire prepared", "ibhs", "nist"],
    refs: [{ page: P.harden, sections: ["Additional Resources"] }],
    related: ["cf-fhsz", "cf-rebuilding", "cf-harden-guide"],
  },
  {
    id: "cf-fhsz",
    group: "harden",
    title: "What are fire hazard severity zones?",
    about: "fire hazard severity zones",
    phrases: ["fire hazard severity zone", "fire hazard severity zones", "fhsz", "hazard zone", "very high fire hazard", "high fire hazard", "natural hazard disclosure", "hazard map", "am i in a fire zone"],
    refs: [
      { page: P.prepare, sections: ["CREATE DEFENSIBLE SPACE AND HARDEN YOUR HOME"], filter: /fire hazard severity/i },
      { page: P.frap, sections: ["Program Areas"], filter: /Natural Hazard Disclosure/i },
      { page: P.resources, sections: ["Fire and Emergency Response"], filter: /Hazard Severity/i },
      { page: P.harden, sections: ["Additional Resources"], filter: /Hazard Severity/i },
    ],
    related: ["cf-inspection", "cf-frap", "cf-harden-resources"],
  },
  {
    id: "cf-rebuilding",
    group: "harden",
    title: "How should I rebuild after a wildfire?",
    about: "rebuilding after wildfire",
    phrases: ["rebuild", "rebuilding", "after a wildfire", "after the fire", "after a fire", "lost my home", "burned down", "fire recovery", "recover after", "damaged by fire", "trees damaged"],
    refs: [
      { page: P.current, sections: ["Rebuilding After Wildfire"] },
      { page: P.urban, sections: ["Urban Forestry and Fire Recovery"] },
    ],
    related: ["cf-harden-what", "cf-harden-resources", "cf-tree-care"],
  },

  // ========================== Evacuation & alerts ============================
  {
    id: "cf-go",
    group: "evacuate",
    title: "How do I get ready to go (evacuate)?",
    about: "getting ready to evacuate",
    phrases: ["ready to go", "get ready to go", "when to evacuate", "when should i evacuate", "evacuation guide", "evacuate", "evacuation", "evacuating", "leave my home", "leave my house", "what to wear", "what should i wear", "protective clothing", "trapped", "evacuate early", "go step"],
    refs: [{ page: P.go, intro: true, sections: ["Before evacuation is necessary", "When immediate evacuation is necessary", "Go - Evacuation Guide"] }],
    related: ["cf-alerts", "pack", "cf-pets-evac", "cf-supply-kit"],
  },
  {
    id: "cf-alerts",
    group: "evacuate",
    title: "How do I get emergency alerts (AwareCA)?",
    about: "emergency alerts and AwareCA",
    phrases: ["alerts", "alert", "awareca", "aware ca", "emergency alerts", "get alerts", "sign up for alerts", "text alerts", "warnings", "emergency information", "notifications", "evacuation orders", "how will i know"],
    refs: [
      { page: P.prepare, sections: ["Emergency Alerts (AwareCA)"] },
      { page: P.home, sections: ["Latest News"], filter: /AwareCA/ },
      { page: P.go, sections: ["Before evacuation is necessary"], filter: /alerts/i },
    ],
    related: ["official", "cf-go", "cf-checklist-app"],
  },
  {
    id: "cf-pets-evac",
    group: "evacuate",
    title: "What does CAL FIRE say about evacuating with pets?",
    about: "evacuating with pets",
    phrases: ["evacuate with pets", "evacuating pets", "pet evacuation", "animal evacuation", "take my pets", "take my dog", "take my cat", "livestock", "horses", "animals during a fire"],
    refs: [
      { page: P.go, sections: ["When immediate evacuation is necessary"], filter: /pets/i },
      { page: P.set, sections: ["STEPS TO GETTING SET"], filter: /pets/i },
    ],
    related: ["pets", "cf-go", "cf-get-set"],
  },

  // ========================= Prevention & permits ============================
  {
    id: "cf-prevention",
    group: "prevent",
    title: "How can I help prevent wildfires?",
    about: "wildfire prevention",
    phrases: ["prevent", "prevention", "prevent wildfires", "prevent a wildfire", "one less spark", "stop wildfires", "how do wildfires start", "avoid starting a fire", "sparks"],
    refs: [{ page: P.prevention, intro: true, sections: ["Our Wildfire Prevention Programs", "More Prevention Programs"] }],
    related: ["cf-campfire", "cf-burn-permit", "cf-equipment", "cf-target-shooting"],
  },
  {
    id: "cf-campfire",
    group: "prevent",
    title: "What are the rules for campfires?",
    about: "campfire safety",
    phrases: ["campfire", "campfires", "campfire permit", "camp fire safety", "camp fire permit", "fire pit", "portable stove", "gas stove", "camping", "bonfire", "smores", "put out a campfire", "extinguish"],
    refs: [
      { page: P.prevention, sections: ["More Prevention Programs"], filter: /campfire/i },
      { page: P.outreach, intro: true, sections: ["Fire Safety Outreach", "Wildfire Preparedness", "Outdoor Fire Safety"] },
    ],
    related: ["cf-burn-permit", "cf-fireworks", "cf-prevention"],
  },
  {
    id: "cf-burn-permit",
    group: "prevent",
    title: "How do I get a burn permit for yard debris?",
    about: "burn permits and debris burning",
    phrases: ["burn permit", "burn permits", "debris burning", "burn debris", "burn pile", "burning leaves", "backyard burning", "can i burn", "burn yard waste", "permit to burn", "burn day", "burning brush"],
    refs: [
      { page: P.prevention, sections: ["More Prevention Programs"], filter: /burn/i },
      { page: P.prepare, sections: ["CAL FIRE Burn Permit Application"] },
    ],
    related: ["cf-campfire", "cf-equipment", "cf-prescribed-fire"],
  },
  {
    id: "cf-equipment",
    group: "prevent",
    title: "How do I use lawn mowers and tools without starting a fire?",
    about: "using equipment safely",
    phrases: ["equipment", "lawn mower", "lawnmower", "weed eater", "weed eater", "weed whacker", "chainsaw", "power tools", "doing the right thing the wrong way"],
    refs: [{ page: P.prevention, sections: ["More Prevention Programs"], filter: /lawn mowers|equipment/i }],
    related: ["cf-dspace-tips", "cf-target-shooting", "cf-prevention"],
  },
  {
    id: "cf-target-shooting",
    group: "prevent",
    title: "Can target shooting start a wildfire?",
    about: "target shooting and fire safety",
    phrases: ["target shooting", "shooting", "gun", "guns", "gun safety", "ammunition", "firearm", "rifle", "targets"],
    refs: [{ page: P.prevention, sections: ["More Prevention Programs"], filter: /Gun safety|target/i }],
    related: ["cf-equipment", "cf-campfire", "cf-prevention"],
  },
  {
    id: "cf-fireworks",
    group: "prevent",
    title: "What does CAL FIRE say about fireworks?",
    about: "fireworks safety",
    phrases: ["fireworks", "firework", "fourth of july", "4th of july", "sparklers"],
    refs: [
      { page: P.outreach, intro: true },
      { page: P.whatWeDo, sections: ["We all have a role to play"] },
      { page: P.stats, sections: ["State Fire Marshal"], filter: /Fireworks/ },
    ],
    related: ["cf-campfire", "cf-prevention", "cf-osfm"],
  },
  {
    id: "cf-prevention-grants",
    group: "prevent",
    title: "What wildfire prevention grants are available?",
    about: "wildfire prevention grants",
    phrases: ["grant", "grants", "funding", "wildfire prevention grants", "apply for a grant", "financial assistance", "money for fire prevention", "tribal wildfire resilience grants"],
    refs: [
      { page: P.prevention, sections: ["Wildfire Prevention Grants"] },
      { page: P.dashboards, intro: true, filter: /grant/i },
      { page: P.tribal, sections: ["CAL FIRE Grant Opportunities"] },
    ],
    related: ["cf-forest-health", "cf-urban-forestry", "cf-wildfire-resilience"],
  },

  // ========================== Fires & statistics =============================
  {
    id: "cf-current-stats",
    group: "incidents",
    title: "What are this year's wildfire numbers?",
    about: "this year's wildfire statistics",
    phrases: ["statistics", "stats", "how many fires", "how many wildfires", "acres burned this year", "this year", "year to date", "ytd", "numbers", "total emergency responses", "emergency responses", "fatalities this year", "structures destroyed this year"],
    refs: [
      { page: P.current, intro: true, facts: true },
      { page: P.stats, intro: true, sections: ["Current Year"] },
    ],
    related: ["cf-active", "cf-seasonal-outlook", "cf-statistics-reports"],
  },
  {
    id: "cf-seasonal-outlook",
    group: "incidents",
    title: "What is the seasonal fire outlook?",
    about: "the seasonal outlook",
    phrases: ["outlook", "seasonal outlook", "fire outlook", "fire forecast", "fire season forecast", "el nino", "drought conditions", "rainfall", "rain", "winter outlook", "fire danger", "fire risk this season", "northern california", "southern california", "fuel moisture"],
    refs: [{ page: P.current, sections: ["Seasonal Outlook"] }],
    related: ["cf-season-declarations", "cf-current-stats", "predict"],
  },
  {
    id: "cf-season-declarations",
    group: "incidents",
    title: "When does fire season start in my area?",
    about: "the 2026 fire season declarations",
    phrases: ["fire season", "fire season start", "when does fire season", "fire season dates", "season declaration", "season declarations", "summer preparedness", "winter preparedness", "peak season", "declaration", "declared", "fire season begin", "fire season end"],
    refs: [{ page: P.stats, sections: ["2026 Fire Season Declarations"] }],
    related: ["cf-season-2024", "cf-seasonal-outlook", "cf-local-unit"],
    personal: (kb, ctx) => declarationFor(kb, ctx, 2026),
  },
  {
    id: "cf-season-2024",
    group: "incidents",
    title: "What were the 2024 fire season declarations?",
    about: "the 2024 fire season declarations",
    phrases: ["2024 fire season declarations", "2024 declarations", "2024 summer preparedness"],
    refs: [{ page: P.stats, sections: ["2024 Fire Season Declarations"] }],
    related: ["cf-season-2023", "cf-season-declarations"],
    personal: (kb, ctx) => declarationFor(kb, ctx, 2024),
  },
  {
    id: "cf-season-2023",
    group: "incidents",
    title: "What were the 2023 fire season declarations?",
    about: "the 2023 fire season declarations",
    phrases: ["2023 fire season declarations", "2023 declarations", "2023 summer preparedness"],
    refs: [{ page: P.stats, sections: ["2023 Fire Season Declarations"] }],
    related: ["cf-season-2024", "cf-season-declarations"],
    personal: (kb, ctx) => declarationFor(kb, ctx, 2023),
  },
  {
    id: "cf-statistics-reports",
    group: "incidents",
    title: "What statistics and reports does CAL FIRE publish?",
    about: "CAL FIRE's statistics and reports",
    phrases: ["reports", "report", "redbook", "redbooks", "year in review", "top 20", "fire siege report", "e fund", "suppression expenditures", "calstats", "historical statistics", "annual statistics", "arson arrests", "legislatively mandated", "mandated reports", "retardant"],
    refs: [
      { page: P.stats, sections: ["2025 Year in Review", "California Wildfires", "Aviation", "Law Enforcement", "Incident Response", "State Fire Marshal", "Other Reports", "Past Wildfire Activity Statistics", "Program Contacts"] },
      { page: P.resources, intro: true, filter: /legislatively mandated/ },
    ],
    related: ["cf-current-stats", "cf-incident-data", "cf-public-records"],
  },
  {
    id: "cf-active",
    group: "incidents",
    title: "Are there any active fires right now?",
    about: "active incidents",
    phrases: [], // handled by the engine's active-incident query, which lists live data
    refs: [{ page: P.current, intro: true, filter: /Ongoing/ }],
    related: ["cf-current-stats", "cf-alerts", "cf-incident-disclaimer"],
  },
  {
    id: "cf-incident-disclaimer",
    group: "incidents",
    title: "How current is CAL FIRE's incident information?",
    about: "how incident information is published",
    phrases: ["disclaimer", "how accurate", "how current", "up to date", "how often updated", "small fires", "less than 10 acres", "under 10 acres", "fire not listed", "why isnt my fire listed", "not on the list"],
    refs: [{ page: P.current, sections: ["DISCLAIMER"] }],
    related: ["cf-alerts", "cf-local-unit", "cf-active"],
  },
  {
    id: "cf-incident-data",
    group: "incidents",
    title: "Can developers access CAL FIRE incident data?",
    about: "incident data for developers",
    phrases: ["api", "data access", "developer", "developers", "csv", "json", "geojson", "geo json", "download data", "raw data", "incident data"],
    refs: [{ page: P.current, sections: ["DATA ACCESS FOR SOFTWARE DEVELOPERS"] }],
    related: ["cf-statistics-reports", "cf-frap"],
  },
  {
    id: "cf-camp-memorial",
    group: "incidents",
    title: "What happened in the Camp Fire?",
    about: "the Camp Fire",
    phrases: ["remembering the camp fire", "paradise", "concow", "deadliest and most destructive", "into the fire", "camp fire history", "camp fire paradise"],
    refs: [{ page: P.camp, intro: true, sections: ["Into the Fire"] }],
    related: ["cf-toughest-fires", "cf-rebuilding", "cf-impact"],
  },
  {
    id: "cf-toughest-fires",
    group: "incidents",
    title: "Why are California's wildfires getting worse?",
    about: "California's toughest fires and the new normal",
    phrases: ["toughest fires", "new normal", "climate change", "getting worse", "worse every year", "2020 fires", "4 2 million acres", "hotter and drier", "why so many fires", "catastrophic"],
    refs: [
      { page: P.fireProtection, sections: ["Fighting California's Toughest Fires", "The New Normal"] },
      { page: P.impact, sections: ["As California gets hotter"] },
    ],
    related: ["cf-camp-memorial", "cf-investment", "cf-fire-protection"],
  },

  // ============================== About CAL FIRE =============================
  {
    id: "cf-about",
    group: "about",
    title: "What is CAL FIRE?",
    about: "CAL FIRE",
    phrases: ["what is cal fire", "about cal fire", "who is cal fire", "who are cal fire", "department of forestry", "forestry and fire protection", "who runs cal fire", "director", "fire chief", "joe tyler", "wade crowfoot", "governor", "31 million acres", "36 counties"],
    refs: [
      // The home page intro is the tagline plus the same yearly totals shown on
      // "Current Emergency Incidents" (quoted by cf-current-stats), so only the tagline is used here.
      { page: P.home, intro: true, filter: /Serves and Safeguards/ },
      { page: P.home, sections: ["About CAL FIRE", "CAL FIRE Spotlight"] },
    ],
    related: ["cf-mission-values", "cf-what-we-do", "cf-impact"],
  },
  {
    id: "cf-mission-values",
    group: "about",
    title: "What are CAL FIRE's mission and values?",
    about: "CAL FIRE's mission and values",
    phrases: ["mission", "values", "core values", "mission statement", "integrity", "history", "140 years", "45 day report", "leadership", "vision"],
    refs: [{ page: P.about, intro: true, sections: ["We operate with shared values."] }],
    related: ["cf-about", "cf-support-programs", "cf-tribal"],
  },
  {
    id: "cf-what-we-do",
    group: "about",
    title: "What does CAL FIRE do?",
    about: "what CAL FIRE does",
    phrases: ["what does cal fire do", "what we do", "services", "cal fire services", "responsibilities", "role of cal fire"],
    refs: [{ page: P.whatWeDo, intro: true, sections: ["All-Hazard Response", "OFFICE OF THE STATE FIRE MARSHAL", "Preventing Wildfire", "NATURAL RESOURCES MANAGEMENT", "We all have a role to play", "Our Impact"] }],
    related: ["cf-programs-list", "cf-all-hazard", "cf-initial-attack"],
  },
  {
    id: "cf-programs-list",
    group: "about",
    title: "What programs does CAL FIRE run?",
    about: "CAL FIRE's programs",
    phrases: ["all programs", "list of programs", "cal fire programs", "what programs", "mobile equipment", "fleet", "vehicles", "3000 vehicles", "biomass", "bulldozers", "fire engines"],
    refs: [{ page: P.whatWeDo, sections: ["MORE Programs", "All Programs"] }],
    related: ["cf-fire-protection", "cf-nrm", "cf-osfm"],
  },
  {
    id: "cf-impact",
    group: "about",
    title: "What impact does CAL FIRE have?",
    about: "CAL FIRE's impact",
    phrases: ["impact", "our impact", "how many firefighters", "largest firefighting force", "firefighting force", "95", "10 acres or less", "acres treated", "inspections in the sra", "economic impact", "major employer", "staff"],
    refs: [{ page: P.impact, intro: true, sections: ["As California gets hotter", "EMERGENCY RESPONSE", "Wildfire Mitigation", "ECONOMIC IMPACT"] }],
    related: ["cf-law-enforcement", "cf-state-forests", "cf-aviation"],
  },
  {
    id: "cf-law-enforcement",
    group: "about",
    title: "Does CAL FIRE investigate fires and arson?",
    about: "CAL FIRE law enforcement",
    phrases: ["law enforcement", "arson", "arsonist", "arsonists", "investigate", "investigation", "fire cause investigation", "civil cost recovery", "fire retardant standards", "who caused"],
    refs: [
      { page: P.impact, sections: ["CAL FIRE LAW ENFORCEMENT"] },
      { page: P.fireProtection, sections: ["Cooperation is Key"], filter: /Law Enforcement/ },
    ],
    related: ["cf-impact", "cf-statistics-reports"],
  },
  {
    id: "cf-state-forests",
    group: "about",
    title: "What are Demonstration State Forests?",
    about: "Demonstration State Forests",
    phrases: ["demonstration state forest", "demonstration state forests", "state forests", "state forest", "redwoods", "85000 acres", "public recreation"],
    refs: [
      { page: P.impact, sections: ["Demonstration State Forests"] },
      { page: P.nrm, intro: true, filter: /Demonstration State Forests/ },
    ],
    related: ["cf-nrm", "cf-forest-health"],
  },
  {
    id: "cf-all-hazard",
    group: "about",
    title: "Does CAL FIRE respond to emergencies other than wildfires?",
    about: "all-hazard response",
    phrases: ["all hazard", "all risk", "non fire", "other emergencies", "floods", "earthquake", "earthquakes", "medical aid", "hazardous materials", "hazmat", "incident command", "ics", "emergency management", "oroville dam", "san bruno"],
    refs: [{ page: P.allHazard, intro: true, sections: ["All Hazard Response", "Emergency Management", "Incident Command Response"] }],
    related: ["cf-we-train-for", "cf-fire-protection", "cf-what-we-do"],
  },
  {
    id: "cf-we-train-for",
    group: "about",
    title: "What emergencies do CAL FIRE crews train for?",
    about: "what CAL FIRE trains for",
    phrases: ["train for", "training", "search and rescue", "swift water", "swift water rescue", "rescue", "car accident", "automobile accidents", "vehicle accidents", "paramedics", "structure fires", "training centers"],
    refs: [
      { page: P.allHazard, sections: ["We Train For"] },
      { page: P.fireProtection, sections: ["Cooperation is Key"], filter: /training centers/ },
    ],
    related: ["cf-all-hazard", "cf-osfm"],
  },
  {
    id: "cf-fire-protection",
    group: "about",
    title: "How does CAL FIRE fight wildfires?",
    about: "CAL FIRE fire protection",
    phrases: ["fire protection", "fight fires", "fight wildfires", "fighting fires", "firefighting", "how do firefighters", "unified command", "cooperation", "mobile equipment facility", "davis"],
    refs: [{ page: P.fireProtection, intro: true, sections: ["We Are CAL FIRE", "Cooperation is Key"] }],
    related: ["cf-aviation", "cf-initial-attack", "cf-toughest-fires"],
  },
  {
    id: "cf-initial-attack",
    group: "about",
    title: "How quickly can CAL FIRE reach a new fire?",
    about: "initial attack",
    phrases: ["initial attack", "how fast", "how quickly", "response time", "20 minutes", "reach a fire", "remote"],
    refs: [
      { page: P.whatWeDo, sections: ["Initial Attack"] },
      { page: P.aviation, intro: true, filter: /20 minutes/ },
    ],
    related: ["cf-aviation", "cf-fire-protection"],
  },
  {
    id: "cf-aviation",
    group: "about",
    title: "What aircraft does CAL FIRE fly?",
    about: "the CAL FIRE Aviation Program",
    phrases: ["aviation", "aircraft", "air tanker", "air tankers", "airtanker", "airtankers", "helicopter", "helicopters", "planes", "airplanes", "c 130", "firehawk", "s 2t", "super huey", "ov 10", "king air", "drones", "uas", "maffs", "air fleet", "air attack", "helitack"],
    refs: [{ page: P.aviation, intro: true, sections: ["Meet our interactive 3d fleet", "CAL FIRE Aviation", "Other Program Information"] }],
    related: ["cf-initial-attack", "cf-fire-protection"],
  },
  {
    id: "cf-osfm",
    group: "about",
    title: "What does the Office of the State Fire Marshal do?",
    about: "the Office of the State Fire Marshal",
    phrases: ["state fire marshal", "fire marshal", "osfm", "state fire training", "fire training", "pipeline", "pipeline safety", "building materials listing"],
    refs: [
      { page: P.whatWeDo, sections: ["OFFICE OF THE STATE FIRE MARSHAL"] },
      { page: P.contacts, sections: ["Office of State Fire Marshal"] },
      { page: P.resources, sections: ["Office of the State Fire Marshal"] },
    ],
    related: ["cf-harden-resources", "cf-we-train-for"],
  },
  {
    id: "cf-jobs",
    group: "about",
    title: "How can I work for CAL FIRE?",
    about: "jobs at CAL FIRE",
    phrases: ["job", "jobs", "hiring", "career", "careers", "work for cal fire", "join cal fire", "become a firefighter", "employment", "apply for a job", "forestry technician", "forestry assistant", "recruitment", "exam"],
    refs: [
      { page: P.home, sections: ["We're Hiring - Join CAL FIRE"] },
      { page: P.contacts, sections: ["Equal Employment Opportunity"], filter: /Job Opportunities|recruitment/i },
      { page: P.impact, sections: ["ECONOMIC IMPACT"] },
    ],
    related: ["cf-support-programs", "cf-tribal"],
  },
  {
    id: "cf-support-programs",
    group: "about",
    title: "What are CAL FIRE's support programs (EEO, RVETS)?",
    about: "CAL FIRE's support programs",
    phrases: ["support programs", "eeo", "equal employment", "equal employment opportunity", "rvets", "r v e t s", "veterans", "returning veterans", "veteran", "professional standards", "discrimination complaint"],
    refs: [
      { page: P.support, intro: true },
      { page: P.about, intro: true, filter: /additional programs/ },
      { page: P.contacts, sections: ["Equal Employment Opportunity", "Returning Veterans", "Professional Standards Program"] },
    ],
    related: ["cf-jobs", "cf-contact-departments"],
  },
  {
    id: "cf-news",
    group: "about",
    title: "What's the latest CAL FIRE news?",
    about: "CAL FIRE's latest news",
    phrases: ["news", "latest news", "newsletter", "community newsletter", "community risk reduction", "crr", "whats new", "updates from cal fire"],
    refs: [{ page: P.home, sections: ["Latest News"] }],
    related: ["cf-alerts", "cf-frap-news", "cf-investment"],
  },
  {
    id: "cf-investment",
    group: "about",
    title: "How is California investing in wildfire resilience?",
    about: "wildfire resilience investments",
    phrases: ["billion", "1 billion", "investment", "investments", "invested", "sierra nevada", "high severity", "reforesting", "logging", "unprecedented threats"],
    refs: [
      { page: P.home, sections: ["Unprecedented Threats", "Over $1 Billion Invested"] },
      { page: P.whatWeDo, sections: ["Our Impact"] },
    ],
    related: ["cf-forest-health", "cf-fuels", "cf-resilience-dashboards"],
  },
  {
    id: "cf-tribal",
    group: "about",
    title: "How does CAL FIRE work with California Native American Tribes?",
    about: "the Tribal Affairs Program",
    phrases: ["tribal", "tribe", "tribes", "native american", "indigenous", "tribal affairs", "tribal consultation", "sb 310", "ab 1284", "cultural resources", "tribal stewardship"],
    refs: [{ page: P.tribal, intro: true, sections: ["Policies and New Laws", "Quick Links for Tribal Affairs", "CAL FIRE Grant Opportunities"] }],
    related: ["cf-rx-liability", "cf-prevention-grants", "cf-nrm"],
  },

  // ===================== Forestry & resilience programs ======================
  {
    id: "cf-fuels",
    group: "programs",
    title: "What is fuels reduction?",
    about: "fuels reduction",
    phrases: ["fuels reduction", "fuel reduction", "fuels treatment", "fuel treatment effectiveness", "fuels treatment effectiveness", "thinning", "chipping", "tree thinning", "fuel reduction projects", "fuels viewer", "overgrown vegetation", "roadway clearance"],
    refs: [
      { page: P.fuels, intro: true, sections: ["View Fuels Reduction Projects", "Fuels Treatment Effectiveness Reports"] },
      { page: P.home, sections: ["Fuels Reduction and Effectiveness"] },
      { page: P.prevention, sections: ["Our Wildfire Prevention Programs"], filter: /overgrown vegetation/ },
    ],
    related: ["cf-prescribed-fire", "cf-vmp", "cf-resilience-dashboards"],
  },
  {
    id: "cf-prescribed-fire",
    group: "programs",
    title: "What is prescribed fire?",
    about: "prescribed fire",
    phrases: ["prescribed fire", "prescribed burn", "prescribed burns", "controlled burn", "controlled burns", "beneficial fire", "intentional fire", "good fire"],
    refs: [
      { page: P.rx, intro: true, sections: ["What's a Prescribed Fire?"] },
      { page: P.prevention, sections: ["Our Wildfire Prevention Programs"], filter: /intentional use of fire/ },
    ],
    related: ["cf-rx-liability", "cf-rx-collaboration", "cf-vmp"],
  },
  {
    id: "cf-rx-liability",
    group: "programs",
    title: "Is there liability coverage for prescribed and cultural burning?",
    about: "the Prescribed Fire Liability Fund",
    phrases: ["liability", "liability fund", "claims fund", "cultural burning", "cultural burn", "cultural fire", "burn boss", "prc 4500"],
    refs: [{ page: P.rx, sections: ["First-of-its-kind fund"] }],
    related: ["cf-prescribed-fire", "cf-rx-collaboration", "cf-tribal"],
  },
  {
    id: "cf-rx-collaboration",
    group: "programs",
    title: "Who can I partner with on a prescribed burn?",
    about: "prescribed fire partners",
    phrases: ["prescribed burn association", "prescribed burn associations", "collaborative burn", "burn partners", "nature conservancy", "uc anr", "fire network", "resource conservation district"],
    refs: [{ page: P.rx, sections: ["Resources for Collaboration"] }],
    related: ["cf-prescribed-fire", "cf-rx-liability"],
  },
  {
    id: "cf-vmp",
    group: "programs",
    title: "What is the Vegetation Management Program (VMP)?",
    about: "the Vegetation Management Program",
    phrases: ["vegetation management", "vegetation management program", "vmp", "fuel break", "fuel breaks", "chaparral", "cost sharing", "landowner burn", "senate bill 1704"],
    refs: [
      { page: P.vmp, intro: true, sections: ["Fuel Breaks", "VMP Program Background", "About"] },
      { page: P.prevention, sections: ["Our Wildfire Prevention Programs"], filter: /Vegetation Management Program/ },
    ],
    related: ["cf-vmp-goals", "cf-fuel-treatments", "cf-prescribed-fire"],
  },
  {
    id: "cf-vmp-goals",
    group: "programs",
    title: "What are the goals of the Vegetation Management Program?",
    about: "VMP objectives and goals",
    phrases: ["vmp goals", "management objectives", "sub goals", "program goals", "objectives"],
    refs: [{ page: P.vmp, sections: ["Management Objectives", "Sub Goals"] }],
    related: ["cf-vmp", "cf-fuel-treatments"],
  },
  {
    id: "cf-fuel-treatments",
    group: "programs",
    title: "What are hazardous fuels and fuel treatments?",
    about: "hazardous fuels and fuel treatments",
    phrases: ["hazardous fuels", "fuel treatments", "fuel treatment", "crown fire", "surface fuels", "ceqa", "pfirs"],
    refs: [{ page: P.vmp, sections: ["Fuel Treatments"] }],
    related: ["cf-vmp", "cf-fuels", "cf-vertical"],
  },
  {
    id: "cf-forest-health",
    group: "programs",
    title: "What does CAL FIRE's Forest Health Program do?",
    about: "the Forest Health Program",
    phrases: ["forest health", "healthy forests", "giant sequoia", "giant sequoias", "sequoia", "shelterwood", "forest health grant", "forest health grants", "carbon", "greenhouse gas", "mokelumne", "climate and energy"],
    refs: [{ page: P.forestHealth, intro: true, sections: ["Our Program at Work", "Forest Health Project Examples", "Program Links", "Contact the Forest Health Program"] }],
    related: ["cf-nrm", "cf-wildfire-resilience", "cf-investment"],
  },
  {
    id: "cf-nrm",
    group: "programs",
    title: "How does CAL FIRE manage natural resources?",
    about: "natural resource management",
    phrases: ["natural resource management", "natural resources", "stewardship", "forest practice rules", "timber", "timberland", "timber harvest", "reforestation", "seedlings", "forest pests", "insects", "bark beetle", "pests", "tree disease", "cultural heritage", "archaeological", "wood products", "bioenergy", "environmental protection"],
    refs: [{ page: P.nrm, intro: true }],
    related: ["cf-forest-health", "cf-state-forests", "cf-urban-forestry"],
  },
  {
    id: "cf-urban-forestry",
    group: "programs",
    title: "What is the Urban and Community Forestry Program?",
    about: "Urban and Community Forestry",
    phrases: ["urban forestry", "community forestry", "urban forest", "city trees", "street trees", "tree planting", "plant trees", "tree city usa", "arbor day", "cufac", "urban forestry grants"],
    refs: [
      {
        page: P.urban,
        intro: true,
        sections: ["Get to know CAL FIRE's Urban & Community Forestry Program", "Urban Forestry Grants Program", "Contact the Urban and Community Forestry Program", "We Administer Grants", "Provide Technical Assistance", "Develop and Support Equity and Outreach Programs", "Urban Community Forestry Links"],
      },
    ],
    related: ["cf-tree-care", "cf-prevention-grants", "cf-nrm"],
  },
  {
    id: "cf-tree-care",
    group: "programs",
    title: "How do I care for trees in drought, storms or after a fire?",
    about: "tree care",
    phrases: ["tree care", "trees during drought", "drought trees", "water my trees", "watering trees", "storm ready", "frost", "frost ready", "tree planting guide", "damaged trees", "save my trees"],
    refs: [{ page: P.urban, sections: ["Taking Care of Trees During Drought", "Tree Care", "Urban Forestry and Fire Recovery"] }],
    related: ["cf-urban-forestry", "cf-rebuilding"],
  },
  {
    id: "cf-wildfire-resilience",
    group: "programs",
    title: "What help is there for private forest landowners?",
    about: "the Wildfire Resilience Program",
    phrases: ["wildfire resilience program", "forest landowner", "forest landowners", "private forest", "my forest", "forest legacy", "cfip", "forest stewardship", "block grants", "reforestation center", "moran", "seed bank", "sb 901", "nonindustrial timberland", "landowner assistance"],
    refs: [{ page: P.resilience, intro: true, sections: ["Wildfire Resilience Sub-Programs"] }],
    related: ["cf-forest-health", "cf-vmp", "cf-prevention-grants"],
  },
  {
    id: "cf-resilience-dashboards",
    group: "programs",
    title: "Where can I track wildfire resilience work?",
    about: "the Resilience Dashboards",
    phrases: ["dashboard", "dashboards", "resilience dashboard", "resilience dashboards", "treatment dashboard", "interagency treatment", "subdivision review", "firewise usa", "firewise", "task force dashboard", "track progress"],
    refs: [
      { page: P.dashboards, intro: true },
      { page: P.prepare, sections: ["Resilience Dashboards"] },
    ],
    related: ["cf-fuels", "cf-inspection", "cf-investment"],
  },
  {
    id: "cf-frap",
    group: "programs",
    title: "What is the Fire and Resource Assessment Program (FRAP)?",
    about: "FRAP",
    phrases: ["frap", "fire and resource assessment", "gis", "maps", "mapping", "spatial data", "forest and rangeland assessment", "rangeland", "assessment reports"],
    refs: [{ page: P.frap, sections: ["What is FRAP?", "Connect with FRAP"] }],
    related: ["cf-frap-programs", "cf-frap-news", "cf-fhsz"],
  },
  {
    id: "cf-frap-programs",
    group: "programs",
    title: "What does FRAP work on?",
    about: "FRAP's program areas",
    phrases: ["frap programs", "forest inventory", "forest inventory and analysis", "fia", "carbon inventory", "species conservation", "forest health research", "research grants"],
    refs: [{ page: P.frap, sections: ["Program Areas"] }],
    related: ["cf-frap", "cf-frap-news", "cf-forest-health"],
  },
  {
    id: "cf-frap-news",
    group: "programs",
    title: "What's new from FRAP?",
    about: "FRAP news",
    phrases: ["frap news", "burn severity", "burn severity viewer", "2025 forest and rangeland assessment", "research solicitations", "concept proposals"],
    refs: [{ page: P.frap, sections: ["Latest News"] }],
    related: ["cf-frap", "cf-frap-programs"],
  },

  // ========================== Contacts & resources ===========================
  {
    id: "cf-contact-hq",
    group: "contacts",
    title: "How do I contact CAL FIRE?",
    about: "contacting CAL FIRE",
    phrases: ["contact cal fire", "contact", "phone number", "phone", "call cal fire", "headquarters", "sacramento", "email", "mailing address", "cal fire address", "reach cal fire", "webmaster", "media", "press", "general inquiries"],
    refs: [
      { page: P.contacts, intro: true, sections: ["Sacramento Headquarters", "More information"] },
      { page: P.resources, intro: true, filter: /Need help contacting/ },
      { page: P.stats, sections: ["Program Contacts"], filter: /Media|PIO|FIRE \(3473\)/ },
    ],
    related: ["cf-local-unit", "cf-contact-departments"],
  },
  {
    id: "cf-contact-departments",
    group: "contacts",
    title: "What are the phone numbers for CAL FIRE departments?",
    about: "CAL FIRE department contacts",
    phrases: ["accounting", "board of forestry", "communications office", "cooperative fire", "international visitor", "human resources", "hr", "information technology", "it services", "department phone", "departments", "resource management office", "frap phone"],
    refs: [
      {
        page: P.contacts,
        sections: ["Accounting", "Board of Forestry and Fire Protection", "Communications", "Cooperative Fire", "Equal Employment Opportunity", "Fire Protection", "Fire and Resource Assessment Program (FRAP)", "Human Resources", "Information Technology Services", "Office of State Fire Marshal", "Professional Standards Program", "Resource Management", "Returning Veterans"],
      },
    ],
    related: ["cf-contact-hq", "cf-local-unit"],
  },
  {
    id: "cf-local-unit",
    group: "contacts",
    title: "Which CAL FIRE unit serves my area?",
    about: "CAL FIRE's regional units",
    phrases: ["local unit", "my unit", "cal fire unit", "local cal fire", "nearest cal fire", "cal fire near me", "fire station near me", "unit chief", "region chief", "northern region", "southern region", "my area", "my local"],
    refs: [{ page: P.contacts, sections: ["Northern Region Chief and Assistant Chiefs", "Northern Region Units", "Southern Region Chief and Assistant Chiefs", "Southern Region Units"] }],
    related: ["cf-season-declarations", "cf-contact-hq", "cf-county-standards"],
    personal: (kb, { county, own }) => {
      if (!county) return ["Set your county under My Household and I'll point out the unit that serves you."];
      const found = findLocalUnit(kb, county);
      if (found.unit) return [`${own ? `Your household is in ${county} County, which` : `${county} County`} is served by the ${found.region} unit: ${found.unit}`];
      if (found.partner) return [`${county} County is listed by CAL FIRE as a partner fire agency: ${found.partner}.`];
      return [`${county} County isn't named in CAL FIRE's unit list. For general questions, CAL FIRE directs callers to (916) 653-5123.`];
    },
  },
  {
    id: "cf-doing-business",
    group: "contacts",
    title: "How can my business work with CAL FIRE?",
    about: "doing business with CAL FIRE",
    phrases: ["business", "doing business", "dvbe", "disabled veteran business", "small business", "contractor", "hired equipment", "vendor", "procurement", "excess federal property", "federal excess property"],
    refs: [{ page: P.resources, intro: true }],
    related: ["cf-complaint", "cf-public-records", "cf-contact-hq"],
  },
  {
    id: "cf-complaint",
    group: "contacts",
    title: "How do I commend or complain about CAL FIRE staff?",
    about: "commendations and complaints",
    phrases: ["complaint", "complain", "commend", "commendation", "compliment", "thank a firefighter", "report an employee", "feedback"],
    refs: [
      { page: P.resources, intro: true, filter: /Commend/ },
      { page: P.contacts, sections: ["Professional Standards Program", "Equal Employment Opportunity"] },
    ],
    related: ["cf-contact-hq", "cf-support-programs"],
  },
  {
    id: "cf-public-records",
    group: "contacts",
    title: "How do I request public records from CAL FIRE?",
    about: "public records requests",
    phrases: ["public records", "public records request", "pra", "records request", "govqa", "foia"],
    refs: [
      { page: P.resources, intro: true, filter: /Public Records/ },
      { page: P.stats, sections: ["Program Contacts"], filter: /Public Records/ },
    ],
    related: ["cf-statistics-reports", "cf-contact-hq"],
  },
  {
    id: "cf-links-agencies",
    group: "contacts",
    title: "Which partner agencies and county fire departments does CAL FIRE list?",
    about: "partner agencies",
    phrases: ["partner agencies", "federal agencies", "us forest service", "forest service", "disasterassistance", "disaster assistance", "local 2881", "professional firefighters", "contract counties", "contract county", "county fire departments", "cal fire units list"],
    refs: [{ page: P.resources, sections: ["Federal Agencies", "Other Departments and Organizations", "Contract Counties", "CAL FIRE Units"] }],
    related: ["cf-links-response", "cf-local-unit"],
  },
  {
    id: "cf-links-response",
    group: "contacts",
    title: "What fire and emergency response organizations does CAL FIRE link to?",
    about: "fire and emergency response links",
    phrases: ["emergency response links", "nifc", "national interagency fire center", "nfpa", "fire weather", "firescope", "national fire academy", "us fire administration", "arson investigators", "firefighters memorial", "conservation corps", "fire chiefs association", "calcupa", "fire marshals association"],
    refs: [{ page: P.resources, sections: ["Fire and Emergency Response", "Office of the State Fire Marshal"] }],
    related: ["cf-links-agencies", "cf-links-education"],
  },
  {
    id: "cf-links-education",
    group: "contacts",
    title: "Where can kids and families learn about fire safety?",
    about: "fire safety education",
    phrases: ["fire safety education", "smokey bear", "smokey", "sparky", "sparky the fire dog", "teach my kids", "teach kids", "teach children about fire", "talk to children about fire", "talk to my kids", "talk to kids about fire", "kids about fire", "children about fire", "project learning tree", "treetures", "firewise education", "school fire safety"],
    refs: [
      { page: P.resources, sections: ["Fire Safety Education"] },
      { page: P.prepare, sections: ["Get set"], filter: /children/ },
      { page: P.prepare, sections: ["Recommended Websites"], filter: /Fire Safety Education/ },
    ],
    related: ["children", "cf-links-forestry", "cf-campfire"],
  },
  {
    id: "cf-links-forestry",
    group: "contacts",
    title: "What forestry and general information links does CAL FIRE share?",
    about: "forestry and general information links",
    phrases: ["forestry links", "biodiversity", "fish and wildlife", "society of american foresters", "forestry images", "sudden oak death", "national park service", "state parks", "caltrans", "road conditions", "calosha", "national weather service", "links disclaimer"],
    refs: [{ page: P.resources, sections: ["Resource Management and Forestry", "General Information", "Related CAL FIRE Links Disclaimer"] }],
    related: ["cf-links-agencies", "cf-links-response"],
  },
];

export const TOPIC_BY_ID: Record<string, Topic> = Object.fromEntries(TOPICS.map((t) => [t.id, t]));
export const GROUP_BY_ID: Record<string, TopicGroup> = Object.fromEntries(TOPIC_GROUPS.map((g) => [g.id, g]));

// -----------------------------------------------------------------------------
// Rendering a topic from the knowledge base
// -----------------------------------------------------------------------------

/**
 * The Home Hardening page embeds a "visual guide" slideshow whose transcript
 * was scraped as a flat list: a label line ("Vents") followed by "- " items.
 * Two entries lost their line break during scraping ("Address Make sure your
 * address ...", "Water Supply Have multiple garden hoses ..."), so those labels
 * are recognised by prefix.
 */
const INLINE_GUIDE_LABELS = ["Address", "Water Supply"];

export function visualGuide(kb: KnowledgeBase): Map<string, string[]> {
  const guide = new Map<string, string[]>();
  const transcript = kb.pageByTitle.get(P.harden)?.sections.find((s) => s.heading === "Transcript");
  let label = "";
  for (const raw of transcript?.lines ?? []) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("- ")) {
      if (label) guide.get(label)!.push(line.slice(2));
      continue;
    }
    const inline = INLINE_GUIDE_LABELS.find((l) => line.startsWith(`${l} `));
    if (inline) {
      guide.set(inline, [line.slice(inline.length + 1)]);
      label = "";
      continue;
    }
    label = line;
    guide.set(label, []);
  }
  // Header lines of the slideshow ("HOME HARDENING", "A VISUAL GUIDE TO:") have no items.
  for (const [k, v] of guide) if (!v.length) guide.delete(k);
  return guide;
}

/** Find a section by exact heading, falling back to a prefix match (case-insensitive). */
function findSection(page: KbPage, heading: string): KbSection | undefined {
  const h = heading.toLowerCase();
  return page.sections.find((s) => s.heading.toLowerCase() === h) ?? page.sections.find((s) => s.heading.toLowerCase().startsWith(h));
}

/** Keep only paragraphs and list items that match a filter. */
function filterBlocks(blocks: Block[], filter: RegExp): Block[] {
  const out: Block[] = [];
  for (const b of blocks) {
    if (b.kind === "p" && filter.test(b.text)) out.push(b);
    if (b.kind === "list") {
      const items = b.items.filter((i) => filter.test(i));
      if (items.length) out.push({ ...b, items });
    }
    if (b.kind === "facts") {
      const rows = b.rows.filter(([l, v]) => filter.test(`${l}: ${v}`));
      if (rows.length) out.push({ ...b, rows });
    }
  }
  return out;
}

export interface RenderedTopic {
  blocks: Block[];
  sources: { title: string; url: string }[];
  personal: string[];
}

/**
 * Build the answer for a topic: the quoted CAL FIRE content from each ref,
 * with sub-headings where several sections are combined, the list of source
 * pages, and any household-specific notes.
 */
export function renderTopic(topic: Topic, kb: KnowledgeBase, ctx: TopicContext): RenderedTopic {
  const blocks: Block[] = [];
  const sources = new Map<string, string>();
  const sectionCount = topic.refs.reduce((n, r) => n + (r.sections?.length ?? 0) + (r.intro ? 1 : 0) + (r.guide ? 1 : 0), 0);
  const showHeadings = sectionCount > 1;

  for (const ref of topic.refs) {
    const page = kb.pageByTitle.get(ref.page);
    if (!page) continue;
    const before = blocks.length;
    const toBlocks = (lines: string[]) => {
      let b = ref.facts ? blocksWithFacts(lines) : blocksFromLines(lines);
      if (ref.filter) b = filterBlocks(b, ref.filter);
      if (ref.brief) b = b.filter((x) => x.kind === "p").slice(0, 1);
      return b;
    };

    if (ref.intro) blocks.push(...toBlocks(page.intro));

    for (const heading of ref.sections ?? []) {
      const section = findSection(page, heading);
      if (!section) continue;
      // Brief refs (overviews) only use the section itself; others include sub-sections.
      const parts = ref.brief ? [section] : sectionWithChildren(page, section);
      parts.forEach((s, i) => {
        // The contacts page repeats the heading as the first line of each block.
        const content = toBlocks(s.lines.filter((l) => l.trim() !== s.heading));
        // Heading rules:
        //  * filtered refs quote individual sentences, so no headings;
        //  * brief refs always label each section (e.g. "Zone 0: ...");
        //  * otherwise label sections when several are combined, and always
        //    label sub-sections ("What to do:", "Fixed Wing", ...).
        if (!ref.filter && (ref.brief || showHeadings || i > 0)) blocks.push({ kind: "heading", text: s.heading });
        blocks.push(...content);
      });
    }

    if (ref.guide) {
      const guide = visualGuide(kb);
      const labels = ref.guide[0] === "*" ? [...guide.keys()] : ref.guide;
      const found = labels.filter((l) => guide.has(l));
      if (found.length) {
        blocks.push({ kind: "heading", text: ref.guide[0] === "*" ? "Visual guide: make your home wildfire-ready" : "From CAL FIRE's visual home hardening guide" });
        for (const l of found) {
          if (found.length > 1) blocks.push({ kind: "heading", text: l });
          blocks.push({ kind: "list", items: guide.get(l)! });
        }
      }
    }
    if (blocks.length > before) sources.set(page.url, page.title);
  }

  // Tidy up:
  //  * drop repeated paragraphs (the same sentence appears on several CAL FIRE pages),
  //  * drop a heading immediately repeated by the next heading,
  //  * drop headings with no content after them (e.g. an empty "Get Ready" section).
  const seen = new Set<string>();
  const deduped = blocks.filter((b, i) => {
    if (b.kind === "heading") return !(blocks[i + 1]?.kind === "heading" && (blocks[i + 1] as { text: string }).text === b.text);
    if (b.kind !== "p") return true;
    if (seen.has(b.text)) return false;
    seen.add(b.text);
    return true;
  });
  const cleaned: Block[] = [];
  let contentFollows = false; // walking backwards: has any non-heading block been seen yet?
  for (let i = deduped.length - 1; i >= 0; i--) {
    const b = deduped[i];
    if (b.kind !== "heading") contentFollows = true;
    else if (!contentFollows) continue; // trailing heading with nothing under it
    cleaned.unshift(b);
  }

  return {
    blocks: cleaned,
    sources: [...sources].map(([url, title]) => ({ url, title: shortTitle(title) })),
    personal: topic.personal?.(kb, ctx) ?? [],
  };
}

/** The "About" page has a sentence-long title; show something shorter in citations. */
const shortTitle = (title: string) => (title.length > 70 ? "About CAL FIRE" : title);

/**
 * Development aid: list every section of every non-incident page that no topic
 * points to. Used by the coverage check so new scraped content isn't silently
 * left out of the curated menus (it is still reachable through search).
 */
export function uncoveredSections(kb: KnowledgeBase): string[] {
  const covered = new Set<string>();
  for (const t of TOPICS)
    for (const r of t.refs) {
      const page = kb.pageByTitle.get(r.page);
      if (!page) {
        covered.add(`MISSING PAGE ${r.page}`);
        continue;
      }
      if (r.intro) covered.add(`${page.title} :: (intro)`);
      if (r.guide) covered.add(`${page.title} :: Transcript`);
      for (const h of r.sections ?? []) {
        const s = findSection(page, h);
        if (!s) covered.add(`MISSING SECTION ${page.title} :: ${h}`);
        else sectionWithChildren(page, s).forEach((c) => covered.add(`${page.title} :: ${c.heading}`));
      }
    }
  const missing = [...covered].filter((c) => c.startsWith("MISSING"));
  for (const p of kb.pages) {
    if (p.area === "incidents" && p.title !== P.current) continue;
    const hasIntro = p.intro.some((l) => l.trim());
    if (hasIntro && !covered.has(`${p.title} :: (intro)`)) missing.push(`${p.title} :: (intro)`);
    for (const s of p.sections) if (!covered.has(`${p.title} :: ${s.heading}`)) missing.push(`${p.title} :: ${s.heading}`);
  }
  return missing;
}
