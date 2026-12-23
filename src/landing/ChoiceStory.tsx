import { useState } from "react";
import Button from "../components/Button";
import Icon from "../components/Icon";
import { SCENARIOS } from "../lib/games";
import { useI18n } from "../lib/i18n";

const SCENARIO = SCENARIOS[0];

/** "Practice your decisions": one real scenario from the game, with the scene reacting. */
export default function ChoiceStory({ onMore }: { onMore: () => void }) {
  const { t } = useI18n();
  const [picked, setPicked] = useState<number | null>(null);
  const right = picked === SCENARIO.correct;
  return <div className={`choice-story ${picked === null ? "" : right ? "right" : "wrong"}`}>
    <div className="choice-sky" aria-hidden="true"><svg viewBox="0 0 1200 420" preserveAspectRatio="xMidYMax slice">
      <g className="choice-smoke"><ellipse cx="900" cy="110" rx="420" ry="90"/><ellipse cx="600" cy="60" rx="480" ry="70"/><ellipse cx="1050" cy="210" rx="340" ry="80"/></g>
      <path className="choice-glow" d="M560 300C760 180 1000 200 1240 150V420H560Z"/>
      <path className="choice-hill" d="M0 310C200 240 380 300 580 262S960 210 1200 240V420H0Z"/><path className="choice-hill near" d="M0 366C240 320 460 372 700 340S1060 330 1200 350V420H0Z"/>
      <g className="choice-car"><path d="M0 0h54l-7-15H15L7-6-2-4Z"/><circle cx="12" cy="1" r="5"/><circle cx="43" cy="1" r="5"/><path className="beam" d="M54-7 110-18V8Z"/></g>
    </svg></div>
    <div className="choice-body">
      <p className="choice-q">{t(SCENARIO.q)}</p>
      <div className="choice-options">{SCENARIO.opts.map((o, i) => <button key={o} type="button" disabled={picked !== null} className={picked === null ? "" : i === SCENARIO.correct ? "correct" : i === picked ? "miss" : "dim"} onClick={() => setPicked(i)}>{t(o)}{picked !== null && i === SCENARIO.correct && <Icon name="check"/>}{picked === i && !right && <Icon name="close"/>}</button>)}</div>
      <div className="choice-result" role="status">{picked !== null && <><p><b>{t(right ? "You're on the road early." : "The smoke closes in.")}</b> {t(SCENARIO.why)}</p><div>{!right && <Button variant="secondary" onClick={() => setPicked(null)}>Choose again</Button>}<Button onClick={onMore}>Practice more decisions</Button></div></>}</div>
    </div>
  </div>;
}
