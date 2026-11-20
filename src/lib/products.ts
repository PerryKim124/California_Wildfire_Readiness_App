// =============================================================================
// Preparedness products (Home Depot scrape)
// -----------------------------------------------------------------------------
// Suggests things to buy for wildfire readiness, using products from a scrape of
// The Home Depot (homedepot.ca, store #7128).
//
// Data flow:
//   src/data/store_7128_all_products.jsonl   (~187,000 products, 146 MB, never shipped)
//        |  python src/preprocess_products.py  (name-pattern rules per "need")
//        v
//   src/data/preparedness_products.json      (~200 products grouped by need, ~110 KB)
//        |  loadProducts()  (dynamic import, only when a shopping view is opened)
//        v
//   chatbot (advisorEngine.ts), Preparedness Plan tasks and Household resources (App.tsx)
//
// This file holds the human-facing side of each need: what it is for, why it
// matters (grounded in CAL FIRE guidance or the app's own resource list), any
// caution to show alongside products, and where in the app the need applies
// (household resources, plan tasks, chatbot topics). The product-matching rules
// live in preprocess_products.py; the need ids must match between the two files.
//
// IMPORTANT for users: the scrape is from a Canadian store, so prices are in CAD
// and stock reflects that one store on the scrape date. SOURCE_NOTE says so and
// is shown wherever products appear.
// =============================================================================

import type { HouseholdProfile } from "./household";

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

/** One product as written by preprocess_products.py. */
export interface Product {
  id: string;
  name: string;
  brand: string;
  price: number | null;
  wasPrice: number | null;
  unit: string;
  inStock: boolean; // in stock at store #7128 on the scrape date
  storeQty: number | null;
  onlineInStock: boolean;
  aisle: string | null;
  bay: string | null;
  rating: number | null; // average stars (0-5)
  reviews: number;
  link: string; // product page on homedepot.ca
  image: string | null;
}

/** Products found for one need. */
export interface NeedProducts {
  matched: number; // how many products matched the need's rules
  inStock: number; // how many of those were in stock
  products: Product[]; // the best few (in stock first, then by review-weighted rating)
}

/** The whole preprocessed catalogue. */
export interface ProductCatalog {
  source: { retailer: string; site: string; storeId: string; currency: string; scrapedOn: string; file: string; productsScanned: number };
  needs: Record<string, NeedProducts>;
}

/** A preparedness need: something a household should have or use. */
export interface Need {
  id: string;
  label: string; // short name, e.g. "Gutter guards"
  why: string; // one sentence on why it matters
  caution?: string; // what to check before buying (shown with the products)
  resources?: string[]; // Household -> Resources items this need fills (names from RESOURCE_CATALOG)
  tasks?: string[]; // Preparedness Plan task ids this need helps complete (readiness.ts)
  topics?: string[]; // chatbot topics/FAQs where "shop for this" is offered (calfireTopics.ts / advisor.ts)
  phrases: string[]; // words people use when asking to buy it ("smoke detector", "go bag box")
}

// -----------------------------------------------------------------------------
// Needs
// -----------------------------------------------------------------------------
// Reasons quote or paraphrase CAL FIRE guidance from cleaned_output.md where it
// exists; otherwise they repeat the "why" of the matching Household resource.

