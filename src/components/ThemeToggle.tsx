import { useRef } from "react";
import { useI18n } from "../lib/i18n";
import { toggleTheme, useTheme } from "../lib/theme";

/** Day/Night switch: a sun whose rays draw in as it becomes a glowing ember. */
export default function ThemeToggle() {
  const theme = useTheme();
  const { t } = useI18n();
  const ref = useRef<HTMLButtonElement>(null);
  const night = theme === "night";
  return <button ref={ref} type="button" className={`theme-toggle ${night ? "is-night" : ""}`} role="switch" aria-checked={night} aria-label={t("Night theme")} title={t(night ? "Switch to day" : "Switch to night")} onClick={() => toggleTheme(ref.current)}>
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <g className="tt-rays"><path d="M12 2v2.600M12 19.400V22M2 12h2.600M19.400 12H22M4.900 4.900l1.900 1.900M17.200 17.200l1.900 1.900M4.900 19.100l1.900-1.900M17.200 6.800l1.900-1.900"/></g>
      <circle className="tt-sun" cx="12" cy="12" r="4.4"/>
      <path className="tt-ember" d="M12 20.5c3.9 0 6.6-2.7 6.6-6.3 0-4.3-3.6-6.8-5.5-10.7-.8 3.6-4.8 5.3-4.8 8.8-.9-.7-1.6-1.6-1.8-2.6-.7 1.3-1.1 2.8-1.1 4.5 0 3.600 2.700 6.300 6.600 6.300Z"/>
    </svg>
  </button>;
}
