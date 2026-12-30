// Interface language: English plus the languages most spoken in California households,
// including every language Cal OES publishes emergency guidance in.
//
// Two layers of translation:
//   1. Dictionaries (./translations), keyed by the English text itself, so
//      components stay readable (`t("Mark done")`). Placeholders in braces are filled from
//      `vars`: `t("{done} of {total} tasks done", { done: 3, total: 9 })`. These cover the
//      menus and key safety messages and work offline in every language. Each language has a
//      small core (./translations/<lang>.ts, always loaded) and a full interface file
//      (./translations/more/lang-<lang>.json), loaded only when that language is chosen and
//      kept by the service worker for offline use. The core wins where both have a string.
//   2. Automatic translation (./autoTranslate.ts + ./machineTranslate.ts) for everything else
//      on the page: Advisor answers, games, forms, maps. It runs on-device where the browser
//      supports it, otherwise through the `translate` server function, and leaves the
//      English in place when neither is available.
//
// The choice is a per-device convenience (localStorage), defaulting to the browser's language.

import { Children, Fragment, createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { deviceKey } from "./deviceStorage";
import { setAutoTranslate } from "./autoTranslate";
import { cachedTranslation, prepareLanguage, providerFor, translateFromEnglish, translateToEnglish, type MtCodes, type MtProvider } from "./machineTranslate";
import es from "./translations/es";
import zh from "./translations/zh";
import zhHant from "./translations/zh-Hant";
import vi from "./translations/vi";
import tl from "./translations/tl";
import ko from "./translations/ko";
import hy from "./translations/hy";
import fa from "./translations/fa";
import ru from "./translations/ru";
import ja from "./translations/ja";
import ar from "./translations/ar";
import pa from "./translations/pa";
import hi from "./translations/hi";
import km from "./translations/km";
import hmn from "./translations/hmn";
import uk from "./translations/uk";
import th from "./translations/th";
import lo from "./translations/lo";

export type Lang = "en" | "es" | "zh" | "zh-Hant" | "vi" | "tl" | "ko" | "hy" | "fa" | "ru" | "ja" | "ar" | "pa" | "hi" | "km" | "hmn" | "uk" | "th" | "lo";

export type LanguageInfo = {
  code: Lang;
  /** The language's name in itself, so people can find theirs. */
  label: string;
  /** The language's name in English, shown under `label` in Settings. */
  english: string;
  htmlLang: string;
  /** Locale for dates and numbers. */
  locale: string;
  dir: "ltr" | "rtl";
  /** Codes for automatic translation. */
  mt: MtCodes;
};

const L = (code: Lang, label: string, english: string, htmlLang: string, locale: string, device: string, server: string, dir: "ltr" | "rtl" = "ltr"): LanguageInfo =>
  ({ code, label, english, htmlLang, locale, dir, mt: { device, server } });

// Ordered roughly by how many Californians speak each language at home.
export const LANGUAGES: LanguageInfo[] = [
  L("en", "English", "English", "en", "en-US", "en", "en"),
  L("es", "Español", "Spanish", "es", "es-US", "es", "es"),
  L("zh", "简体中文", "Chinese (Simplified)", "zh-Hans", "zh-CN", "zh", "zh-CN"),
  L("zh-Hant", "繁體中文", "Chinese (Traditional)", "zh-Hant", "zh-TW", "zh-Hant", "zh-TW"),
  L("tl", "Tagalog", "Tagalog (Filipino)", "tl", "fil-PH", "fil", "tl"),
  L("vi", "Tiếng Việt", "Vietnamese", "vi", "vi-VN", "vi", "vi"),
  L("ko", "한국어", "Korean", "ko", "ko-KR", "ko", "ko"),
  L("hy", "Հայերեն", "Armenian", "hy", "hy-AM", "hy", "hy"),
  L("fa", "فارسی", "Persian (Farsi)", "fa", "fa-IR", "fa", "fa", "rtl"),
  L("ru", "Русский", "Russian", "ru", "ru-RU", "ru", "ru"),
  L("ja", "日本語", "Japanese", "ja", "ja-JP", "ja", "ja"),
  L("ar", "العربية", "Arabic", "ar", "ar", "ar", "ar", "rtl"),
  L("pa", "ਪੰਜਾਬੀ", "Punjabi", "pa", "pa-IN", "pa", "pa"),
  L("hi", "हिन्दी", "Hindi", "hi", "hi-IN", "hi", "hi"),
  L("km", "ខ្មែរ", "Khmer (Cambodian)", "km", "km-KH", "km", "km"),
  L("hmn", "Hmoob", "Hmong", "hmn", "en-US", "hmn", "hmn"),
  L("uk", "Українська", "Ukrainian", "uk", "uk-UA", "uk", "uk"),
  L("th", "ไทย", "Thai", "th", "th-TH", "th", "th"),
  L("lo", "ລາວ", "Lao", "lo", "lo-LA", "lo", "lo"),
];

const CORE: Record<Lang, Record<string, string>> = { en: {}, es, zh, "zh-Hant": zhHant, vi, tl, ko, hy, fa, ru, ja, ar, pa, hi, km, hmn, uk, th, lo };
/** Core plus, once loaded, the full interface file. */
const DICTIONARIES: Record<Lang, Record<string, string>> = { ...CORE };
const FULL = import.meta.glob<Record<string, string>>("./translations/more/lang-*.json", { import: "default" });
const loaded = new Map<Lang, Promise<void>>([["en", Promise.resolve()]]);
/** Loads a language's full interface file (once). Never fails: the core still works. */
export function loadLanguage(lang: Lang): Promise<void> {
  let p = loaded.get(lang);
  if (!p) {
    const load = FULL[`./translations/more/lang-${lang}.json`];
    p = load ? load().then((full) => { DICTIONARIES[lang] = { ...full, ...CORE[lang] }; }, () => { loaded.delete(lang); }) : Promise.resolve();
    loaded.set(lang, p);
  }
  return p;
}
const STORAGE_KEY = deviceKey("lang");

/** Locale for dates and numbers in the current language; kept in step by the provider. */
export let activeLocale = "en-US";

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (LANGUAGES.some((l) => l.code === saved)) return saved as Lang;
  } catch { /* storage unavailable */ }
  const browser = typeof navigator !== "undefined" ? navigator.languages ?? [navigator.language] : [];
  for (const l of browser) {
    const tag = l.toLowerCase();
    const base = tag.split("-")[0];
    if (base === "fil") return "tl";
    if (base === "zh") return /hant|tw|hk|mo/.test(tag) ? "zh-Hant" : "zh";
    if (base === "pes" || base === "prs") return "fa";
    if (LANGUAGES.some((x) => x.code === base)) return base as Lang;
  }
  return "en";
}

