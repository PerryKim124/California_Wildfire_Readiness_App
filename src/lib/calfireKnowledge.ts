// =============================================================================
// CAL FIRE knowledge base
// -----------------------------------------------------------------------------
// The Readiness Advisor answers wildfire questions from `src/cleaned_output.md`,
// the cleaned crawl of fire.ca.gov produced by `src/preprocess_corpus.py`.
//
// Rather than copying that content by hand into TypeScript (which would drift
// out of date and inevitably miss pieces), this module loads the markdown file
// as-is and parses it into structured data at runtime:
//
//   * KbPage      - one per scraped web page (title, source URL, sections)
//   * Incident    - one per wildfire (from incident pages, from incident detail
//                   blocks embedded in the yearly archive pages, and from the
//                   "top fires" rows in each yearly archive)
//   * YearArchive - one per "YYYY Incident Archive" page (yearly totals, the
//                   season summary, and the list of that year's largest fires)
//   * a small full-text search index over every section of every page, so
//     anything in the file can be found even if no curated topic points to it.
//
// Because every line of the file is parsed into one of these structures, ALL
// of the scraped CAL FIRE content is available to the chatbot. Re-running the
// scraper/pre-processor automatically updates what the Advisor knows.
//
// The markdown is loaded with a dynamic `import()` so the ~420 KB file is only
// downloaded when someone opens the Advisor, not as part of the main bundle.
// =============================================================================

/** Attribution shown under every answer that quotes the scraped content. */
export const CALFIRE_SOURCE = "California Department of Forestry and Fire Protection - fire.ca.gov";

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

/** A renderable piece of answer content. The chat UI knows how to draw each kind. */
export type Block =
  | { kind: "p"; text: string } // paragraph (may contain "\n" line breaks)
  | { kind: "list"; items: string[]; ordered?: boolean } // bulleted or numbered list
  | { kind: "facts"; rows: [string, string][] } // two-column label/value table
  | { kind: "heading"; text: string }; // small sub-heading inside an answer

/** A heading (##, ###, ...) inside a page, plus the raw lines underneath it. */
export interface KbSection {
  heading: string;
  level: number; // number of '#' characters (2 = "##")
  lines: string[];
  index: number; // position within the page's section list
}

/** One scraped page, i.e. everything between two "# Title / Source:" headers. */
export interface KbPage {
  id: number;
  title: string;
  url: string; // the "Source:" line, e.g. https://www.fire.ca.gov/dspace
  area: string; // the "Section:" line, e.g. "dspace", "incidents", "prepare"
  intro: string[]; // lines between the header and the first sub-heading
  sections: KbSection[];
}

/** A top-level section of an incident together with its nested sub-sections. */
export interface SectionGroup {
  head: KbSection;
  children: KbSection[];
}

/** A wildfire record assembled from every place the file mentions it. */
export interface Incident {
  key: string; // unique id, e.g. "camp-fire-2018"
  name: string; // display name, e.g. "Camp Fire"
  year: number;
  url: string; // best fire.ca.gov page for this fire
  aliases: string[]; // normalized names the user might type ("ranch fire", "mendocino complex")
  facts: Record<string, string>; // every "Label: value" line from the record
  counties: string[];
  acres: number | null;
  containment: string | null;
  destroyed: number | null; // structures destroyed
  fatalities: number | null; // all confirmed fatalities that were reported
  summary: string[]; // "Situation Summary" lines
  groups: SectionGroup[]; // drill-down sections (resources, damage, agencies, updates, evacuations ...)
  snapshots: KbPage[]; // "Incident Update(s): X" status snapshot pages
  reportLists: KbPage[]; // "X Status Update Reports" pages (lists of report timestamps)
  origin: "page" | "archive-detail" | "archive-list";
}

/** Totals, narrative and largest-fire list from a "YYYY Incident Archive" page. */
export interface YearArchive {
  year: number;
  url: string;
  stats: [string, string][]; // e.g. ["Acres Burned", "1,975,086"]
  notes: Block[]; // season summary paragraphs ("2018 Fire Season", intro narrative ...)
  listedTotal: number | null; // "Showing 1 to 20 of 159 entries" -> 159
  topFireKeys: string[]; // incident keys from the archive's top-fires list, in page order
}

