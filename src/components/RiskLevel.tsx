import type { CSSProperties } from "react";
import { useI18n } from "../lib/i18n";
import Icon, { type IconName } from "./Icon";

export type Level = "low" | "moderate" | "high" | "extreme";
const LEVELS: Record<Level, { word: string; icon: IconName }> = {
  low: { word: "Low", icon: "shield" },
  moderate: { word: "Moderate", icon: "sun" },
  high: { word: "High", icon: "flame" },
  extreme: { word: "Extreme", icon: "bell" },
};

/** One look per risk level everywhere: its own icon, word and color, plus how many of four steps are filled. */
export default function RiskLevel({ level }: { level: Level }) {
  const { t } = useI18n();
  const step = Object.keys(LEVELS).indexOf(level) + 1;
  return <div className="risk-level" style={{ "--risk": `var(--risk-${level})` } as CSSProperties}>
    <span><Icon name={LEVELS[level].icon} size={26}/>{t(LEVELS[level].word)}</span>
    <em aria-hidden="true">{[1, 2, 3, 4].map((n) => <i key={n} className={n <= step ? "on" : ""}/>)}</em>
  </div>;
}
