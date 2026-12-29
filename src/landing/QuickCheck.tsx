import { useState } from "react";
import Icon, { type IconName } from "../components/Icon";
import { useI18n } from "../lib/i18n";

// "How ready are you right now?": six yes/no questions drawn from the app's own plan, a gauge
// that fills as you answer, and your biggest gaps with what to do about each. Nothing is saved
// or sent anywhere: it's a taste of the plan, not the plan.
const QUESTIONS: { id: string; q: string; fix: string; points: number; icon: IconName }[] = [
  { id: "alerts", q: "Are you signed up for your county's emergency alerts?", fix: "Sign up for your county's alerts. They're how evacuation warnings reach you.", points: 20, icon: "bell" },
  { id: "routes", q: "Do you know two ways out of your neighborhood?", fix: "Plan a second route. Fire can close the road you always take.", points: 20, icon: "route" },
  { id: "bag", q: "Is a go-bag packed and ready to grab?", fix: "Pack a go-bag with water, medications, masks, chargers and copies of ID.", points: 18, icon: "box" },
  { id: "contact", q: "Do you have an out-of-area contact everyone can call?", fix: "Choose someone out of the area. Long-distance calls often get through when local lines are jammed.", points: 14, icon: "phone" },
  { id: "meet", q: "Has your household agreed on a meeting point?", fix: "Agree on a meeting point, in case you get separated or phones are down.", points: 14, icon: "pin" },
  { id: "space", q: "Is the first 5 feet around your home clear of things that burn?", fix: "Clear the first 5 feet around your home: dry leaves, mulch, firewood and anything else that burns.", points: 14, icon: "home" },
];
const TOTAL = QUESTIONS.reduce((s, q) => s + q.points, 0);

export default function QuickCheck({ onStart }: { onStart: () => void }) {
  const { t } = useI18n();
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const answered = Object.keys(answers).length;
  const score = Math.round((QUESTIONS.reduce((s, q) => s + (answers[q.id] ? q.points : 0), 0) / TOTAL) * 100);
  const gaps = QUESTIONS.filter((q) => answers[q.id] === false).sort((a, b) => b.points - a.points);
  const done = answered === QUESTIONS.length;
  const band = score >= 85 ? "Strong start" : score >= 55 ? "Getting there" : "Lots to gain";
  // The gauge: a 240° arc. Its length grows with the score; its color warms as it falls.
  const R = 80, C = 2 * Math.PI * R, ARC = C * (240 / 360);

  return <div className={`quick-check ${done ? "done" : ""}`}>
    <ol className="qc-list">{QUESTIONS.map((q, i) => {
      const a = answers[q.id];
      return <li key={q.id} className={a === true ? "yes" : a === false ? "no" : ""} style={{ animationDelay: `${i * 60}ms` }}>
        <span className="qc-icon"><Icon name={q.icon} size={18}/></span>
        <p id={`qc-${q.id}`}>{t(q.q)}</p>
        <div className="qc-answer" role="group" aria-labelledby={`qc-${q.id}`}>
          <button type="button" aria-pressed={a === true} onClick={() => setAnswers({ ...answers, [q.id]: true })}><Icon name="check" size={15}/>{t("Yes")}</button>
          <button type="button" aria-pressed={a === false} onClick={() => setAnswers({ ...answers, [q.id]: false })}>{t("Not yet")}</button>
        </div>
      </li>;
    })}</ol>
    <div className="qc-result" aria-live="polite">
      <div className="qc-gauge">
        <svg viewBox="0 0 200 180" aria-hidden="true">
          <circle cx="100" cy="100" r={R} className="qc-track" strokeDasharray={`${ARC} ${C}`} transform="rotate(150 100 100)"/>
          <circle cx="100" cy="100" r={R} className={`qc-fill ${score >= 85 ? "good" : score >= 55 ? "mid" : "low"}`} strokeDasharray={`${(ARC * score) / 100} ${C}`} transform="rotate(150 100 100)"/>
        </svg>
        <div><b>{answered ? `${score}%` : "–"}</b><span>{answered ? t(band) : t("Answer to see your score")}</span></div>
      </div>
      <p className="qc-progress">{t("{done} of {total} answered", { done: answered, total: QUESTIONS.length })}</p>
      {gaps.length > 0 && <div className="qc-gaps"><h3>{t(done ? "Your biggest gaps" : "Gaps so far")}</h3>
        <ul>{gaps.slice(0, 3).map((g) => <li key={g.id}><Icon name={g.icon} size={16}/><span>{t(g.fix)}</span><small>+{Math.round((g.points / TOTAL) * 100)}</small></li>)}</ul></div>}
      {done && !gaps.length && <p className="qc-great"><Icon name="check" size={18}/> {t("You've covered the basics. ReadyCA helps you keep them current and plan for everyone in your home.")}</p>}
      {done && <div className="qc-actions">
        <button type="button" className="cta solid" onClick={onStart}>{t(gaps.length ? "Close these gaps in a free plan" : "Build my full plan")}<Icon name="arrow"/></button>
        <button type="button" className="cta line" onClick={() => setAnswers({})}>{t("Start over")}</button>
      </div>}
      <p className="qc-note">{t("Your answers stay on this page. Nothing is saved or sent.")}</p>
    </div>
  </div>;
}