/** One searchable chunk of text (a page intro or a single section). */
interface SearchDoc {
  pageId: number;
  sectionIndex: number | null; // null = the page intro
  incidentKey: string | null; // set when the chunk belongs to an incident
  tf: Map<string, number>; // term frequencies
}

export interface KnowledgeBase {
  pages: KbPage[];
  pageByTitle: Map<string, KbPage>;
  incidents: Incident[];
  incidentByKey: Map<string, Incident>;
  years: Map<number, YearArchive>;
  counties: string[]; // every county name that appears on an incident (title case)
  search: (query: string) => SearchHit | null;
}

/** The best full-text match for a query (see `buildSearch`). */
export interface SearchHit {
  page: KbPage;
  section: KbSection | null;
  incidentKey: string | null;
  score: number;
}

// -----------------------------------------------------------------------------
// Text helpers shared with the conversation engine
// -----------------------------------------------------------------------------

/** Lower-case, turn "&" into "and", and collapse everything else that isn't a letter/digit into spaces. */
export const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Words that carry no meaning for matching. */
export const STOPWORDS = new Set(
  ("a an the and or but if of to in on at by for from with about into over under is are was were be been being am do does did " +
    "i me my mine we our you your it its this that these those there here what which who whom whose when where why how " +
    "can could should would will shall may might must have has had not no yes please tell show give know want need like " +
    "some any all more most much many just also than then so very get got let lets im ive id youre dont doesnt isnt cant " +
    "as up out")
    .split(" "),
);

/** Very light stemmer: lets "zones"~"zone", "evacuating"~"evacuat", "burned"~"burn". */
export const stem = (w: string) => {
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("es") && !w.endsWith("ses")) return w.slice(0, -1);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
};

/** Meaningful, stemmed tokens of a string. */
export const tokens = (s: string) =>
  norm(s)
    .split(" ")
    .filter((w) => w.length > 1 && !STOPWORDS.has(w))
    .map(stem);

/** Parse "1,975,086" or "60,138 acres" into a number (null if there is no number). */
export const toNumber = (s: string | undefined | null): number | null => {
  if (!s) return null;
  const m = /-?\d[\d,]*(\.\d+)?/.exec(s);
  return m ? Number(m[0].replace(/,/g, "")) : null;
};

/** Thousands separators for display. */
export const formatNumber = (n: number) => n.toLocaleString("en-US");

// -----------------------------------------------------------------------------
// Noise filtering
// -----------------------------------------------------------------------------
// The crawl kept a few things that are not CAL FIRE content: video-player
// fallback text, an embedded Genially slideshow's own advertising, and the
// labels of buttons/links whose target pages were not scraped. These lines would
// only confuse people if they showed up in an answer, so they are skipped.
// Everything else in the file is kept.

const NOISE_LINES = new Set([
  "Your browser does not support the video tag.",
  "Want to create interactive content? It's easy in Genially!",
  "Home Hardening | Genially",
  "Discover more than 1500 professional designs like these:",
  "Joshua Mott",
  "Created onFebruary 21, 2023",
  "Address Phone", // column headers from the contacts table
  "Address",
  "Next Steps:",
  "Lightning",
  "MORE ABOUT HOME HARDENING",
  "MORE ABOUT DEFENSIBLE SPACE",
  "WE RESTORE THE FORESTS",
  "We answer the call",
  "LEARN HOW YOU CAN PLAY A ROLE",
  "WE HAVE YOU COVERED",
  "Explore our Stewardship Programs",
  "ANNUAL AND HISTORICAL STATISTICS",
  "More About CAL FIRE",
  "Experience",
  // Embedded evacuation maps (Genasys / county map sites) that failed to load during the crawl.
  "Genasys Protect",
  "Something went wrong! Show Error",
  "ERR_TUNNEL_CONNECTION_FAILED",
]);

/**
 * Sections that are entirely boilerplate: the Genially template advert, a
 * browser error page captured instead of an embedded map, and photo galleries
 * whose images were not scraped ("- Photo 1"). Their sub-sections (for example
 * a "Situation Summary" nested under the broken map) are kept.
 */
const NOISE_SECTIONS = new Set(["Start designing with a free template", "This site can't be reached", "Incident Photos"]);