export const NEEDS: Need[] = [
  // ---- Safety equipment ----
  {
    id: "fire-extinguisher",
    label: "Fire extinguishers",
    why: "Lets you stop a small fire before it spreads.",
    caution: "Look for an ABC (or 1-A:10-B:C) rating for general household use; learn how to use it before you need it.",
    resources: ["Fire extinguisher"],
    phrases: ["fire extinguisher", "extinguisher", "extinguishers"],
  },
  {
    id: "smoke-alarm",
    label: "Smoke alarms",
    why: "Early warning is critical, especially at night.",
    resources: ["Smoke alarms"],
    phrases: ["smoke alarm", "smoke alarms", "smoke detector", "smoke detectors"],
  },
  {
    id: "co-alarm",
    label: "Carbon monoxide alarms",
    why: "Generators and smoke can create dangerous carbon monoxide levels.",
    resources: ["Carbon monoxide detector"],
    phrases: ["carbon monoxide", "co detector", "co alarm", "co2 detector"],
  },
  {
    id: "n95-mask",
    label: "N95 masks",
    why: "N95 masks reduce smoke-particle exposure during evacuation.",
    caution: "Valved respirators protect the wearer but not people nearby; buy enough for everyone in the household.",
    resources: ["N95 masks"],
    tasks: ["sup-masks"],
    topics: ["cf-go"],
    phrases: ["n95", "n95 mask", "n95 masks", "mask", "masks", "respirator", "smoke mask"],
  },
  {
    id: "fire-blanket-ladder",
    label: "Fire blankets & escape ladders",
    why: "A fire blanket smothers small kitchen fires; an escape ladder gives upstairs rooms a second way out.",
    phrases: ["fire blanket", "escape ladder", "fire escape"],
  },
  // ---- Emergency supplies ----
  {
    id: "first-aid",
    label: "First aid kits",
    why: "Treat minor injuries when help may be delayed.",
    resources: ["First aid kit"],
    tasks: ["sup-kit"],
    topics: ["pack", "cf-supply-kit"],
    phrases: ["first aid", "first aid kit", "medical kit", "bandages"],
  },
  {
    id: "storage-tote",
    label: "Lidded storage totes",
    why: "A sturdy, latching tote keeps a 72-hour kit or copies of important documents together, ready to grab and load into the car.",
    resources: ["72-hour emergency kit", "Identification copies", "Insurance documents", "Medical information", "Property documents"],
    tasks: ["sup-kit", "sup-docs", "home-ready"],
    topics: ["pack", "cf-supply-kit", "cf-get-set"],
    phrases: ["tote", "storage tote", "bin", "container for my kit", "go bag box", "kit container", "document box"],
  },
  {
    id: "water-storage",
    label: "Water storage containers",
    why: "Plan for one gallon per person per day for at least three days.",
    resources: ["Water storage"],
    tasks: ["sup-water"],
    topics: ["pack"],
    phrases: ["water storage", "water container", "water jug", "store water", "drinking water"],
  },
  // ---- Power & lighting ----
  {
    id: "flashlight",
    label: "Flashlights & headlamps",
    why: "Power outages are common during wildfires.",
    resources: ["Flashlights"],
    tasks: ["sup-kit"],
    topics: ["pack"],
    phrases: ["flashlight", "flashlights", "headlamp", "torch", "lantern"],
  },
  {
    id: "batteries",
    label: "Spare batteries",
    why: "Keeps lights and radios running.",
    resources: ["Spare batteries"],
    tasks: ["sup-kit"],
    phrases: ["batteries", "battery", "aa batteries", "aaa batteries", "d batteries"],
  },
  {
    id: "power-bank",
    label: "Power banks",
    why: "Keeps phones charged for alerts and calls.",
    resources: ["Power banks", "Backup phone charging"],
    topics: ["cf-alerts"],
    phrases: ["power bank", "phone charger", "portable charger", "charge my phone", "power station"],
  },
  {
    id: "solar-charger",
    label: "Solar chargers & panels",
    why: "Recharges phones without grid power.",
    resources: ["Solar charger"],
    phrases: ["solar charger", "solar panel", "solar"],
  },
  // ---- Communication ----
  {
    id: "radio",
    label: "Battery radios",
    why: "A battery radio provides official updates if mobile service fails.",
    caution:
      "This store's radios are AM/FM jobsite radios, and many are sold \"tool only\" (they need that brand's tool battery). A NOAA weather or hand-crank emergency radio wasn't found in this store's data.",
    resources: ["Battery radio"],
    tasks: ["sup-radio"],
    topics: ["cf-alerts"],
    phrases: ["radio", "battery radio", "emergency radio", "am fm radio", "weather radio", "crank radio"],
  },
  {
    id: "two-way-radio",
    label: "Two-way radios",
    why: "Keeps your household in touch at short range if phone networks are overloaded.",
    phrases: ["two way radio", "walkie talkie", "walkie talkies", "walkies", "gmrs", "frs"],
  },
  // ---- Personal protection (CAL FIRE "Get Ready to Go") ----
  {
    id: "goggles",
    label: "Goggles & safety glasses",
    why: "CAL FIRE's evacuation guide says to cover up against heat and flying embers, including goggles or glasses.",
    topics: ["cf-go"],
    phrases: ["goggles", "safety glasses", "eye protection"],
  },
  {
    id: "work-gloves",
    label: "Work gloves",
    why: "Protects your hands while clearing brush, pruning and moving debris out of the zones around your home.",
    caution: "Leather or canvas gloves stand up to brush and branches better than thin dipped gloves.",
    tasks: ["def-space"],
    topics: ["cf-zone1", "cf-dspace-what"],
    phrases: ["gloves", "work gloves", "leather gloves", "yard gloves"],
  },
  {
    id: "air-purifier",
    label: "Air purifiers",
    why: "Helps keep indoor air cleaner when wildfire smoke drifts into your area.",
    phrases: ["air purifier", "air filter", "hepa", "smoke indoors", "indoor air"],
  },
  // ---- Defensible space ----
  {
    id: "hardscape",
    label: "Pavers & patio stones (Zone 0)",
    why: "CAL FIRE Zone 0: \"Use hardscape like gravel, pavers, or concrete. No combustible bark or mulch.\"",
    caution: "Don't use wood or rubber mulch within 5 feet of your home: both are combustible. These suggestions never include mulch.",
    tasks: ["def-space"],
    topics: ["cf-zone0"],
    phrases: ["pavers", "paver", "gravel", "hardscape", "patio stones", "rock", "stone", "mulch alternative"],
  },
  {
    id: "rake",
    label: "Rakes",
    why: "CAL FIRE Zone 1: \"Remove dead or dry leaves and pine needles.\"",
    tasks: ["def-space", "def-roof"],
    topics: ["cf-zone1", "cf-zone2"],
    phrases: ["rake", "rakes", "leaf rake"],
  },
  {
    id: "leaf-blower",
    label: "Leaf blowers",
    why: "Clears leaves and needles from decks, porches and under your home, which CAL FIRE says to keep free of debris.",
    caution: "CAL FIRE's tips for yard work: \"Mow before 10 a.m. and never on a hot or windy day\". The same timing is sensible for other outdoor power equipment.",
    tasks: ["def-roof"],
    topics: ["cf-gutters", "cf-decks", "cf-roof"],
    phrases: ["leaf blower", "blower"],
  },
  {
    id: "string-trimmer",
    label: "String trimmers",
    why: "CAL FIRE tip: \"String trimmers are safer than lawnmowers for clearing vegetation.\"",
    caution: "CAL FIRE: \"Mow before 10 a.m. and never on a hot or windy day.\" Zone 2 grass should be cut to 4 inches or less.",
    tasks: ["def-space"],
    topics: ["cf-dspace-tips", "cf-zone2", "cf-equipment"],
    phrases: ["string trimmer", "weed eater", "weed whacker", "trimmer", "brush cutter"],
  },
  {
    id: "pruning",
    label: "Pruners & pole saws",
    why: "CAL FIRE vertical spacing: \"Remove all tree branches at least six feet from the ground,\" and keep branches 10 feet from chimneys.",
    tasks: ["def-space"],
    topics: ["cf-vertical", "cf-zone1", "cf-chimney"],
    phrases: ["pole saw", "pruner", "pruners", "loppers", "pruning", "trim branches", "tree trimmer"],
  },
  {
    id: "garden-hose",
    label: "Garden hoses & reels",
    why: "CAL FIRE's home hardening guide: \"Have multiple garden hoses long enough to reach all areas of your house.\"",
    topics: ["cf-property-access"],
    phrases: ["hose", "garden hose", "hose reel", "water hose"],
  },
  {
    id: "extension-ladder",
    label: "Extension ladders",
    why: "Lets you reach your roof and gutters to clear the debris CAL FIRE says catches embers.",
    caution: "Follow the ladder's duty rating and have someone hold it; clear roofs on cool, calm days.",
    tasks: ["def-roof"],
    topics: ["cf-gutters", "cf-roof"],
    phrases: ["ladder", "extension ladder"],
  },
  // ---- Home hardening ----
  {
    id: "gutter-guard",
    label: "Metal gutter guards",
    why: "CAL FIRE: \"At a minimum, install a noncombustible gutter cover to reduce the buildup of debris.\"",
    caution: "Vinyl gutter guards are combustible, so only metal guards are suggested.",
    tasks: ["def-roof"],
    topics: ["cf-gutters"],
    phrases: ["gutter guard", "gutter guards", "gutter cover", "gutter screen"],
  },
  {
    id: "vent-mesh",
    label: "Metal vent screening",
    why: "CAL FIRE: cover vents with \"noncombustible, corrosion-resistant metal mesh between 1/16 and 1/8 inch\" or use ember-resistant vents.",
    caution:
      "Check the mesh opening is 1/8 inch or smaller (1/4-inch hardware cloth is too coarse, so it's left out). CAL FIRE notes screening can reduce airflow: consult your local building official and a licensed contractor.",
    topics: ["cf-vents"],
    phrases: ["vent screen", "vent cover", "vent mesh", "mesh", "screen", "ember vent"],
  },
  {
    id: "fire-sealant",
    label: "Fire-rated sealants & foams",
    why: "CAL FIRE: plug or caulk gaps greater than 1/8 inch in eaves and siding so embers can't get in.",
    topics: ["cf-eaves", "cf-siding"],
    phrases: ["fire sealant", "fire caulk", "fire rated caulk", "fireblock", "fire foam", "seal gaps"],
  },
  {
    id: "exterior-caulk",
    label: "Exterior caulk",
    why: "CAL FIRE: use durable caulk to close gaps over 1/8 inch in siding, eaves and around windows.",
    topics: ["cf-eaves", "cf-siding", "cf-windows"],
    phrases: ["caulk", "sealant", "exterior caulk"],
  },
  {
    id: "weatherstrip",
    label: "Weather stripping & door sweeps",
    why: "CAL FIRE: \"Add gasketing (weather-striping) to garage doors to prevent ember intrusion.\"",
    topics: ["cf-doors"],
    phrases: ["weather stripping", "weatherstrip", "door sweep", "garage door seal", "door seal"],
  },
  {
    id: "house-number",
    label: "Address numbers & plaques",
    why: "CAL FIRE's home hardening guide: \"Make sure your address is clearly visible from the road\" so responders can find you.",
    caution: "Large, high-contrast or reflective numbers are easiest to read at night and through smoke.",
    topics: ["cf-property-access"],
    phrases: ["house number", "house numbers", "address sign", "address plaque", "address numbers"],
  },
  {
    id: "metal-shed",
    label: "Metal sheds",
    why: "CAL FIRE: \"Metal sheds or sheds designed with ignition-resistant construction are a better alternative than combustible sheds.\"",
    caution: "Plastic sheds are the most hazardous. Even a metal shed needs a 10-foot ember-resistant zone and the right distance from your home.",
    topics: ["cf-sheds"],
    phrases: ["shed", "metal shed", "steel shed", "storage shed"],
  },
  {
    id: "class-a-roofing",
    label: "Class A roofing materials",
    why: "CAL FIRE: \"When it is time to replace your roof, install a Class A-rated roof covering such as asphalt fiberglass composition shingles.\"",
    caution: "Confirm the Class A fire rating for the full roof assembly with the manufacturer and a licensed roofer. Wood and cedar shingles are never suggested.",
    topics: ["cf-roof"],
    phrases: ["shingles", "roofing", "roof shingles", "metal roof", "class a roof", "new roof"],
  },
  {
    id: "chimney-cap",
    label: "Chimney caps & spark arrestors",
    why: "CAL FIRE: cover chimney and stovepipe outlets with a noncombustible, corrosion-resistant metal screen.",
    topics: ["cf-chimney"],
    phrases: ["chimney cap", "spark arrestor", "spark arrester", "chimney screen"],
  },
  {
    id: "metal-fencing",
    label: "Metal fence panels & gates",
    why: "CAL FIRE: replace combustible fencing and gates attached to the home with a noncombustible option.",
    caution: "CAL FIRE recommends noncombustible fencing for at least the first 5-8 feet from your home.",
    topics: ["cf-fences", "cf-zone0"],
    phrases: ["metal fence", "metal gate", "fence panel", "gate", "steel fence", "aluminum fence"],
  },
];

