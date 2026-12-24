import { useState } from "react";
import { useI18n } from "../lib/i18n";
import Icon, { type IconName } from "./Icon";
import "../styles/guest.css";

const STEPS: { id: string; icon: IconName; title: string; copy: string; page: string }[] = [
  { id: "task", icon: "check", title: "Mark a task done", copy: "Watch the readiness score go up.", page: "Preparedness Plan" },
  { id: "route", icon: "route", title: "Plan an evacuation route", copy: "See two ways out on the map.", page: "Evacuation" },
  { id: "wind", icon: "wind", title: "See fire and wind data together", copy: "A sample of what the app shows.", page: "Wildfire Risk" },
  { id: "game", icon: "game", title: "Practice a decision", copy: "Five quick wildfire questions.", page: "Emergency Decision Game" },
];
const KEY = "readyca-guest-guide";
type Guide = { hidden: boolean; tried: string[] };
const read = (): Guide => {
  try { const g = JSON.parse(sessionStorage.getItem(KEY) ?? "{}"); return { hidden: g.hidden === true, tried: Array.isArray(g.tried) ? g.tried : [] }; } catch { return { hidden: false, tried: [] }; }
};

/** Tells guests they're looking at a sample household, and suggests what to try. Remembered for this tab. */
export default function GuestGuide({ onGo, onSignUp, onReset }: { onGo: (page: string) => void; onSignUp: () => void; onReset: () => void }) {
  const { t } = useI18n();
  const [guide, setGuide] = useState(read);
  const save = (next: Guide) => { setGuide(next); try { sessionStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage unavailable */ } };
  const actions = <div className="guest-actions">
    <button type="button" className="btn btn-primary" onClick={onSignUp}><span>{t("Create a free account")}</span></button>
    <button type="button" className="text-button" onClick={() => save({ ...guide, hidden: !guide.hidden })} aria-expanded={!guide.hidden} aria-controls="guest-steps">{t(guide.hidden ? "Show ideas to try" : "Hide ideas")}</button>
    <button type="button" className="text-button" onClick={() => { onReset(); save({ hidden: false, tried: [] }); }}>{t("Reset sample")}</button>
  </div>;
  return <section className="card guest-guide" aria-label={t("Guest mode")}>
    <div className="guest-head">
      <div><b>{t("You're exploring a sample household")}</b><span>{t("Change anything you like. It lasts until you close this tab.")}</span></div>
      {actions}
    </div>
    <ul id="guest-steps" hidden={guide.hidden}>{STEPS.map((s) => {
      const tried = guide.tried.includes(s.id);
      return <li key={s.id}><button type="button" className={tried ? "tried" : ""} onClick={() => { if (!tried) save({ ...guide, tried: [...guide.tried, s.id] }); onGo(s.page); }}>
        <span className="guest-icon"><Icon name={s.icon} size={18}/></span>
        <span className="guest-text"><b>{t(s.title)}</b><small>{t(s.copy)}</small></span>
        {tried ? <span className="guest-tried">{t("Opened")}</span> : <Icon name="arrow" size={16}/>}
      </button></li>;
    })}</ul>
  </section>;
}