export const isNoise = (line: string) =>
  NOISE_LINES.has(line) ||
  /^The webpage at .* might be temporarily down/.test(line) || // browser error text from a failed map embed
  /^\d{4}[- ]Perimeters$/.test(line) || // "2023 Perimeters" map link label
  /^\d{4} Incidents$/.test(line) || // "2013 Incidents" table caption
  /^Pictured:/.test(line); // photo captions - the photos were not scraped

/**
 * Some scraped headings lost the space between a title and its subtitle
 * ("Demonstration State ForestsLeading by Example"). Put a separator back.
 * At least two lower-case letters must precede the capital so names such as
 * "McKinney" are left alone.
 */
export const tidyHeading = (h: string) =>
  h
    .replace(/^\*\s*/, "") // "* Related CAL FIRE Links Disclaimer"
    .replace(/^(ECONOMIC IMPACT)A /, "$1: A ")
    .replace(/([a-z]{2,})([A-Z][a-z])/g, "$1: $2")
    .trim();

// -----------------------------------------------------------------------------
// Lines -> Blocks
// -----------------------------------------------------------------------------

/**
 * Convert raw markdown lines into renderable blocks:
 *   "- item" / "* item"  -> bulleted list (consecutive items are merged, even across blank lines)
 *   "1. item" / "01. x"  -> numbered list
 *   other lines          -> paragraphs (adjacent lines are kept together with "\n")
 */
export function blocksFromLines(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: "p", text: para.join("\n") });
    para = [];
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    if (isNoise(line)) continue;
    const bullet = /^[-*]\s+(.*)$/.exec(line);
    const numbered = /^(\d{1,2})\.\s+(.*)$/.exec(line);
    if (bullet || numbered) {
      flush();
      // Some list items carry heading markers ("- ###### C-130 Hercules Airtanker").
      const text = (bullet ? bullet[1] : numbered![2]).replace(/^#+\s*/, "").trim();
      if (!text) continue;
      const ordered = !!numbered;
      const last = blocks[blocks.length - 1];
      if (last?.kind === "list" && !!last.ordered === ordered) last.items.push(text);
      else blocks.push({ kind: "list", items: [text], ordered });
      continue;
    }
    para.push(line);
  }
  flush();
  return blocks;
}

/** "Label: value" (label of at most 6 words, starting with a capital letter). */
const FACT_RE = /^([A-Z][A-Za-z0-9,/()'&.\- ]{0,60}?):\s*(.+)$/;
const isFactLine = (line: string) => {
  const m = FACT_RE.exec(line);
  return !!m && m[1].split(" ").length <= 6 && !/^https?$/i.test(m[1]);
};

/**
 * Like `blocksFromLines`, but runs of "Label: value" lines (common on incident
 * pages: "Engines: 73", "Structures Destroyed: 18,804") become a facts table.
 */
export function blocksWithFacts(lines: string[]): Block[] {
  const out: Block[] = [];
  let rows: [string, string][] = [];
  let rest: string[] = [];
  const flushRows = () => {
    if (rows.length) out.push({ kind: "facts", rows });
    rows = [];
  };
  const flushRest = () => {
    if (rest.length) out.push(...blocksFromLines(rest));
    rest = [];
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      rest.push("");
      continue;
    }
    if (isFactLine(line) && !line.startsWith("- ")) {
      flushRest();
      const m = FACT_RE.exec(line)!;
      rows.push([m[1].trim(), m[2].trim()]);
    } else {
      flushRows();
      rest.push(line);
    }
  }
  flushRows();
  flushRest();
  return out;
}

// -----------------------------------------------------------------------------
// Page parsing
// -----------------------------------------------------------------------------

/** Split the markdown file into pages and sections. */
function parsePages(markdown: string): KbPage[] {
  const lines = markdown.split(/\r?\n/);
  const pages: KbPage[] = [];
  let page: KbPage | null = null;
  let section: KbSection | null = null;

  // Returns the next non-blank line after index i (used to recognise page headers).
  const nextNonBlank = (i: number) => {
    for (let j = i; j < lines.length; j++) if (lines[j].trim()) return lines[j].trim();
    return "";
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd();

    // A page starts with "# Title" immediately followed by a "Source:" line.
    if (/^# /.test(line) && nextNonBlank(i + 1).startsWith("Source:")) {
      page = { id: pages.length, title: line.slice(2).trim(), url: "", area: "", intro: [], sections: [] };
      pages.push(page);
      section = null;
      continue;
    }
    if (!page) continue;
    if (!page.url && line.startsWith("Source:")) {
      page.url = line.slice("Source:".length).trim();
      continue;
    }
    if (!page.area && line.startsWith("Section:")) {
      page.area = line.slice("Section:".length).trim();
      continue;
    }
    if (line.trim() === "---") continue; // page separator

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      section = { heading: tidyHeading(heading[2]), level: heading[1].length, lines: [], index: page.sections.length };
      page.sections.push(section);
      continue;
    }
    (section ? section.lines : page.intro).push(line);
  }

  // Drop third-party boilerplate sections entirely (see NOISE_SECTIONS).
  for (const p of pages) {
    p.sections = p.sections.filter((s) => !NOISE_SECTIONS.has(s.heading));
    p.sections.forEach((s, i) => (s.index = i));
  }
  return pages;
}