export const NEED_BY_ID: Record<string, Need> = Object.fromEntries(NEEDS.map((n) => [n.id, n]));

/** Needs that fill a Household resource item ("N95 masks" -> [n95-mask]). */
export const needsForResource = (resource: string) => NEEDS.filter((n) => n.resources?.includes(resource));
/** Needs that help complete a Preparedness Plan task ("def-roof" -> gutter guards, ladder, ...). */
export const needsForTask = (taskId: string) => NEEDS.filter((n) => n.tasks?.includes(taskId));
/** Needs to offer under a chatbot topic or FAQ answer ("cf-gutters" -> gutter guards, ...). */
export const needsForTopic = (topicId: string) => NEEDS.filter((n) => n.topics?.includes(topicId));

// -----------------------------------------------------------------------------
// Loading
// -----------------------------------------------------------------------------

let cached: Promise<ProductCatalog> | null = null;

/** Load the preprocessed catalogue once; it's a separate chunk so it only downloads when needed. */
export function loadProducts(): Promise<ProductCatalog> {
  cached ??= import("../data/preparedness_products.json").then((m) => m.default as unknown as ProductCatalog);
  cached.catch(() => (cached = null)); // allow a retry after a network error
  return cached;
}

/** Products for a need ([] when the store's data had nothing suitable, e.g. water containers). */
export const productsFor = (catalog: ProductCatalog, needId: string): Product[] => catalog.needs[needId]?.products ?? [];