type Vars = Record<string, string | number>;
const fill = (text: string, vars?: Vars) => (vars ? text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : text);

const reported = new Set<string>();
/** Strings `t()` has already put into the current language, so the page translator skips them. */
const produced = new Set<string>();
function lookup(lang: Lang, text: string) {
  if (lang === "en") return text;
  const hit = DICTIONARIES[lang][text];
  if (hit !== undefined) return hit;
  // A machine translation fetched earlier; the page translator handles the rest.
  const machine = cachedTranslation(text, LANGUAGES.find((l) => l.code === lang)!.mt);
  if (machine !== undefined) return machine;
  // In development, list each untranslated string once so coverage can be extended.
  if (import.meta.env.DEV && !reported.has(`${lang}:${text}`)) { reported.add(`${lang}:${text}`); console.debug(`[i18n] missing ${lang}:`, JSON.stringify(text)); }
  return text;
}

export type I18n = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  locale: string;
  dir: "ltr" | "rtl";
  /** How text without a hand-written translation is translated; "checking" until known. */
  machine: MtProvider | "checking";
  /** Translate text the person typed (e.g. an Advisor question) into English. */
  toEnglish: (text: string) => Promise<string>;
  /** Translate English text, then fill {placeholders}. */
  t: (text: string, vars?: Vars) => string;
  /** Count-aware: picks the English singular or plural key, then translates with {n} filled. */
  tn: (n: number, one: string, many: string, vars?: Vars) => string;
  /** Translate a whole sentence, filling {placeholders} with elements (e.g. bold text), so
   *  word order and punctuation stay correct in every language. */
  rich: (text: string, parts: Record<string, ReactNode>) => ReactNode;
  /** A task's effort label ("15 min", "3 hr") in the current language. */
  time: (text: string) => string;
  /** A rough total effort: "about 45 min", "about 2 hours". */
  effort: (minutes: number) => string;
  /** Short month name for a 0-based month. */
  month: (m: number) => string;
};