/** A section plus every deeper section that follows it (its sub-sections). */
export function sectionWithChildren(page: KbPage, section: KbSection): KbSection[] {
  const out = [section];
  for (let i = section.index + 1; i < page.sections.length; i++) {
    if (page.sections[i].level <= section.level) break;
    out.push(page.sections[i]);
  }
  return out;
}

/**
 * Group a flat list of sections into top-level sections with their children.
 * The "top level" is the shallowest heading level in the list. A deeper section
 * that appears before any top-level one (e.g. "### Situation Summary" right after
 * an incident's header) becomes its own group.
 */
function groupSections(sections: KbSection[]): SectionGroup[] {
  if (!sections.length) return [];
  const top = Math.min(...sections.map((s) => s.level));
  const groups: SectionGroup[] = [];
  let current: SectionGroup | null = null;
  for (const s of sections) {
    if (s.level <= top || !current) {
      current = { head: s, children: [] };
      groups.push(current);
    } else current.children.push(s);
  }
  return groups;
}

/** Collect "Label: value" facts from lines (the first occurrence of a label wins). */
function collectFacts(lines: string[], into: Record<string, string>) {
  for (const raw of lines) {
    const line = raw.trim();
    if (!isFactLine(line) || line.startsWith("- ")) continue;
    const m = FACT_RE.exec(line)!;
    const label = m[1].trim();
    // "Structures Destroyed: Counties: 10,868" - a stray table label in the 2017 archive.
    const value = m[2].trim().replace(/^Counties:\s*(?=\d)/, "");
    if (!(label in into)) into[label] = value;
  }
}

// -----------------------------------------------------------------------------
// Incidents
// -----------------------------------------------------------------------------

const slug = (s: string) => norm(s).replace(/ /g, "-");

/**
 * Names a person might type for a fire. The parenthetical part of a name often
 * holds the better-known complex name: "Ranch Fire (Mendocino Complex)" ->
 * ["ranch fire", "mendocino complex"]. A leading year is also made optional:
 * "2024 SQF Lightning Complex" -> also "sqf lightning complex".
 */
function aliasesFor(name: string): string[] {
  const out = new Set<string>();
  const base = norm(name.replace(/\(.*?\)/g, ""));
  if (base) out.add(base);
  if (/^\d{4} /.test(base)) out.add(base.slice(5));
  const paren = /\((.*?)\)/.exec(name)?.[1];
  if (paren) {
    const inner = norm(paren.replace(/^(part of the|including|includes|formerly)\s+/i, ""));
    if (/\b(fire|complex)$/.test(inner)) out.add(inner);
  }
  return [...out];
}

/** Turn the derived numeric fields on an incident into their current values. */
function refreshDerived(inc: Incident) {
  const f = inc.facts;
  inc.acres = toNumber(f["Acres Burned"] ?? f["Size"] ?? f["Acres"]);
  inc.containment = f["Containment"] ?? null;
  inc.destroyed = toNumber(f["Structures Destroyed"]);
  const fatalityLabels = ["Confirmed Civilian Fatalities", "Confirmed Firefighter Fatalities", "Fatalities", "Civilian Fatalities"];
  const fatalities = fatalityLabels.map((l) => toNumber(f[l])).filter((n): n is number => n !== null);
  inc.fatalities = fatalities.length ? fatalities.reduce((a, b) => a + b, 0) : null;
  const counties = f["Counties"] ?? "";
  inc.counties = counties
    ? counties
        .split(/,\s*/)
        .map((c) => c.trim())
        .filter(Boolean)
    : [];
}