// -----------------------------------------------------------------------------
// Formatting
// -----------------------------------------------------------------------------

/** "$29.97 CAD" (prices in the scrape are Canadian dollars). */
export const formatPrice = (catalog: ProductCatalog, price: number | null) =>
  price === null ? "Price not listed" : `$${price.toFixed(2)} ${catalog.source.currency}`;

/** "In stock (11) · Aisle 23, Bay 004" / "Online only" / "Out of stock at this store". */
export function stockLabel(p: Product): string {
  if (p.inStock) {
    const where = p.aisle && p.bay ? ` · Aisle ${p.aisle}, Bay ${p.bay}` : "";
    return `In stock${p.storeQty ? ` (${p.storeQty})` : ""}${where}`;
  }
  return p.onlineInStock ? "Available online" : "Out of stock at this store";
}

/** One sentence of provenance, shown wherever products appear. */
export const sourceNote = (catalog: ProductCatalog) =>
  `Products from ${catalog.source.retailer} (${catalog.source.site}) store #${catalog.source.storeId}, captured ${formatDay(catalog.source.scrapedOn)}. Prices are in ${catalog.source.currency} and stock is for that store; check your local store before you go. ReadyCA isn't affiliated with The Home Depot.`;

const formatDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

// -----------------------------------------------------------------------------
// Household shopping list
// -----------------------------------------------------------------------------

export interface ShoppingItem {
  need: Need;
  resource: string; // the Household resource it fills
  product: Product | null; // best in-stock pick (null when the store had nothing suitable)
}

/**
 * A shopping list for the household's missing or "needs attention" resources:
 * one suggested product per need (the top in-stock pick), in the order of the
 * resource catalogue, plus an estimated total in the store's currency.
 */
export function shoppingList(catalog: ProductCatalog, profile: HouseholdProfile, resourceNames: string[]): { items: ShoppingItem[]; total: number } {
  const items: ShoppingItem[] = [];
  const seen = new Set<string>();
  for (const resource of resourceNames) {
    if ((profile.resources[resource]?.status ?? "missing") === "ready") continue;
    for (const need of needsForResource(resource)) {
      if (seen.has(need.id)) continue; // e.g. one storage tote covers several document items
      seen.add(need.id);
      const products = productsFor(catalog, need.id);
      items.push({ need, resource, product: products.find((p) => p.inStock) ?? products[0] ?? null });
    }
  }
  const total = items.reduce((sum, i) => sum + (i.product?.price ?? 0), 0);
  return { items, total };
}