const I18nContext = createContext<I18n | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  // Bumped when a language's full file arrives, so everything re-renders with it.
  const [full, setFull] = useState<Lang | null>(null);
  useEffect(() => {
    let live = true;
    void loadLanguage(lang).then(() => { if (live) setFull(lang); });
    return () => { live = false; };
  }, [lang]);
  const ready = full === lang || lang === "en";
  const setLang = useCallback((next: Lang) => {
    // Called from a click, which lets the browser start downloading an on-device language pack.
    prepareLanguage(LANGUAGES.find((l) => l.code === next)!.mt);
    setLangState(next);
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* storage unavailable */ }
  }, []);
  const meta = LANGUAGES.find((l) => l.code === lang)!;
  activeLocale = meta.locale;
  const [machine, setMachine] = useState<MtProvider | "checking">("checking");

  useEffect(() => {
    document.documentElement.lang = meta.htmlLang;
    document.documentElement.dir = meta.dir;
  }, [meta.htmlLang, meta.dir]);

  // Translate the rest of the page: anything not passed through `t()`.
  useEffect(() => {
    produced.clear();
    if (lang === "en") { setAutoTranslate(null); setMachine("none"); return; }
    // Wait for the full file, so text it covers isn't sent for machine translation meanwhile.
    if (!ready) return;
    let live = true;
    const dict = DICTIONARIES[lang];
    const values = new Set(Object.values(dict));
    setMachine("checking");
    providerFor(meta.mt).then((p) => { if (live) setMachine(p); });
    setAutoTranslate({
      dictionary: (text) => dict[text],
      isTranslated: (text) => values.has(text) || produced.has(text),
      cached: (text) => cachedTranslation(text, meta.mt),
      machine: (text) => translateFromEnglish(text, meta.mt),
    });
    return () => { live = false; };
  }, [lang, meta.mt, ready]);

  const value = useMemo<I18n>(() => {
    const t = (text: string, vars?: Vars) => {
      const out = fill(lookup(lang, text), vars);
      // Only actual translations: English that fell through is left for the page translator.
      if (lang !== "en" && out !== fill(text, vars) && produced.size < 5000) produced.add(out);
      return out;
    };
    const tn = (n: number, one: string, many: string, vars?: Vars) => t(n === 1 ? one : many, { n, ...vars });
    return {
      lang, setLang, locale: meta.locale, dir: meta.dir, machine, t, tn,
      toEnglish: (text) => translateToEnglish(text, meta.mt),
      rich: (text, parts) => lookup(lang, text).split(/\{(\w+)\}/).map((piece, i) => (i % 2 ? <Fragment key={i}>{parts[piece] ?? `{${piece}}`}</Fragment> : piece)),
      time: (text) => {
        const m = /^([\d.]+)\s*(min|hr)$/.exec(text.trim());
        return m ? t(m[2] === "hr" ? "{n} hr" : "{n} min", { n: m[1] }) : t(text);
      },
      effort: (minutes) => {
        if (minutes < 60) return t("about {n} min", { n: Math.max(5, Math.round(minutes / 5) * 5) });
        const h = Math.round((minutes / 60) * 2) / 2;
        return tn(h, "about {n} hour", "about {n} hours");
      },
      month: (m) => new Date(2000, m, 1).toLocaleDateString(meta.locale, { month: "short" }),
    };
  }, [lang, setLang, meta, machine, ready]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside LanguageProvider");
  return value;
}

/** Translates the plain-text parts of a children list, leaving elements and numbers alone. */
export function useTranslatedChildren(children: ReactNode): ReactNode {
  const { t } = useI18n();
  // Children.map keys each item, so mixed text and icons don't trigger key warnings.
  return Children.map(children, (c) => (typeof c === "string" && c.trim() ? c.replace(c.trim(), t(c.trim())) : c));
}