function newIncident(name: string, year: number, url: string, origin: Incident["origin"]): Incident {
  return {
    key: `${slug(name)}-${year}`,
    name,
    year,
    url,
    aliases: aliasesFor(name),
    facts: {},
    counties: [],
    acres: null,
    containment: null,
    destroyed: null,
    fatalities: null,
    summary: [],
    groups: [],
    snapshots: [],
    reportLists: [],
    origin,
  };
}

/** Split an incident's section groups into the situation summary and the drill-down groups. */
function absorbGroups(inc: Incident, groups: SectionGroup[]) {
  const isSummary = (s: KbSection) => /^Situation Summary$/i.test(s.heading);
  for (const g of groups) {
    if (isSummary(g.head)) {
      inc.summary.push(...g.head.lines, ...g.children.flatMap((c) => c.lines));
      continue;
    }
    // A "### Situation Summary" can also be nested under another section (for
    // example right below an embedded evacuation map), so lift it out of there.
    for (const c of g.children.filter(isSummary)) inc.summary.push(...c.lines);
    g.children = g.children.filter((c) => !isSummary(c));
    // Resource and damage numbers also become facts so they can be ranked/summarised.
    if (/^(Resources Assigned|Assigned Resources|Damage Assessment|Incident Facts)$/i.test(g.head.heading)) {
      collectFacts(g.head.lines, inc.facts);
    }
    inc.groups.push(g);
  }
}

const YEAR_FROM_URL = /\/incidents\/(\d{4})/;

/**
 * Build every incident and yearly archive from the parsed pages.
 * Order of precedence when the same fire appears in more than one place:
 *   dedicated incident page  >  detail block in a yearly archive  >  archive list row.
 * Lower-precedence sources only fill in facts that are missing.
 */
