import { useState, type ReactNode } from "react";
import { useI18n } from "../lib/i18n";
import { scoreGain, type Readiness, type TaskCategory, type TaskState } from "../lib/readiness";
import Badge from "./Badge";
import Icon, { type IconName } from "./Icon";

const R = 118, SIZE = 280, GAP = 4.5;
const point = (deg: number) => { const a = ((deg - 90) * Math.PI) / 180; return `${(SIZE / 2 + R * Math.cos(a)).toFixed(2)} ${(SIZE / 2 + R * Math.sin(a)).toFixed(2)}`; };
const arc = (from: number, to: number) => `M${point(from)}A${R} ${R} 0 ${to - from > 180 ? 1 : 0} 1 ${point(to)}`;
/** Ember to green as a part fills up. Always shown next to its percentage. */
export const heat = (pct: number) => (pct < 50 ? `color-mix(in oklab, var(--orange), var(--amber) ${pct * 2}%)` : `color-mix(in oklab, var(--amber), var(--green) ${(pct - 50) * 2}%)`);

type Props = { readiness: Readiness; score: number; icons: Record<TaskCategory, IconName>; /** The button that completes or opens a task. */ action: (task: TaskState) => ReactNode };

/**
 * The household's score as one ring, split by category. Each segment's length is that
 * category's share of the points and its fill is how much of it is done. Picking a segment
 * (or its row) shows what counts toward it and the best next step.
 */
export default function ReadinessRing({ readiness, score, icons, action }: Props) {
  const { t, time } = useI18n();
  const { categories, total } = readiness;
  // Start on the category with the single most valuable unfinished task.
  const [picked, setPicked] = useState<TaskCategory>(readiness.next[0]?.category ?? categories[0].category);
  const current = categories.find((c) => c.category === picked) ?? categories[0];
  const tasks = readiness.applicable.filter((x) => x.category === current.category).sort((a, b) => Number(a.done) - Number(b.done) || b.points - a.points);
  const next = tasks.find((x) => !x.done);
  let turn = 0;
  const segments = categories.map((c) => { const sweep = (c.points / total) * 360, from = turn + GAP / 2, to = turn + sweep - GAP / 2; turn += sweep; return { ...c, from, to }; });

  return <div className="rr">
    <div className="rr-ring">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">{segments.map((s) => <g key={s.category} className={s.category === current.category ? "on" : ""} onClick={() => setPicked(s.category)}>
        <path className="rr-track" d={arc(s.from, s.to)}/>
        <path className="rr-value" d={arc(s.from, s.to)} pathLength={100} style={{ stroke: heat(s.pct), strokeDashoffset: 100 - s.pct }}/>
        <path className="rr-hit" d={arc(s.from, s.to)}><title>{`${t(s.category)}: ${s.pct}%`}</title></path>
      </g>)}</svg>
      <div className="rr-center"><strong>{score}</strong><span>{t("out of 100")}</span><Badge tone={readiness.band.tone}>{t(readiness.band.label)}</Badge></div>
    </div>

    <div className="rr-side">
      <h2>{t("Your readiness score")}</h2>
      <div className="rr-list" role="group" aria-label={t("Score by category")}>{categories.map((c) => <button key={c.category} type="button" aria-pressed={c.category === current.category} onClick={() => setPicked(c.category)}>
        <Icon name={icons[c.category]} size={17}/><span>{t(c.category)}</span><i aria-hidden="true"><i style={{ width: `${c.pct}%`, background: heat(c.pct) }}/></i><b>{c.pct}%</b>
      </button>)}</div>
    </div>

    <div className="rr-detail" key={current.category} aria-live="polite">
      <h3>{t(current.category)}</h3>
      <p>{t("{done} of {total} tasks done", { done: current.done, total: current.total })}</p>
      <ul>{tasks.map((x) => <li key={x.id} className={x.done ? "done" : ""}><Icon name={x.done ? "check" : "arrow"} size={15}/><span>{t(x.title)}<span className="sr-only"> ({t(x.done ? "Done" : "Not done")})</span></span></li>)}</ul>
      {next ? <div className="rr-next"><small>{t("Best next step")} · {time(next.time)}</small><b>{t(next.title)} <em>+{scoreGain(readiness, next)}</em></b>{action(next)}</div>
        : <p className="rr-clear"><Icon name="check"/>{t("Everything here is done.")}</p>}
    </div>
  </div>;
}
