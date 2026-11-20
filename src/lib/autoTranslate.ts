// Page-wide translation for text that isn't passed through `t()`: Advisor answers, game
// questions, forms, Leaflet map popups and tooltips, and anything added later.
//
// A MutationObserver watches the page. Each English text node (and the placeholder,
// aria-label, title and alt attributes) is looked up in the hand-written dictionary first,
// then in the machine-translation cache, and otherwise sent for machine translation; the
// node's text is replaced in place when the answer arrives.
//
// Working alongside React: only `nodeValue` / attribute values are changed, never the DOM
// structure, so React's references stay valid. When React later writes new text into a node,
// the observer sees a value that isn't our translation and treats it as new English source.
//
// Opt out with the standard `translate="no"` attribute (or the `notranslate` class) on
// anything that must stay as written: names, addresses, what the person typed, language names.

type Rec = { src: string; out: string };
export type AutoTranslateConfig = {
  /** Hand-written translation of an exact English string. */
  dictionary: (text: string) => string | undefined;
  /** Text that is already in the target language (dictionary values, `t()` output). */
  isTranslated: (text: string) => boolean;
  /** Cached machine translation, available synchronously. */
  cached: (text: string) => string | undefined;
  /** Machine translation; resolves to null when unavailable. */
  machine: ((text: string) => Promise<string | null>) | null;
};

const ATTRS = ["placeholder", "aria-label", "title", "alt"];
const SKIP = 'script,style,noscript,textarea,code,pre,[translate="no"],.notranslate,[contenteditable="true"]';
/** Names shown on their own that stay as written. */
const BRANDS = new Set(["ReadyCA", "CAL FIRE", "Cal OES", "Ready.gov", "NASA FIRMS", "The Home Depot"]);
const textRecs = new WeakMap<Text, Rec>();
const attrRecs = new WeakMap<Element, Map<string, Rec>>();

let config: AutoTranslateConfig | null = null;
let generation = 0;
let observer: MutationObserver | null = null;

/** Worth sending for translation: has English words, and isn't a URL, email or acronym. */
function translatable(core: string) {
  if (core.length < 2 || !/[A-Za-z]{2}/.test(core)) return false;
  if (/^(https?:\/\/|www\.)\S+$/i.test(core) || /^\S+@\S+\.\S+$/.test(core)) return false;
  if (/^[A-Z0-9.&·/\-\s]{1,7}$/.test(core)) return false; // FEMA, CAL FIRE, N95, 72-HR
  return !BRANDS.has(core);
}

/** Find a translation for `value`, calling `apply` now (if known) or later (machine). */
function resolve(value: string, apply: (out: string) => void) {
  const cfg = config;
  if (!cfg) return;
  const lead = value.match(/^\s*/)![0];
  const trail = value.slice(lead.length).match(/\s*$/)![0];
  const core = value.slice(lead.length, value.length - trail.length);
  if (!translatable(core) || cfg.isTranslated(core)) return;
  const known = cfg.dictionary(core) ?? cfg.cached(core);
  if (known !== undefined) { if (known !== core) apply(lead + known + trail); return; }
  if (!cfg.machine) return;
  const gen = generation;
  void cfg.machine(core).then((out) => { if (out && gen === generation && out !== core) apply(lead + out + trail); });
}

const skipped = (el: Element | null) => !el || !!el.closest(SKIP);

function translateText(node: Text) {
  const value = node.nodeValue ?? "";
  const rec = textRecs.get(node);
  if (rec && value === rec.out) return; // our own translation
  textRecs.delete(node);
  if (!config || skipped(node.parentElement)) return;
  resolve(value, (out) => {
    if (node.nodeValue !== value) return; // React changed it meanwhile
    // An <option> without a value attribute takes its value from its text, so pin the English
    // value first; otherwise translating the label would change what the <select> reports.
    const parent = node.parentElement;
    if (parent instanceof HTMLOptionElement && !parent.hasAttribute("value")) parent.setAttribute("value", parent.value);
    textRecs.set(node, { src: value, out });
    node.nodeValue = out;
  });
}

function translateAttr(el: Element, name: string) {
  const value = el.getAttribute(name);
  if (value === null) return;
  const recs = attrRecs.get(el);
  const rec = recs?.get(name);
  if (rec && value === rec.out) return;
  recs?.delete(name);
  if (!config || skipped(el)) return;
  resolve(value, (out) => {
    if (el.getAttribute(name) !== value) return;
    let map = attrRecs.get(el);
    if (!map) attrRecs.set(el, (map = new Map()));
    map.set(name, { src: value, out });
    el.setAttribute(name, out);
  });
}

/** Translate everything under `root`. */
function scan(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) return translateText(root as Text);
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    // Skip whole subtrees that opt out, rather than checking every node inside them.
    acceptNode: (n) => n.nodeType === Node.ELEMENT_NODE && ((n as Element).matches(SKIP)) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  if (root.nodeType === Node.ELEMENT_NODE && skipped(root as Element)) return;
  if (root.nodeType === Node.ELEMENT_NODE) for (const a of ATTRS) translateAttr(root as Element, a);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) translateText(n as Text);
    else for (const a of ATTRS) if ((n as Element).hasAttribute(a)) translateAttr(n as Element, a);
  }
}

/** Put the English back under `root` (language switched, or "Show original" chosen). */
function restore(root: Node) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  const visit = (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE) {
      const rec = textRecs.get(n as Text);
      if (rec && n.nodeValue === rec.out) n.nodeValue = rec.src;
      textRecs.delete(n as Text);
    } else if (n.nodeType === Node.ELEMENT_NODE) {
      const recs = attrRecs.get(n as Element);
      recs?.forEach((rec, name) => { if ((n as Element).getAttribute(name) === rec.out) (n as Element).setAttribute(name, rec.src); });
      attrRecs.delete(n as Element);
    }
  };
  visit(root);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) visit(n);
}

function onMutations(list: MutationRecord[]) {
  if (!config) return;
  for (const m of list) {
    if (m.type === "characterData") translateText(m.target as Text);
    else if (m.type === "childList") m.addedNodes.forEach(scan);
    else if (m.type === "attributes" && m.attributeName === "translate") {
      // e.g. an Advisor message switched between "Show original" and the translation.
      const el = m.target as Element;
      if (skipped(el)) restore(el); else scan(el);
    } else if (m.type === "attributes" && m.attributeName) translateAttr(m.target as Element, m.attributeName);
  }
}

/**
 * Start translating the page into a language, switch languages, or stop (`null`, for
 * English). Restores the English source first, so switching never translates a translation.
 */
export function setAutoTranslate(next: AutoTranslateConfig | null, root: HTMLElement = document.body) {
  generation += 1;
  observer?.disconnect();
  observer = null;
  restore(root);
  config = next;
  if (!next) return;
  scan(root);
  observer = new MutationObserver(onMutations);
  observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS, "translate"] });
}
