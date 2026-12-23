import { useI18n } from "../lib/i18n";
import { setFireEffects, useFireEffects } from "../lib/theme";
import Icon from "./Icon";

/** Turns the landing page's live fire on or off. */
export default function FireToggle() {
  const on = useFireEffects();
  const { t } = useI18n();
  return <button type="button" className={`fire-toggle ${on ? "is-on" : ""}`} role="switch" aria-checked={on} aria-label={t("Fire effects")} title={t("Fire effects")} onClick={() => setFireEffects(!on)}>
    <Icon name="flame" size={17}/><span>{t("Fire effects")}</span><i aria-hidden="true"/>
  </button>;
}