function buildIncidents(pages: KbPage[]) {
  const incidents = new Map<string, Incident>();
  const years = new Map<number, YearArchive>();
  const updatePages: { name: string; year: number; page: KbPage; kind: "snapshot" | "reports" }[] = [];

  /** Add an incident, or merge into an existing one with the same name/year. */
  const upsert = (inc: Incident) => {
    const existing = incidents.get(inc.key);
    if (!existing) {
      incidents.set(inc.key, inc);
      return inc;
    }
    const rank = { page: 3, "archive-detail": 2, "archive-list": 1 } as const;
    // Two different detailed records with the same name in the same year are two
    // different fires (e.g. the 2022 archive lists two "Oak Fire"s) - keep both.
    if (existing.origin !== "archive-list" && inc.origin !== "archive-list") {
      let n = 2;
      while (incidents.has(`${inc.key}-${n}`)) n++;
      inc.key = `${inc.key}-${n}`;
      incidents.set(inc.key, inc);
      return inc;
    }
    const [hi, lo] = rank[inc.origin] > rank[existing.origin] ? [inc, existing] : [existing, inc];
    for (const [k, v] of Object.entries(lo.facts)) if (!(k in hi.facts)) hi.facts[k] = v;
    incidents.set(hi.key, hi);
    return hi;
  };

  for (const page of pages) {
    if (page.area !== "incidents") continue;
    const year = Number(YEAR_FROM_URL.exec(page.url)?.[1] ?? 0);

    // --- "YYYY Incident Archive" pages ---------------------------------------
    const archive = /^(\d{4}) Incident Archive$/.exec(page.title);
    if (archive) {
      const y = Number(archive[1]);
      const arch: YearArchive = { year: y, url: page.url, stats: [], notes: [], listedTotal: null, topFireKeys: [] };
      const noteLines: string[] = [];
      let pendingNumber: string | null = null; // see "- 31" handling below
      const stat = (label: string, value: string) => {
        if (!arch.stats.some(([l]) => l === label)) arch.stats.push([label, value]);
      };
      // Fire detail blocks embedded in the archive ("## Powerhouse Fire" + its
      // "### Agency Information") are parsed as incidents further down, and the
      // "Fire Season"/"Fire Year" narrative becomes notes. Everything else (the
      // intro and any other section) holds the yearly totals and top-fire rows.
      const archiveGroups = groupSections(page.sections);
      const isDetail = (g: SectionGroup) => g.head.lines.some((l) => /^Acres Burned:/.test(l.trim()));
      const scan = [
        ...page.intro,
        ...archiveGroups.filter((g) => !isDetail(g) && !/Fire (Season|Year)$/.test(g.head.heading)).flatMap((g) => [g.head, ...g.children].flatMap((s) => s.lines)),
      ];
      for (const raw of scan) {
        const line = raw.trim();
        if (!line || isNoise(line)) continue;
        // "- Rim Fire: Counties: Tuolumne; Started: 8/17/2013; Acres: 257,314; Containment: 100%"
        const row = /^- (.+?): ((?:Counties|Started):.*)$/.exec(line);
        if (row) {
          const inc = newIncident(row[1].trim(), y, page.url, "archive-list");
          for (const part of row[2].split(/;\s*/)) {
            const kv = /^([^:]+):\s*(.*)$/.exec(part);
            if (!kv) continue;
            const label = { Started: "Date Started", Acres: "Acres Burned" }[kv[1].trim()] ?? kv[1].trim();
            inc.facts[label] = kv[2].trim();
          }
          refreshDerived(inc);
          arch.topFireKeys.push(upsert(inc).key);
          continue;
        }
        // "Showing 1 to 20 of 159 entries"
        const showing = /^Showing \d+ to \d+ of ([\d,]+) entries$/.exec(line);
        if (showing) {
          arch.listedTotal = toNumber(showing[1]);
          continue;
        }
        // Some yearly totals were scraped as "- 31" followed by
        // "Fatalities:Preliminary pending coroner confirmation", i.e. the number
        // came first. Re-attach the number to the label that follows it.
        if (/^- [\d,]+$/.test(line)) {
          pendingNumber = line.slice(2);
          continue;
        }
        const fact = /^([A-Z][A-Za-z ]{2,40}):\s*(.*)$/.exec(line);
        if (fact) {
          let value = fact[2].trim().replace(/^Counties:\s*(?=\d)/, "");
          if (pendingNumber) {
            value = value ? `${pendingNumber} (${value})` : pendingNumber;
            pendingNumber = null;
          }
          stat(fact[1].trim(), value);
          continue;
        }
        noteLines.push(line, "");
      }
      arch.notes.push(...blocksFromLines(noteLines));

      // "## 2018 Fire Season" / "## 2021 Fire Year" narrative sections.
      for (const s of page.sections) {
        if (/Fire (Season|Year)$/.test(s.heading)) {
          arch.notes.push({ kind: "heading", text: s.heading }, ...blocksFromLines(s.lines));
        }
      }

      // "## Powerhouse Fire" detail blocks embedded in the archive page.
      for (const g of archiveGroups) {
        if (!isDetail(g)) continue;
        const inc = newIncident(g.head.heading, y, page.url, "archive-detail");
        collectFacts(g.head.lines, inc.facts);
        absorbGroups(inc, groupSections(g.children));
        refreshDerived(inc);
        upsert(inc);
      }
      years.set(y, arch);
      continue;
    }

    // --- Status snapshot / update-report pages, attached to their fire later ---
    const snapshot = /^Incident Updates?: (.+)$/.exec(page.title);
    const reports = /^(.+) Status Update Reports$/.exec(page.title);
    if (snapshot || reports) {
      updatePages.push({ name: (snapshot ?? reports)![1].trim(), year, page, kind: snapshot ? "snapshot" : "reports" });
      continue;
    }

    // "Current Emergency Incidents" is a general page, not a fire.
    if (!year) continue;

    // --- A dedicated incident page --------------------------------------------
    const inc = newIncident(page.title, year, page.url, "page");
    collectFacts(page.intro, inc.facts);
    absorbGroups(inc, groupSections(page.sections));
    refreshDerived(inc);
    upsert(inc);
  }

  // Attach snapshot/report pages to their fire (creating a minimal record if needed).
  for (const u of updatePages) {
    const key = `${slug(u.name)}-${u.year}`;
    let inc = incidents.get(key);
    if (!inc) {
      inc = newIncident(u.name, u.year, u.page.url.replace(/\/updates.*$/, ""), "archive-list");
      incidents.set(key, inc);
    }
    // Snapshot facts ("Incident Status: Active", "Containment: 78%") describe one
    // moment in time, so they are NOT merged into the incident's current facts;
    // they are shown, with their date, in the snapshot drill-down instead.
    if (u.kind === "snapshot") inc.snapshots.push(u.page);
    else inc.reportLists.push(u.page);
  }

  const all = [...incidents.values()];
  all.forEach(refreshDerived);
  return { incidents: all, years };
}

