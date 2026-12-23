import { LANGUAGES, useI18n, type Lang } from "../lib/i18n";
import Icon from "./Icon";

// Interface language picker. Each option is written in its own language so people can find theirs.
export default function LanguageSelect({ variant = "compact" }: { variant?: "compact" | "full" }) {
  const { lang, setLang, t } = useI18n();
  if (variant === "full") return <div className="lang-grid" role="radiogroup" aria-label={t("Language")}>
    {LANGUAGES.map((l) => <button key={l.code} type="button" role="radio" aria-checked={lang === l.code} className={lang === l.code ? "active" : ""} onClick={() => setLang(l.code)}>
      <b lang={l.htmlLang} dir="auto" translate="no">{l.label}</b><small>{l.english}</small>{lang === l.code && <Icon name="check" size={14}/>}
    </button>)}
  </div>;
  const current = LANGUAGES.find((l) => l.code === lang);
  return <label className="lang-select" title={t("Language")}>
    <Icon name="globe" size={16}/>
    <span className="lang-code" aria-hidden="true">{(current?.code ?? lang).split("-")[0].toUpperCase()}</span>
    <select value={lang} aria-label={t("Language")} onChange={(e) => setLang(e.target.value as Lang)}>
      {LANGUAGES.map((l) => <option key={l.code} value={l.code} lang={l.htmlLang} translate="no">{l.label}</option>)}
    </select>
  </label>;
}
