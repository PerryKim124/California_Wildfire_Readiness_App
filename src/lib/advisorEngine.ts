// =============================================================================
// Readiness Advisor conversation engine
// -----------------------------------------------------------------------------
// A rule-based chatbot (no external AI service) that answers from:
//   1. the ReadyCA FAQ and personalized plan questions (advisor.ts),
//   2. the curated CAL FIRE topics (calfireTopics.ts), and
//   3. every incident, yearly archive and page in the scraped fire.ca.gov
//      content (calfireKnowledge.ts).
//
// How a typed message is handled, in priority order:
//   1. Urgent situations ("my house is on fire") get immediate safety steps.
//   2. Small talk ("hi", "thanks", "menu", "tell me more") is answered conversationally.
//   3. A named fire ("Camp Fire", "Park Fire 2024") shows that incident.
//   4. Data questions: rankings ("largest fires"), active fires, a county's
//      fires, or a year's fires/statistics.
//   5. A follow-up about the fire we just discussed ("what was the damage?").
//   6. The best-matching FAQ / topic / menu group, scored by catchphrases.
//   7. A full-text search across all scraped content.
//   8. Otherwise it is a "miss": the user is asked to rephrase twice, and on the
//      third miss in a row gets a directed list of options to choose from.
//
// Buttons in the chat carry an `Action`, so clicking one jumps straight to an
// answer without going through text matching.
// =============================================================================

import { ADVISOR_QUESTIONS, QUESTION_BY_ID, type AdvisorContext, type AdvisorQuestion } from "./advisor";
import {
  CALFIRE_SOURCE,
  blocksFromLines,
  blocksWithFacts,
  formatNumber,
  norm,
  toNumber,
  tokens,
  type Block,
  type Incident,
  type KbPage,
  type KnowledgeBase,
  type SectionGroup,
} from "./calfireKnowledge";
import { GROUP_BY_ID, TOPICS, TOPIC_BY_ID, TOPIC_GROUPS, findLocalUnit, renderTopic, type Topic } from "./calfireTopics";
import { CA_COUNTIES, RESOURCE_CATALOG } from "./household";
import { NEEDS, NEED_BY_ID, formatPrice, needsForTopic, productsFor, shoppingList, sourceNote, type Need, type Product } from "./products";

// -----------------------------------------------------------------------------
// Public types
// -----------------------------------------------------------------------------

/** What a suggestion button does when clicked. */
export type Action =
  | { type: "faq"; id: string } // a ReadyCA FAQ / plan question
  | { type: "topic"; id: string; county?: string } // a CAL FIRE topic (county overrides the household's)
  | { type: "group"; id: string } // open a topic group's sub-menu
  | { type: "menu" } // the main menu
  | { type: "incident"; key: string; section?: string; part?: number } // a fire, or one of its sections
  | { type: "year"; year: number } // a yearly incident archive
  | { type: "county"; county: string; year?: number } // fires in a county
  | { type: "rank"; by: RankBy } // largest / most destructive / deadliest
  | { type: "active" } // incidents not yet fully contained
  | { type: "shop"; need: string } // products for one preparedness need (lib/products.ts)
  | { type: "shopping-list" }; // products for every missing household resource

export type RankBy = "acres" | "destroyed" | "fatalities";

export interface Suggestion {
  label: string;
  action: Action;
}

/** Everything the chat UI needs to draw one advisor message. */
export interface Reply {
  kind: "answer" | "chat" | "reprompt" | "menu" | "urgent";
  lead: string[]; // the advisor's own conversational sentences
  blocks: Block[]; // the answer content
  quoted: boolean; // true when `blocks` are verbatim fire.ca.gov content
  attribution?: string; // CALFIRE_SOURCE whenever content comes from fire.ca.gov
  sources: { title: string; url: string }[]; // pages the content came from
  note?: string; // provenance line for non-CAL FIRE answers (ReadyCA FAQ)
  personal: string[]; // household-specific call-outs
  after: string[]; // closing sentences in the advisor's own words
  products: ProductGroup[]; // Home Depot product suggestions (shown as product cards)
  productNote?: string; // where the products come from (store, currency, scrape date)
  suggestionsLabel?: string;
  suggestions: Suggestion[];
}

/** Products shown together under one heading in a reply. */
export interface ProductGroup {
  title: string; // e.g. "Metal gutter guards" or, in a shopping list, "N95 masks → for: N95 masks"
  caution?: string; // "Before you buy" advice for this need
  products: Product[];
  currency: string;
}

/** Per-conversation memory, owned by the chat component. */
export interface ConversationState {
  misses: number; // consecutive messages we could not answer
  asked: Set<string>; // actions already answered (used to prefer fresh follow-ups)
  lastIncident?: string; // the fire being discussed, for follow-up questions
  lastSuggestions: Suggestion[]; // offered again when the user says "more" / "yes"
}

export const newConversation = (): ConversationState => ({ misses: 0, asked: new Set(), lastSuggestions: [] });

/** A stable string for an action, used to remember what has been asked. */
export const actionKey = (a: Action) => JSON.stringify(a);

// -----------------------------------------------------------------------------
// Input normalization
// -----------------------------------------------------------------------------

/**
 * Common spellings, abbreviations and typos mapped to the words used in the
 * catchphrases, so "defensable space", "evac" and "calfire" all work.
 * Applied after `norm()` (lower case, punctuation removed).
 */