// -----------------------------------------------------------------------------
// Full-text search
// -----------------------------------------------------------------------------

/**
 * A small TF-IDF index over every page intro and every section. It is the
 * last resort when no curated topic or incident query matches, so that any
 * detail in the file can still be found.
 *
 * A hit must cover at least 60% of the query's (IDF-weighted) meaning; this
 * keeps unrelated questions ("what's the weather in Paris?") from producing
 * a random match, so they are re-prompted instead.
 */
function buildSearch(pages: KbPage[], incidents: Incident[]) {
  const docs: SearchDoc[] = [];
  const df = new Map<string, number>();
  const incidentByUrl = new Map(incidents.filter((i) => i.origin === "page").map((i) => [i.url, i.key]));

  const addDoc = (pageId: number, sectionIndex: number | null, text: string, incidentKey: string | null) => {
    const tf = new Map<string, number>();
    for (const t of tokens(text)) tf.set(t, (tf.get(t) ?? 0) + 1);
    if (!tf.size) return;
    docs.push({ pageId, sectionIndex, incidentKey, tf });
    for (const t of tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  };

  for (const p of pages) {
    const incidentKey = incidentByUrl.get(p.url) ?? null;
    if (incidentKey) {
      // One document per incident page: name, facts and all sections together.
      addDoc(p.id, null, [p.title, ...p.intro, ...p.sections.flatMap((s) => [s.heading, ...s.lines])].join(" "), incidentKey);
      continue;
    }
    addDoc(p.id, null, [p.title, ...p.intro].join(" "), null);
    for (const s of p.sections) addDoc(p.id, s.index, [p.title, s.heading, ...s.lines].join(" "), null);
  }

  const N = docs.length;
  const idf = (t: string) => Math.log((N + 1) / ((df.get(t) ?? 0) + 0.5));

  return (query: string): SearchHit | null => {
    const q = [...new Set(tokens(query))];
    if (!q.length) return null;
    const total = q.reduce((sum, t) => sum + idf(t), 0);
    let best: { doc: SearchDoc; score: number; covered: number } | null = null;
    for (const doc of docs) {
      let covered = 0;
      let score = 0;
      for (const t of q) {
        const f = doc.tf.get(t);
        if (!f) continue;
        covered += idf(t);
        score += idf(t) * (1 + Math.log(f));
      }
      if (covered && (!best || score > best.score)) best = { doc, score, covered };
    }
    if (!best || best.covered / total < 0.6 || best.covered < 3) return null;
    const page = pages[best.doc.pageId];
    return {
      page,
      section: best.doc.sectionIndex === null ? null : page.sections[best.doc.sectionIndex],
      incidentKey: best.doc.incidentKey,
      score: best.score,
    };
  };
}

// -----------------------------------------------------------------------------
// Public entry points
// -----------------------------------------------------------------------------

/** Parse the whole markdown corpus into a knowledge base. Pure and synchronous. */
export function parseKnowledge(markdown: string): KnowledgeBase {
  const pages = parsePages(markdown);
  const { incidents, years } = buildIncidents(pages);
  const counties = new Map<string, string>();
  for (const inc of incidents) for (const c of inc.counties) counties.set(norm(c), c);
  return {
    pages,
    pageByTitle: new Map(pages.map((p) => [p.title, p])),
    incidents,
    incidentByKey: new Map(incidents.map((i) => [i.key, i])),
    years,
    counties: [...counties.values()].sort(),
    search: buildSearch(pages, incidents),
  };
}

let cached: Promise<KnowledgeBase> | null = null;

/**
 * Load (once) and parse the CAL FIRE corpus. The `?raw` suffix makes Vite
 * provide the file's text as a string; the dynamic import keeps it out of the
 * main bundle until the Advisor is opened.
 */
export function loadKnowledge(): Promise<KnowledgeBase> {
  cached ??= import("../cleaned_output.md?raw").then((m) => parseKnowledge(m.default));
  return cached;
}