const SYNONYMS: [RegExp, string][] = [
  [/\bcalfire\b|\bcal fire\b|\bcalifornia fire\b/g, "cal fire"],
  [/\bdefensable\b|\bdefendable\b|\bdefensibile\b/g, "defensible"],
  [/\bdefensive space\b/g, "defensible space"],
  [/\bevac\b/g, "evacuate"],
  [/\bevacuaton\b|\bevacutation\b|\bevacation\b/g, "evacuation"],
  [/\bgobag\b|\bbug out bag\b|\bgrab and go bag\b|\bgo kit\b/g, "go bag"],
  [/\bwild fires?\b/g, "wildfire"],
  [/\bfire place\b/g, "fireplace"],
  [/\bcamp fires? (safety|permit|pit|rules)\b/g, "campfire $1"],
  [/\be mail\b/g, "email"],
  [/\bph(one)? ?#\b|\bphone no\b|\btelephone\b/g, "phone number"],
  [/\bwhats\b/g, "what is"],
  [/\bhows\b/g, "how is"],
  [/\bwheres\b/g, "where is"],
  [/\bu\b/g, "you"],
  [/\bur\b/g, "your"],
  [/\bpls\b|\bplz\b/g, "please"],
  [/\bthx\b|\bty\b|\bthanx\b/g, "thanks"],
  [/\bnear by\b/g, "nearby"],
  [/\bhrs\b/g, "hours"],
];

/** Normalize text for matching: lower case, no punctuation, synonyms applied. */
export function normalizeInput(text: string): string {
  let t = norm(text);
  for (const [re, to] of SYNONYMS) t = t.replace(re, to);
  return t.replace(/\s+/g, " ").trim();
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whole-phrase match (an optional plural "s"/"es" is allowed), so "kit" does not match "kitchen". */
const hasPhrase = (text: string, phrase: string) => new RegExp(`(^| )${escapeRe(phrase)}(s|es)?( |$)`).test(text);

// -----------------------------------------------------------------------------
// Intents (FAQ questions + CAL FIRE topics + menu groups) and scoring
// -----------------------------------------------------------------------------

interface Intent {
  action: Action;
  phrases: string[]; // normalized catchphrases
  titleTokens: Set<string>; // meaningful words of the question/title
}

/** Words that appear in almost every question about this app and so prove nothing. */
const GENERIC = new Set(["fire", "cal", "wildfire", "california", "calfire", "say", "about", "readyca", "ready"]);

const titleTokens = (title: string) => new Set(tokens(title).filter((t) => !GENERIC.has(t)));

const INTENTS: Intent[] = [
  ...ADVISOR_QUESTIONS.map((q) => ({
    action: { type: "faq", id: q.id } as Action,
    phrases: q.keywords.map(normalizeInput),
    titleTokens: titleTokens(q.question),
  })),
  ...TOPICS.filter((t) => t.phrases.length).map((t) => ({
    action: { type: "topic", id: t.id } as Action,
    phrases: t.phrases.map(normalizeInput),
    titleTokens: titleTokens(t.title),
  })),
  ...TOPIC_GROUPS.map((g) => ({
    action: { type: "group", id: g.id } as Action,
    phrases: g.phrases.map(normalizeInput),
    titleTokens: new Set<string>(),
  })),
];

interface Scored {
  intent: Intent;
  score: number;
  phrases: string[]; // the catchphrases that matched
}

/**
 * Score every intent against the message:
 *   + 3 for each matching catchphrase, + 2 for every extra word in it
 *     (longer, more specific phrases win), and
 *   + 1 for each meaningful word shared with the question's title.
 */
function scoreIntents(text: string): Scored | null {
  const words = new Set(tokens(text));
  let best: Scored | null = null;
  for (const intent of INTENTS) {
    const matched = intent.phrases.filter((p) => p && hasPhrase(text, p));
    let score = matched.reduce((s, p) => s + 3 + 2 * (p.split(" ").length - 1), 0);
    for (const t of intent.titleTokens) if (words.has(t)) score += 1;
    if (score > (best?.score ?? 0)) best = { intent, score, phrases: matched };
  }
  return best;
}

/** A score of 3 means at least one catchphrase (or three title words) matched. */
const MIN_SCORE = 3;

// -----------------------------------------------------------------------------
// Small talk, urgent messages and the main menu
// -----------------------------------------------------------------------------

const GREETING = /^(hi|hello|hey|hiya|howdy|yo|greetings|good (morning|afternoon|evening))( there)?( advisor| bot| friend)?$/;
const THANKS = /^((ok |okay |great |awesome )?(thanks|thank you)( so much| a lot| very much)?|cheers|appreciate it|perfect|awesome|great|cool|nice|got it|helpful)$/;
const BYE = /^(bye|goodbye|good bye|see you|see ya|later|thats all|that is all|im done|i am done|no thanks|nothing else|all set)$/;
const MENU = /^(help|menu|main menu|options|topics|start over|restart|back|browse|list topics|show topics|show me the menu|what are my options)$|what can (you|i) (do|ask|help)|what do you (know|cover)|how (do|can) (you|i) use (this|you)/;
const WHO = /\b(who|what) are you\b|\bare you (a )?(bot|human|real|person|robot|ai|chatgpt)\b/;
const MORE = /^(yes|yeah|yep|yup|sure|ok|okay|more|tell me more|go on|continue|keep going|what else|next|show more|and)$/;
const NO = /^(no|nope|nah|not really|never mind|nevermind)$/;

/** Someone describing an emergency in progress gets safety steps immediately. */
const URGENT =
  /\b(911|9 1 1)\b|\b(house|home|neighborhood|street|yard|car|building) is (on fire|burning)\b|\bfire is (near|close|next to|coming|approaching|heading)\b|\b(i am|im|we are|were) (trapped|stuck|surrounded)\b|\b(i|we) (see|smell) (smoke|flames|fire)\b|\b(evacuate|leave) (right )?now\b|\bthere is a fire (near|by|behind|next)\b/;

/** The main menu of topic groups, plus the ReadyCA FAQ tabs. */
export const MENU_SUGGESTIONS: Suggestion[] = [
  ...TOPIC_GROUPS.map((g) => ({ label: g.label, action: { type: "group", id: g.id } as Action })),
  { label: "My household plan", action: { type: "faq", id: "first" } },
  { label: "About ReadyCA", action: { type: "faq", id: "what-is" } },
];

/** Base reply with empty fields filled in. */
const reply = (r: Partial<Reply> & Pick<Reply, "kind">): Reply => ({
  lead: [],
  blocks: [],
  quoted: false,
  sources: [],
  personal: [],
  after: [],
  products: [],
  suggestions: [],
  ...r,
});

/** CAL FIRE-sourced reply: always carries the fire.ca.gov attribution. */
const quotedReply = (r: Partial<Reply>): Reply => reply({ kind: "answer", quoted: true, attribution: CALFIRE_SOURCE, ...r });

// -----------------------------------------------------------------------------
// Suggestion helpers
// -----------------------------------------------------------------------------

/** Label for a FAQ or topic id (topic/FAQ ids can be mixed in `related` lists). */
function labelFor(id: string): Suggestion | null {
  if (TOPIC_BY_ID[id]) return { label: TOPIC_BY_ID[id].title, action: id === "cf-active" ? { type: "active" } : { type: "topic", id } };
  if (QUESTION_BY_ID[id]) return { label: QUESTION_BY_ID[id].question, action: { type: "faq", id } };
  return null;
}

/** Prefer follow-ups the user hasn't seen yet; fall back to seen ones so the list is never empty. */
function pick(candidates: (Suggestion | null)[], state: ConversationState, max = 4): Suggestion[] {
  const unique = new Map<string, Suggestion>();
  for (const c of candidates) if (c && !unique.has(actionKey(c.action))) unique.set(actionKey(c.action), c);
  const all = [...unique.values()];
  const fresh = all.filter((s) => !state.asked.has(actionKey(s.action)));
  return (fresh.length >= 2 ? fresh : [...fresh, ...all.filter((s) => state.asked.has(actionKey(s.action)))]).slice(0, max);
}

/** "Shop: Metal gutter guards" button for a preparedness need. */
const shopSuggestion = (need: Need): Suggestion => ({ label: `Shop: ${need.label}`, action: { type: "shop", need: need.id } });

/**
 * "Shop for this" buttons for a topic/FAQ answer: up to two needs linked to the
 * topic in products.ts, only when the catalogue actually has products for them.
 */
function shopSuggestionsFor(id: string, ctx: AdvisorContext): Suggestion[] {
  if (!ctx.catalog) return [];
  return needsForTopic(id)
    .filter((n) => productsFor(ctx.catalog!, n.id).length)
    .slice(0, 2)
    .map(shopSuggestion);
}

/** FAQ answers about supplies also offer a personalized shopping list. */
const SHOPPING_LIST_FAQS = new Set(["missing", "pack", "resources", "first"]);

// -----------------------------------------------------------------------------
// Topic and FAQ answers
// -----------------------------------------------------------------------------

/** Two friendly lead-ins, chosen by topic so the same topic always reads the same. */
const topicLead = (t: Topic) =>
  t.id.length % 2 ? `Here's what CAL FIRE says about ${t.about}:` : `Here's CAL FIRE's guidance on ${t.about}:`;

function topicReply(topic: Topic, kb: KnowledgeBase, ctx: AdvisorContext, state: ConversationState, county?: string): Reply {
  if (topic.id === "cf-active") return activeReply(kb, state);
  // A county named in the question overrides the household's county for personal notes.
  const home = ctx.profile.location.county;
  const rendered = renderTopic(topic, kb, { county: county ?? home, own: !county || norm(county) === norm(home) });
  // Fill out the follow-ups with neighbours from the same group if needed.
  const neighbours = TOPICS.filter((t) => t.group === topic.group && t.id !== topic.id).map((t) => t.id);
  return quotedReply({
    lead: [topicLead(topic)],
    blocks: rendered.blocks,
    sources: rendered.sources,
    personal: rendered.personal,
    suggestionsLabel: "Related questions",
    // Related topics first, then (when products exist) "Shop: ..." buttons for this topic.
    suggestions: [...pick([...topic.related, ...neighbours].map(labelFor), state), ...shopSuggestionsFor(topic.id, ctx)],
  });
}

/** Personalized ReadyCA FAQ answers (unchanged content from advisor.ts). */
function faqReply(q: AdvisorQuestion, ctx: AdvisorContext, state: ConversationState): Reply {
  const a = q.answer(ctx);
  const county = ctx.profile.location.county;
  const blocks: Block[] = [
    ...a.paragraphs.map((text) => ({ kind: "p", text }) as Block),
    ...(a.list ? [{ kind: "list", items: a.list } as Block] : []),
    ...(a.after ?? []).map((text) => ({ kind: "p", text }) as Block),
  ];
  return reply({
    kind: "answer",
    blocks,
    note: q.category === "Your plan" ? `Personalized from your household profile · CAL FIRE, Ready.gov${county ? `, ${county} County OES` : ""}` : "ReadyCA preparedness guide",
    suggestionsLabel: "Related questions",
    suggestions: [
      ...pick(q.related.map(labelFor), state),
      ...(SHOPPING_LIST_FAQS.has(q.id) && ctx.catalog ? [{ label: "Build my shopping list", action: { type: "shopping-list" } as Action }] : []),
      ...shopSuggestionsFor(q.id, ctx),
    ],
  });
}

// -----------------------------------------------------------------------------
// Product answers (Home Depot scrape, see lib/products.ts)
// -----------------------------------------------------------------------------

/** Shown when the product catalogue couldn't be loaded. */
const noCatalogReply = () =>
  reply({ kind: "answer", lead: ["Sorry, product suggestions couldn't be loaded right now. Please try again in a moment."], suggestions: MENU_SUGGESTIONS.slice(0, 4) });

/** Products for one need, with why it matters, what to check before buying, and related CAL FIRE topics. */
function shopReply(need: Need, ctx: AdvisorContext, state: ConversationState): Reply {
  const catalog = ctx.catalog;
  if (!catalog) return noCatalogReply();
  const products = productsFor(catalog, need.id);
  const info = catalog.needs[need.id];
  // Other needs that share a topic with this one ("gutter guards" -> "extension ladders", "leaf blowers").
  const siblings = NEEDS.filter((n) => n.id !== need.id && n.topics?.some((t) => need.topics?.includes(t)) && productsFor(catalog, n.id).length);
  const suggestions = [
    ...pick((need.topics ?? []).map(labelFor), state, 2),
    ...siblings.slice(0, 2).map(shopSuggestion),
    { label: "Build my shopping list", action: { type: "shopping-list" } as Action },
  ];
  if (!products.length) {
    return reply({
      kind: "answer",
      lead: [`I couldn't find ${need.label} in The Home Depot store data I have, so I can't suggest a specific product.`, need.why],
      after: ["Check your local hardware store or an emergency-preparedness retailer."],
      suggestionsLabel: "Related",
      suggestions,
    });
  }
  return reply({
    kind: "answer",
    lead: [
      `Home Depot suggestions for ${need.label}${
        info.inStock
          ? `: ${info.inStock} of ${info.matched} matching ${info.matched === 1 ? "product was" : "products were"} in stock at the store`
          : " (none were in stock at the store when the data was captured)"
      }.`,
      need.why,
    ],
    products: [{ title: need.label, caution: need.caution, products, currency: catalog.source.currency }],
    productNote: sourceNote(catalog),
    suggestionsLabel: "Related",
    suggestions,
  });
}

/**
 * A personalized shopping list: one suggested product for every household
 * resource that isn't marked ready (Household -> Resources), with a total.
 */
function shoppingListReply(ctx: AdvisorContext, state: ConversationState): Reply {
  const catalog = ctx.catalog;
  if (!catalog) return noCatalogReply();
  const resourceNames = RESOURCE_CATALOG.flatMap((c) => c.items.map((i) => i.name));
  const { items, total } = shoppingList(catalog, ctx.profile, resourceNames);
  const homeSuggestions = ["hardscape", "gutter-guard", "vent-mesh", "weatherstrip"].map((id) => shopSuggestion(NEED_BY_ID[id]));
  if (!items.length) {
    return reply({
      kind: "answer",
      lead: ["Every supply in your household inventory is marked ready, so there's nothing on your shopping list.", "If you're working on your home's defenses next, I can suggest products for CAL FIRE's home hardening steps:"],
      suggestions: pick(homeSuggestions, state, 4),
    });
  }
  const found = items.filter((i) => i.product);
  const missing = items.filter((i) => !i.product);
  return reply({
    kind: "answer",
    lead: [
      `${ctx.signedIn ? "Your" : "This sample"} household has ${found.length + missing.length} supplies missing or needing attention. Here's one suggested product for each, from The Home Depot:`,
    ],
    products: found.map((i) => ({ title: `${i.need.label} (for: ${i.resource})`, caution: i.need.caution, products: [i.product!], currency: catalog.source.currency })),
    after: [
      `Estimated total: ${formatPrice(catalog, Math.round(total * 100) / 100)} before tax for one of each.`,
      ...(missing.length ? [`Not found in this store's data: ${missing.map((i) => i.need.label.toLowerCase()).join(", ")}.`] : []),
      "Mark items ready under My Household → Resources once you have them, and your Readiness Score will update.",
    ],
    productNote: sourceNote(catalog),
    suggestionsLabel: "More options",
    suggestions: pick([...found.slice(0, 3).map((i) => shopSuggestion(i.need)), labelFor("missing"), ...homeSuggestions.slice(0, 2)], state, 5),
  });
}

/**
 * Words that clearly mean the user wants to buy something. Deliberately narrow:
 * "evacuation order", "civil cost recovery", "what does CAL FIRE recommend" and
 * "WUI products handbook" are CAL FIRE questions, not shopping.
 */
const SHOPPING =
  /\b(buy|buying|purchase|purchasing|shop|shopping|how much (is|are|does|do|for)|price of|prices? (for|of)|what does .{1,40} cost|where (can|do|should) i (get|find|buy|purchase)|home depot|hardware store|which .{0,30} should i (get|buy)|recommend (a|an|some|me)|good (brand|model))\b/;
/** Asking for a list rather than one item. */
const LIST_REQUEST = /\b(shopping list|what (do|should) i (need to )?(buy|get|purchase)|what to buy|things to buy|list of (things|supplies|items)|buy for my (kit|household|family))\b/;

/** The need whose catchphrase best matches the text (longest phrase wins), if any. */
function findNeed(text: string): { need: Need; phrase: string } | null {
  let best: { need: Need; phrase: string } | null = null;
  for (const need of NEEDS)
    for (const phrase of need.phrases) {
      const p = normalizeInput(phrase);
      if (hasPhrase(text, p) && (!best || p.length > best.phrase.length)) best = { need, phrase: p };
    }
  return best;
}

function groupReply(groupId: string, state: ConversationState): Reply {
  const g = GROUP_BY_ID[groupId];
  const extras: Suggestion[] =
    groupId === "incidents"
      ? [
          { label: "Largest fires on record", action: { type: "rank", by: "acres" } },
          { label: "Most destructive fires", action: { type: "rank", by: "destroyed" } },
          { label: "Deadliest fires", action: { type: "rank", by: "fatalities" } },
        ]
      : [];
  return reply({
    kind: "menu",
    lead: [`${g.label}: ${g.blurb}`, "Pick a question below, or type your own."],
    suggestions: [...TOPICS.filter((t) => t.group === groupId).map((t) => labelFor(t.id)!), ...extras],
  });
}

// -----------------------------------------------------------------------------
// Incident answers
// -----------------------------------------------------------------------------

/** Facts shown on an incident's summary card, in this order (when present). */
const CARD_FACTS = [
  "Incident Status",
  "Containment",
  "Acres Burned",
  "Size",
  "Counties",
  "Location",
  "Date Started",
  "Start Date/Time",
  "Date Contained",
  "Last Updated",
  "Cause",
  "Agency Having Jurisdiction",
  "Administration Unit",
  "Structures Destroyed",
  "Structures Damaged",
  "Structures Threatened",
  "Confirmed Civilian Fatalities",
  "Confirmed Firefighter Fatalities",
  "Fatalities",
  "Confirmed Civilian Injuries",
  "Confirmed Firefighter Injuries",
  "Firefighter Injuries",
];

/** Resource counts are shown in the "Resources assigned" drill-down, not on the card. */
const RESOURCE_FACTS = new Set(["Personnel", "Total Personnel", "Engines", "Crews", "Hand Crews", "Helicopters", "Dozers", "Water Tenders", "Air Tankers", "Other Assigned", "Name", "Type"]);

/** Friendly button labels for incident drill-down sections. */
function sectionLabel(heading: string): string {
  if (/Resources/i.test(heading)) return "Resources assigned";
  if (/Damage/i.test(heading)) return "Damage assessment";
  if (/Agency|Cooperating/i.test(heading)) return "Agencies involved";
  if (/Incident Updates/i.test(heading)) return "Latest incident updates";
  if (/Evacuat/i.test(heading)) return "Evacuation information";
  if (/Road/i.test(heading)) return "Road closures";
  if (/Contact/i.test(heading)) return "Contact information";
  if (/Additional|Photos|News Releases/i.test(heading)) return "Additional information";
  return heading;
}

/** "Camp Fire (2018)" plus a second disambiguating detail where useful. */
const incidentLabel = (inc: Incident, withCounty = false) =>
  `${inc.name} (${inc.year}${withCounty && inc.counties.length ? ` · ${inc.counties.join(", ")}` : ""})`;

const incidentSource = (inc: Incident, kb: KnowledgeBase) => ({
  title: inc.origin === "page" ? `${inc.name} (${inc.year})` : `${inc.year} Incident Archive`,
  url: inc.origin === "page" ? inc.url : kb.years.get(inc.year)?.url ?? inc.url,
});

/** Topics whose quoted pages mention this fire by name (e.g. the Camp Fire memorial page). */
const mentionCache = new WeakMap<KnowledgeBase, Map<string, string[]>>();
function topicsMentioning(inc: Incident, kb: KnowledgeBase): string[] {
  let cache = mentionCache.get(kb);
  if (!cache) mentionCache.set(kb, (cache = new Map()));
  if (!cache.has(inc.name)) {
    const found = TOPICS.filter((t) =>
      t.refs.some((r) => {
        const page = kb.pageByTitle.get(r.page);
        return page && page.area !== "incidents" && [...page.intro, ...page.sections.flatMap((s) => s.lines)].some((l) => l.includes(inc.name));
      }),
    ).map((t) => t.id);
    cache.set(inc.name, found);
  }
  return cache.get(inc.name)!;
}

/** Drill-down buttons for an incident (one per distinct section kind). */
function incidentSuggestions(inc: Incident, kb: KnowledgeBase, state: ConversationState): Suggestion[] {
  const seen = new Set<string>();
  const out: Suggestion[] = [];
  for (const g of inc.groups) {
    const label = sectionLabel(g.head.heading);
    if (seen.has(label)) continue;
    seen.add(label);
    out.push({ label: `${label} · ${inc.name}`, action: { type: "incident", key: inc.key, section: g.head.heading } });
  }
  inc.snapshots.forEach((p, i) => out.push({ label: `Status snapshot${snapshotDate(p) ? ` (${snapshotDate(p)})` : ""} · ${inc.name}`, action: { type: "incident", key: inc.key, section: `snapshot:${i}` } }));
  if (inc.reportLists.length) out.push({ label: `Status update reports · ${inc.name}`, action: { type: "incident", key: inc.key, section: "reports" } });
  const extra: (Suggestion | null)[] = [
    ...topicsMentioning(inc, kb).map(labelFor),
    { label: `Other fires in ${inc.year}`, action: { type: "year", year: inc.year } },
    ...(inc.counties[0] ? [{ label: `Fires in ${inc.counties[0]} County`, action: { type: "county", county: inc.counties[0] } as Action }] : []),
  ];
  return pick([...out, ...extra], state, 6);
}

/** "Date: 08/22/2022, Time: 9:31 AM" -> "08/22/2022" */
const snapshotDate = (p: KbPage) => /Date:\s*([\d/]+)/.exec(p.intro.join(" "))?.[1] ?? "";

/** The summary card for one fire. */
function incidentReply(inc: Incident, kb: KnowledgeBase, state: ConversationState): Reply {
  state.lastIncident = inc.key;
  const rows: [string, string][] = [];
  for (const label of CARD_FACTS) if (inc.facts[label]) rows.push([label, inc.facts[label]]);
  for (const [label, value] of Object.entries(inc.facts)) if (!CARD_FACTS.includes(label) && !RESOURCE_FACTS.has(label)) rows.push([label, value]);
  const summary = blocksFromLines(inc.summary);
  const lead =
    inc.origin === "archive-list"
      ? `CAL FIRE's ${inc.year} incident archive lists the ${inc.name} among that year's largest fires:`
      : `Here's CAL FIRE's record for the ${inc.name} (${inc.year}):`;
  return quotedReply({
    lead: [lead],
    blocks: [{ kind: "facts", rows }, ...(summary.length ? [{ kind: "heading", text: "Situation summary" } as Block, ...summary] : [])],
    sources: [incidentSource(inc, kb)],
    suggestionsLabel: "Learn more",
    suggestions: incidentSuggestions(inc, kb, state),
  });
}

/** Blocks for one drill-down section group of an incident. */
function groupBlocks(g: SectionGroup): Block[] {
  const out: Block[] = [];
  for (const s of [g.head, ...g.children]) {
    if (s !== g.head) out.push({ kind: "heading", text: s.heading });
    // Agency lists are one agency per line; show them as a list instead of many paragraphs.
    if (/Agency Information|Cooperating Agencies/i.test(s.heading)) {
      const items = s.lines.map((l) => l.trim()).filter(Boolean);
      if (items.length) out.push({ kind: "list", items });
    } else out.push(...blocksWithFacts(s.lines));
  }
  return out;
}

/** One section of an incident: resources, damage, agencies, updates, snapshots, etc. */
function incidentSectionReply(inc: Incident, section: string, part: number, kb: KnowledgeBase, state: ConversationState): Reply {
  state.lastIncident = inc.key;
  const base = { sources: [incidentSource(inc, kb)], suggestionsLabel: "More about this fire" };
  const more = () => incidentSuggestions(inc, kb, state).filter((s) => !(s.action.type === "incident" && s.action.section === section));

  // A dated "Incident Update(s): X" status snapshot page.
  if (section.startsWith("snapshot:")) {
    const page = inc.snapshots[Number(section.slice(9))];
    if (page) {
      const blocks: Block[] = [...blocksWithFacts(page.intro)];
      for (const g of groupSectionsOf(page)) blocks.push({ kind: "heading", text: g.head.heading }, ...groupBlocks(g));
      return quotedReply({ ...base, lead: [`Here's the status snapshot CAL FIRE published for the ${inc.name}${snapshotDate(page) ? ` on ${snapshotDate(page)}` : ""}:`], blocks, sources: [{ title: page.title, url: page.url }], suggestions: more() });
    }
  }

  // "X Status Update Reports": only the list of report timestamps was published.
  if (section === "reports") {
    const items = inc.reportLists.flatMap((p) => p.intro.filter((l) => l.startsWith("- ")).map((l) => l.slice(2)));
    return quotedReply({
      ...base,
      lead: [`CAL FIRE posted ${items.length} status update reports for the ${inc.name}. The most recent ones are:`],
      blocks: [{ kind: "list", items: items.slice(0, 8) }],
      after: items.length > 8 ? [`...plus ${items.length - 8} earlier reports, listed on the incident's updates page.`] : [],
      sources: inc.reportLists.map((p) => ({ title: p.title, url: p.url })),
      suggestions: more(),
    });
  }

  const g = inc.groups.find((x) => x.head.heading === section);
  if (!g) return incidentReply(inc, kb, state);

  // "Incident Updates" can hold weeks of posts: show one day at a time, newest first.
  if (/^Incident Updates$/i.test(g.head.heading)) {
    const days = g.children.filter((c) => c.level === Math.min(...g.children.map((x) => x.level)));
    const day = days[part] ?? days[0];
    if (day) {
      const start = g.children.indexOf(day);
      const end = g.children.findIndex((c, i) => i > start && c.level <= day.level);
      const posts = g.children.slice(start + 1, end === -1 ? undefined : end);
      const blocks: Block[] = posts.flatMap((p) => [{ kind: "heading", text: p.heading } as Block, ...blocksFromLines(p.lines)]);
      const older = days[part + 1];
      return quotedReply({
        ...base,
        lead: [`CAL FIRE posted updates on ${days.length} ${days.length === 1 ? "day" : "days"} for the ${inc.name}. Here are the updates from ${day.heading}:`],
        blocks: blocks.length ? blocks : blocksFromLines(day.lines),
        suggestions: [
          ...(older ? [{ label: `Earlier updates (${older.heading})`, action: { type: "incident", key: inc.key, section, part: part + 1 } as Action }] : []),
          ...more(),
        ].slice(0, 5),
      });
    }
  }

  return quotedReply({
    ...base,
    lead: [`${sectionLabel(g.head.heading)} for the ${inc.name} (${inc.year}):`],
    blocks: groupBlocks(g),
    suggestions: more(),
  });
}

/** Group a page's sections into top-level groups (used for snapshot pages). */
function groupSectionsOf(page: KbPage): SectionGroup[] {
  const top = Math.min(...page.sections.map((s) => s.level));
  const out: SectionGroup[] = [];
  for (const s of page.sections) {
    if (s.level <= top || !out.length) out.push({ head: s, children: [] });
    else out[out.length - 1].children.push(s);
  }
  return out;
}

/** Several fires share a name (e.g. "River Fire"): ask which one. `alias` is the name as typed. */
function disambiguationReply(matches: Incident[], alias: string): Reply {
  const name = alias.replace(/\b[a-z]/g, (c) => c.toUpperCase());
  return reply({
    kind: "answer",
    lead: [`CAL FIRE has records for ${matches.length} fires named "${name}". Which one do you mean?`],
    suggestions: [...matches]
      .sort((a, b) => b.year - a.year)
      .map((i) => ({ label: incidentLabel(i, true), action: { type: "incident", key: i.key } as Action })),
  });
}

/** One-line description of a fire for lists. */
const incidentLine = (i: Incident, value?: string) =>
  [`${i.name} (${i.year})`, value, i.counties.length ? `${i.counties.join(", ")} ${i.counties.length > 1 ? "counties" : "County"}` : ""].filter(Boolean).join(" · ");

/** A year's totals, narrative and largest fires. */
function yearReply(year: number, kb: KnowledgeBase, state: ConversationState): Reply {
  const arch = kb.years.get(year);
  const years = [...kb.years.keys()].sort();
  if (!arch) {
    return reply({
      kind: "answer",
      lead: [`The CAL FIRE incident archives I have cover ${years[0]} to ${years[years.length - 1]}, so I don't have ${year}. Pick a year:`],
      suggestions: years.slice(-6).reverse().map((y) => ({ label: `${y} fires`, action: { type: "year", year: y } as Action })),
    });
  }
  const top = arch.topFireKeys.map((k) => kb.incidentByKey.get(k)).filter((i): i is Incident => !!i);
  const blocks: Block[] = [
    { kind: "facts", rows: arch.stats },
    ...arch.notes,
    ...(top.length
      ? [
          { kind: "heading", text: `Largest fires listed for ${year}` } as Block,
          { kind: "list", items: top.map((i) => incidentLine(i, i.acres !== null ? `${formatNumber(i.acres)} acres` : undefined)) } as Block,
        ]
      : []),
  ];
  return quotedReply({
    lead: [`Here's CAL FIRE's ${year} incident archive:`],
    blocks,
    after: arch.listedTotal ? [`CAL FIRE's archive lists ${formatNumber(arch.listedTotal)} incidents for ${year}. Ask me about any fire above by name for details.`] : [],
    sources: [{ title: `${year} Incident Archive`, url: arch.url }],
    suggestionsLabel: "Explore",
    suggestions: pick(
      [
        ...top.slice(0, 3).map((i) => ({ label: incidentLabel(i), action: { type: "incident", key: i.key } as Action })),
        ...(kb.years.has(year - 1) ? [{ label: `${year - 1} fires`, action: { type: "year", year: year - 1 } as Action }] : []),
        ...(kb.years.has(year + 1) ? [{ label: `${year + 1} fires`, action: { type: "year", year: year + 1 } as Action }] : []),
        { label: "Largest fires on record", action: { type: "rank", by: "acres" } },
      ],
      state,
      6,
    ),
  });
}

const RANK_INFO: Record<RankBy, { title: string; value: (i: Incident) => number | null; unit: string }> = {
  acres: { title: "largest fires by acres burned", value: (i) => i.acres, unit: "acres" },
  destroyed: { title: "most destructive fires by structures destroyed", value: (i) => i.destroyed, unit: "structures destroyed" },
  fatalities: { title: "deadliest fires by confirmed fatalities", value: (i) => i.fatalities, unit: "fatalities" },
};

/** Top 10 fires by acres, structures destroyed or fatalities. */
function rankReply(by: RankBy, kb: KnowledgeBase, state: ConversationState): Reply {
  const info = RANK_INFO[by];
  const ranked = kb.incidents
    .filter((i) => (info.value(i) ?? 0) > 0)
    .sort((a, b) => info.value(b)! - info.value(a)!)
    .slice(0, 10);
  const years = [...kb.years.keys()].sort();
  return quotedReply({
    lead: [`From the incident records on fire.ca.gov (${years[0]}–${years[years.length - 1]}), these are the ${info.title}:`],
    blocks: [{ kind: "list", ordered: true, items: ranked.map((i) => incidentLine(i, `${formatNumber(info.value(i)!)} ${info.unit}`)) }],
    after: ["CAL FIRE's Statistics page also publishes official all-time Top 20 lists."],
    sources: [{ title: "Incident archives", url: "https://www.fire.ca.gov/incidents" }],
    suggestionsLabel: "Explore",
    suggestions: pick(
      [
        ...ranked.slice(0, 3).map((i) => ({ label: incidentLabel(i), action: { type: "incident", key: i.key } as Action })),
        ...(Object.keys(RANK_INFO) as RankBy[]).filter((b) => b !== by).map((b) => ({ label: `The ${RANK_INFO[b].title.split(" by ")[0]}`, action: { type: "rank", by: b } as Action })),
        labelFor("cf-statistics-reports"),
      ],
      state,
      6,
    ),
  });
}

/** Incidents whose containment is below 100% in the scraped data. */
function activeReply(kb: KnowledgeBase, state: ConversationState): Reply {
  const active = kb.incidents
    .filter((i) => {
      const c = toNumber(i.containment);
      return c !== null && c < 100;
    })
    .sort((a, b) => b.year - a.year || (b.acres ?? 0) - (a.acres ?? 0));
  const updated = /Updated as of ([^*]+)/.exec(kb.pageByTitle.get("Statistics")?.sections.find((s) => s.heading === "Current Year")?.lines.join(" ") ?? "")?.[1]?.trim();
  return quotedReply({
    lead: active.length
      ? [`These incidents were not yet fully contained when CAL FIRE's information was last collected${updated ? ` (statistics updated ${updated})` : ""}:`]
      : ["No incidents in CAL FIRE's latest information are listed as less than fully contained."],
    blocks: active.length ? [{ kind: "list", items: active.map((i) => incidentLine(i, `${i.containment} contained · ${i.acres !== null ? `${formatNumber(i.acres)} acres` : ""}`)) }] : [],
    after: ["This is a snapshot, not a live feed. For real-time information and evacuation orders, use AwareCA and follow local authorities."],
    sources: [{ title: "Current Emergency Incidents", url: "https://www.fire.ca.gov/Incidents" }],
    suggestionsLabel: "Related",
    suggestions: pick([...active.slice(0, 2).map((i) => ({ label: incidentLabel(i), action: { type: "incident", key: i.key } as Action })), labelFor("cf-alerts"), labelFor("cf-current-stats"), labelFor("cf-incident-disclaimer")], state),
  });
}

/** Fires recorded in a county (optionally one year), largest first. */
function countyReply(county: string, year: number | undefined, kb: KnowledgeBase, state: ConversationState): Reply {
  const c = norm(county);
  const fires = kb.incidents.filter((i) => i.counties.some((x) => norm(x) === c) && (!year || i.year === year)).sort((a, b) => (b.acres ?? 0) - (a.acres ?? 0));
  const where = `${county} County${year ? ` in ${year}` : ""}`;
  const unit = findLocalUnit(kb, county);
  return quotedReply({
    lead: fires.length
      ? [`CAL FIRE's incident records include ${fires.length} ${fires.length === 1 ? "fire" : "fires"} in ${where}${fires.length > 10 ? ". Here are the 10 largest" : ""}:`]
      : [`I couldn't find any fires in ${where} in CAL FIRE's incident records (they focus on the larger fires each year).`],
    blocks: fires.length ? [{ kind: "list", items: fires.slice(0, 10).map((i) => incidentLine(i, i.acres !== null ? `${formatNumber(i.acres)} acres` : undefined)) }] : [],
    personal: unit.unit ? [`${county} County is served by CAL FIRE's ${unit.region} unit: ${unit.unit}`] : unit.partner ? [`CAL FIRE lists this partner agency for ${county} County: ${unit.partner}`] : [],
    sources: [{ title: "Incident archives", url: "https://www.fire.ca.gov/incidents" }],
    suggestionsLabel: "Explore",
    suggestions: pick(
      [
        ...fires.slice(0, 3).map((i) => ({ label: incidentLabel(i), action: { type: "incident", key: i.key } as Action })),
        { label: `CAL FIRE unit for ${county} County`, action: { type: "topic", id: "cf-local-unit", county } },
        { label: `Fire season dates near ${county} County`, action: { type: "topic", id: "cf-season-declarations", county } },
      ],
      state,
    ),
  });
}

// -----------------------------------------------------------------------------
// Detecting data questions in free text
// -----------------------------------------------------------------------------

// All 58 California counties (CA_COUNTIES from household.ts) are recognised, so
// "fires in Marin County" gets a real answer even when CAL FIRE lists no fires there.

const FIRE_WORDS = /\b(fires?|wildfires?|incidents?|blazes?|burns?|burned|history)\b/;

/** Is the message about fires? The department's name ("CAL FIRE") doesn't count. */
const aboutFires = (text: string) => FIRE_WORDS.test(text.replace(/\bcal fire\b/g, ""));

/**
 * County names that are also everyday words or common place/fire names. These
 * only count when written as "X County" or "in/near X".
 */
const AMBIGUOUS_COUNTIES = new Set(["Lake", "Orange", "Sierra", "Nevada", "Kings", "Glenn", "Trinity", "Alpine", "Mono", "Butte", "Marin"]);

/** "fires in Butte County", "Butte county fires", "fires near Napa", "san diego fire season" -> the county. */
function findCounty(text: string): string | null {
  // Longest names first, so "San Luis Obispo" wins over a shorter overlapping name.
  for (const county of [...CA_COUNTIES].sort((a, b) => b.length - a.length)) {
    const c = norm(county);
    if (hasPhrase(text, `${c} county`) || new RegExp(`\\b(in|near|around|for) ${escapeRe(c)}\\b`).test(text)) return county;
    if (!AMBIGUOUS_COUNTIES.has(county) && hasPhrase(text, c)) return county;
  }
  return null;
}

/** Four-digit years mentioned in the message. */
const findYears = (text: string) => [...text.matchAll(/\b(19\d{2}|20\d{2})\b/g)].map((m) => Number(m[1]));

/** Words that turn "fires" into a ranking question, mapped to the ranking. */
function findRanking(text: string): RankBy | null {
  if (!aboutFires(text)) return null;
  if (/\b(deadliest|deadly|most deaths|most fatalities|killed the most|most lives)\b/.test(text)) return "fatalities";
  if (/\b(most destructive|destructive|most damaging|most structures|most homes|destroyed the most)\b/.test(text)) return "destroyed";
  if (/\b(largest|biggest|worst|largest ever|most acres|record)\b/.test(text)) return "acres";
  return null;
}

const ACTIVE =
  /\b(active|ongoing|currently burning|burning now|burning right now|still burning|uncontained|happening now|current)\b.*\b(fires?|wildfires?|incidents?)\b|\b(fires?|wildfires?|incidents?)\b.*\b(right now|burning|today|currently|ongoing|active now)\b|\bany fires\b/;

/**
 * Fire names mentioned in the message. Every alias of every incident is tried
 * as a whole phrase ("ranch fire", "mendocino complex", "border 32").
 */
function findIncidents(text: string, kb: KnowledgeBase): { alias: string; matches: Incident[] }[] {
  const found = new Map<string, Incident[]>();
  for (const inc of kb.incidents) {
    for (const alias of inc.aliases) {
      if (!hasPhrase(text, alias)) continue;
      // "camp fire safety" is about campfires, not the 2018 Camp Fire.
      if (alias === "camp fire" && /\b(safety|permit|pit|rules|extinguish|put out|camping|cook|smores)\b/.test(text)) continue;
      // "general fire safety" etc.: the 2013 General Fire must be named with "the" or a year.
      if (alias === "general fire" && !/\bthe general fire\b|\b2013\b/.test(text)) continue;
      // "Riverside county fires" is about a county, not the 2018 "County Fire".
      if (alias === "county fire" && CA_COUNTIES.some((c) => hasPhrase(text, `${norm(c)} county fire`))) continue;
      found.set(alias, [...(found.get(alias) ?? []), inc]);
    }
  }
  // Prefer the longest alias ("ranch fire mendocino complex" over "ranch fire"), then position in the text.
  return [...found.entries()]
    .sort((a, b) => b[0].length - a[0].length || text.indexOf(a[0]) - text.indexOf(b[0]))
    .map(([alias, matches]) => ({ alias, matches: [...new Map(matches.map((m) => [m.key, m])).values()] }));
}

/** Follow-up questions about the fire just discussed, mapped to a section heading pattern. */
const FOLLOW_UPS: [RegExp, RegExp | "card"][] = [
  [/\b(damage|destroyed|damaged|structures|homes|houses|buildings|injur|fatalit|deaths|died|killed)/, /Damage/i],
  [/\b(resources|engines|personnel|crews|helicopters|dozers|tenders|firefighters assigned|how many firefighters)/, /Resources/i],
  [/\b(agenc|who fought|who responded|jurisdiction|in charge)/, /Agency|Cooperating/i],
  [/\b(evacuat|shelter|zone map)/, /Evacuat/i],
  [/\b(road|closure|closed|highway)/, /Road/i],
  [/\b(update|latest|news|progress)/, /Incident Updates/i],
  [/\b(contact|phone|info line|information line)/, /Contact/i],
  [/\b(additional|more info|more details|photos|news release|state of emergency)/, /Additional|Photos|News/i],
  [/\b(cause|caused|start|started|when|where|location|acres|how big|size|contain)/, "card"],
];
const REFERS_BACK = /\b(it|its|this fire|that fire|the fire|this one|that one|there)\b/;

// -----------------------------------------------------------------------------
// Search fallback
// -----------------------------------------------------------------------------

/** Map a search hit back to the best way of presenting it. */
function searchReply(text: string, kb: KnowledgeBase, ctx: AdvisorContext, state: ConversationState): Reply | null {
  const hit = kb.search(text);
  if (!hit) return null;

  // A whole incident page.
  if (hit.incidentKey) return incidentReply(kb.incidentByKey.get(hit.incidentKey)!, kb, state);

  // A yearly archive: either one of its embedded fire detail blocks, or the year itself.
  const archiveYear = /^(\d{4}) Incident Archive$/.exec(hit.page.title)?.[1];
  if (archiveYear) {
    const inc = hit.section && kb.incidents.find((i) => i.year === Number(archiveYear) && i.name === hit.section!.heading);
    return inc ? incidentReply(inc, kb, state) : yearReply(Number(archiveYear), kb, state);
  }

  // A status snapshot page for a fire.
  const fire = kb.incidents.find((i) => i.snapshots.includes(hit.page) || i.reportLists.includes(hit.page));
  if (fire) return incidentSectionReply(fire, fire.snapshots.includes(hit.page) ? `snapshot:${fire.snapshots.indexOf(hit.page)}` : "reports", 0, kb, state);

  // A general page: answer with the curated topic that quotes that section (preferring unfiltered references).
  const covers = (t: Topic, strict: boolean) =>
    t.refs.some(
      (r) =>
        r.page === hit.page.title &&
        (!strict || !r.filter) &&
        (hit.section ? (r.sections ?? []).some((h) => hit.section!.heading.toLowerCase().startsWith(h.toLowerCase())) : r.intro),
    );
  const topic = TOPICS.find((t) => covers(t, true)) ?? TOPICS.find((t) => covers(t, false));
  if (topic) return topicReply(topic, kb, ctx, state);

  // Anything else: quote the matching section directly.
  return quotedReply({
    lead: ["Here's the closest match I found on fire.ca.gov:"],
    blocks: hit.section ? [{ kind: "heading", text: hit.section.heading }, ...blocksFromLines(hit.section.lines)] : blocksFromLines(hit.page.intro),
    sources: [{ title: hit.page.title, url: hit.page.url }],
    suggestions: MENU_SUGGESTIONS.slice(0, 4),
  });
}

// -----------------------------------------------------------------------------
// Misses: reprompt twice, then offer a directed option list
// -----------------------------------------------------------------------------

/**
 * Called when nothing matched. The first two consecutive misses ask the user to
 * rephrase (with examples, but no buttons, so they keep typing in their own
 * words); the third shows the directed option list and resets the counter.
 */
function missReply(state: ConversationState): Reply {
  state.misses += 1;
  if (state.misses === 1) {
    return reply({
      kind: "reprompt",
      lead: [
        "Sorry, I didn't quite catch that. Could you rephrase it?",
        "For example: \"How do I create defensible space?\", \"What should I pack?\", \"How do I get a burn permit?\" or \"Tell me about the Park Fire.\"",
      ],
    });
  }
  if (state.misses === 2) {
    return reply({
      kind: "reprompt",
      lead: [
        "I still couldn't find that in CAL FIRE's information or your household plan.",
        "Try a short keyword such as evacuation, alerts, home hardening, Zone 0, campfire, fire season, or a fire's name and year (like \"Camp Fire 2018\").",
      ],
    });
  }
  state.misses = 0;
  return reply({
    kind: "menu",
    lead: ["Let's try it another way. Choose one of these topics and I'll guide you from there:"],
    suggestions: MENU_SUGGESTIONS,
  });
}

// -----------------------------------------------------------------------------
// Entry points
// -----------------------------------------------------------------------------

/** Run a button's action. Always succeeds, so it resets the miss counter. */
export function respondToAction(action: Action, kb: KnowledgeBase, ctx: AdvisorContext, state: ConversationState): Reply {
  state.misses = 0;
  state.asked.add(actionKey(action));
  let r: Reply;
  switch (action.type) {
    case "faq":
      r = faqReply(QUESTION_BY_ID[action.id], ctx, state);
      break;
    case "topic":
      r = topicReply(TOPIC_BY_ID[action.id], kb, ctx, state, action.county);
      break;
    case "group":
      r = groupReply(action.id, state);
      break;
    case "menu":
      r = reply({ kind: "menu", lead: ["Here's what I can help with. Pick a topic:"], suggestions: MENU_SUGGESTIONS });
      break;
    case "incident": {
      const inc = kb.incidentByKey.get(action.key)!;
      r = action.section ? incidentSectionReply(inc, action.section, action.part ?? 0, kb, state) : incidentReply(inc, kb, state);
      break;
    }
    case "year":
      r = yearReply(action.year, kb, state);
      break;
    case "county":
      r = countyReply(action.county, action.year, kb, state);
      break;
    case "rank":
      r = rankReply(action.by, kb, state);
      break;
    case "active":
      r = activeReply(kb, state);
      break;
    case "shop":
      r = shopReply(NEED_BY_ID[action.need], ctx, state);
      break;
    case "shopping-list":
      r = shoppingListReply(ctx, state);
      break;
  }
  state.lastSuggestions = r.suggestions;
  return r;
}

/** Answer free text typed by the user. */
export function respondToText(raw: string, kb: KnowledgeBase, ctx: AdvisorContext, state: ConversationState): Reply {
  const r = interpret(raw, kb, ctx, state);
  // Any real answer ends a run of misses. (missReply itself resets the counter
  // when it shows the directed option list, so this is safe for that case too.)
  if (r.kind !== "reprompt") state.misses = 0;
  if (r.suggestions.length) state.lastSuggestions = r.suggestions;
  return r;
}

/** The decision procedure described at the top of this file. */
function interpret(raw: string, kb: KnowledgeBase, ctx: AdvisorContext, state: ConversationState): Reply {
  const text = normalizeInput(raw);
  const run = (a: Action) => respondToAction(a, kb, ctx, state);
  if (!text) return missReply(state);

  // 1. Emergencies in progress.
  if (URGENT.test(text)) {
    const go = renderTopic(TOPIC_BY_ID["cf-go"], kb, { county: ctx.profile.location.county, own: true });
    const steps = go.blocks.filter((b) => b.kind === "list").slice(-1);
    return reply({
      kind: "urgent",
      lead: ["If you are in immediate danger, call 9-1-1 now, and follow instructions from local authorities and first responders.", "When immediate evacuation is necessary, CAL FIRE advises:"],
      blocks: steps,
      quoted: true,
      attribution: CALFIRE_SOURCE,
      sources: go.sources,
      suggestionsLabel: "When you are safe",
      suggestions: pick([labelFor("cf-alerts"), labelFor("cf-go"), { label: "Are there any active fires right now?", action: { type: "active" } }], state),
    });
  }

  const best = scoreIntents(text);
  const strongIntent = (best?.score ?? 0) >= 5;
  const fires = findIncidents(text, kb);

  // 2. Small talk (only when the message isn't really a question about a topic or fire).
  if (!strongIntent && !fires.length) {
    const name = ctx.firstName ? `, ${ctx.firstName}` : "";
    if (GREETING.test(text))
      return reply({ kind: "chat", lead: [`Hi${name}! I can answer questions about wildfire preparedness from CAL FIRE (fire.ca.gov), look up past fires, and help with your household plan. What would you like to know?`], suggestions: MENU_SUGGESTIONS });
    if (THANKS.test(text)) return reply({ kind: "chat", lead: ["You're welcome! Is there anything else you'd like to know? Type \"menu\" any time to browse topics."], suggestions: state.lastSuggestions.slice(0, 3) });
    if (BYE.test(text)) return reply({ kind: "chat", lead: ["Take care, and stay safe! Remember to keep your plan up to date and sign up for local emergency alerts."] });
    if (MENU.test(text)) return run({ type: "menu" });
    if (WHO.test(text))
      return reply({
        kind: "chat",
        lead: ["I'm the ReadyCA Advisor, a guided assistant. I don't use an external AI: my wildfire answers quote CAL FIRE's own information from fire.ca.gov, and my plan answers come from your household profile."],
        suggestions: MENU_SUGGESTIONS,
      });
    if (MORE.test(text))
      return state.lastSuggestions.length
        ? reply({ kind: "chat", lead: ["Sure, here's where we could go next:"], suggestions: state.lastSuggestions })
        : run({ type: "menu" });
    if (NO.test(text)) return reply({ kind: "chat", lead: ["No problem. Ask me anything else, or type \"menu\" to browse topics."] });
  }

  // 3. A fire named in the message, unless a longer catchphrase contains that name
  //    (e.g. "remembering the camp fire" is the memorial topic).
  if (fires.length && !best?.phrases.some((p) => p.includes(fires[0].alias) && p !== fires[0].alias)) {
    const years = findYears(text);
    const { matches } = fires[0];
    const inYear = years.length ? matches.filter((m) => years.includes(m.year)) : matches;
    const chosen = inYear.length ? inYear : matches;
    if (chosen.length > 1) return disambiguationReply(chosen, fires[0].alias);
    state.asked.add(actionKey({ type: "incident", key: chosen[0].key }));
    const r = incidentFollowUp(text, chosen[0], kb, state) ?? incidentReply(chosen[0], kb, state);
    // Mention other fires named in the same message as follow-ups.
    const others = fires.slice(1).flatMap((f) => f.matches.slice(0, 1)).map((i) => ({ label: incidentLabel(i), action: { type: "incident", key: i.key } as Action }));
    return { ...r, suggestions: [...others, ...r.suggestions].slice(0, 6) };
  }

  // 3b. Shopping: "what should I buy?", "where can I buy a fire extinguisher?",
  //     "how much are gutter guards?", "home depot products for zone 0".
  //     A named product wins, then a topic ("...for zone 0"), then the household shopping list.
  if (SHOPPING.test(text) || LIST_REQUEST.test(text)) {
    const wanted = findNeed(text);
    if (wanted) return run({ type: "shop", need: wanted.need.id });
    // "what should I buy for my gutters?": products for the topic that matched.
    const topicNeeds = best && best.phrases.length && best.intent.action.type !== "group" ? needsForTopic((best.intent.action as { id: string }).id) : [];
    if (topicNeeds.length) return run({ type: "shop", need: topicNeeds[0].id });
    return run({ type: "shopping-list" });
  }

  // 4. Data questions: rankings, active fires, a county's fires, a year's fires.
  //    `topicId` is only set when a topic's catchphrase actually matched (not just
  //    a shared title word), so "fires in Butte County" isn't hijacked by the
  //    county-standards topic just because both mention "county".
  const topicId = best && best.phrases.length && best.intent.action.type === "topic" ? best.intent.action.id : "";
  const years = findYears(text);
  const county = findCounty(text) ?? (/\b(my county|my area|near me|around me|nearby|where i live)\b/.test(text) ? ctx.profile.location.county || "?" : null);
  const ranking = findRanking(text);

  if (ranking && !years.length && !county) return run({ type: "rank", by: ranking });
  if (ACTIVE.test(text) && !years.length) return run({ type: "active" });
  if (county && aboutFires(text) && !/^cf-(local-unit|county-standards|season)/.test(topicId)) {
    if (county === "?") {
      return reply({
        kind: "answer",
        lead: ["I don't know your county yet. Set it under My Household, or tell me the county, for example \"fires in Butte County\"."],
        suggestions: pick([labelFor("cf-local-unit"), { label: "Largest fires on record", action: { type: "rank", by: "acres" } }], state),
      });
    }
    return run({ type: "county", county, year: years[0] });
  }
  // A county named with a unit/standards/season question: answer that topic for the named county.
  if (county && county !== "?" && /^cf-(local-unit|county-standards|season)/.test(topicId)) return run({ type: "topic", id: topicId, county });
  if (years.length) {
    const y = years[0];
    // "2024 fire season declarations" -> the declarations topic for that year, when one exists.
    const declarations = { 2026: "cf-season-declarations", 2024: "cf-season-2024", 2023: "cf-season-2023" }[y];
    if (/^cf-season/.test(topicId) && declarations) return run({ type: "topic", id: declarations });
    if (!best || best.score < 7 || aboutFires(text) || /\b(season|year|happened|stats|statistics)\b/.test(text)) return run({ type: "year", year: y });
  }

  // 5. Follow-up about the fire we were just discussing - only when the message
  //    points back at it ("what caused it?") or matches nothing else, so a new
  //    question like "evacuation" isn't misread as being about that fire.
  if (state.lastIncident && (REFERS_BACK.test(text) || (best?.score ?? 0) < MIN_SCORE)) {
    const inc = kb.incidentByKey.get(state.lastIncident);
    const r = inc && incidentFollowUp(text, inc, kb, state, true);
    if (r) return r;
  }

  // 6. Best FAQ / topic / group.
  if (best && best.score >= MIN_SCORE) return run(best.intent.action);

  // 6b. A product name on its own ("fire extinguisher", "smoke detector", "batteries"):
  //     no topic covers it, so show where to buy it.
  const product = findNeed(text);
  if (product) return run({ type: "shop", need: product.need.id });

  // 7. Search everything.
  const found = searchReply(text, kb, ctx, state);
  if (found) return found;

  // 8. Nothing matched.
  return missReply(state);
}

/**
 * If the message asks about a specific part of a fire ("what caused it?",
 * "how many homes were destroyed?"), answer with that part. When the record
 * doesn't have that part, say so and offer what it does have.
 */
function incidentFollowUp(text: string, inc: Incident, kb: KnowledgeBase, state: ConversationState, contextual = false): Reply | null {
  for (const [re, target] of FOLLOW_UPS) {
    if (!re.test(text)) continue;
    if (target === "card") return incidentReply(inc, kb, state);
    const g = inc.groups.find((x) => target.test(x.head.heading));
    if (g) return incidentSectionReply(inc, g.head.heading, 0, kb, state);
    // Damage numbers may only exist as facts (archive records) - the card shows them.
    if (target.source.includes("Damage")) return incidentReply(inc, kb, state);
    if (target.source.includes("Evacuat") && inc.snapshots.length) return incidentSectionReply(inc, "snapshot:0", 0, kb, state);
    if (!contextual) return null;
    return reply({
      kind: "answer",
      lead: [`CAL FIRE's record for the ${inc.name} (${inc.year}) doesn't include that. Here's what it does have:`],
      suggestions: incidentSuggestions(inc, kb, state),
    });
  }
  return null;
}
