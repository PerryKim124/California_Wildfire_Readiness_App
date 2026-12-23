import { useEffect, useState } from "react";
import Icon from "../components/Icon";
import ScoreRing from "../components/ScoreRing";
import { useI18n } from "../lib/i18n";
import { prefersReducedMotion } from "../lib/theme";

const EXAMPLE = { before: 24, after: 86 };
const CHANGES: [string, string, string][] = [
  ["Dry brush against the walls", "First 5 feet cleared", "shield"],
  ["Leaves in the gutters", "Gutters and roof clean", "home"],
  ["Nothing packed", "Go-bag by the door", "box"],
  ["One way out", "Two ways out, practiced", "route"],
];

/** One house, two states: the toggle clears the brush, packs the bag, and lights the road out. */
export default function HomeStory() {
  const { t } = useI18n();
  const [prepared, setPrepared] = useState(false);
  const [score, setScore] = useState(EXAMPLE.before);
  useEffect(() => {
    const goal = prepared ? EXAMPLE.after : EXAMPLE.before;
    if (prefersReducedMotion()) { setScore(goal); return; }
    const timer = window.setInterval(() => setScore((s) => { if (s === goal) window.clearInterval(timer); return s + Math.sign(goal - s) * Math.min(3, Math.abs(goal - s)); }), 32);
    return () => window.clearInterval(timer);
  }, [prepared]);

  const brush = (x: number, y: number, s: number, key: number) => <g key={key} className="hs-brush" style={{ transitionDelay: `${key * 55}ms` }}><path transform={`translate(${x} ${y}) scale(${s})`} d="M0 0C-6-14-22-20-26-34M0 0C-2-18-10-30-8-48M0 0C3-18 8-30 5-50M0 0C6-14 20-22 24-36M0 0C-10-6-28-8-36-18M0 0C10-6 26-8 34-20"/></g>;
  const tree = (x: number, y: number, s: number) => <g transform={`translate(${x} ${y}) scale(${s})`}><path className="hs-trunk" d="M-5 0h10v-34H-5Z"/><path className="hs-tree" d="M0-190 26-134H14L40-86H24L54-28H-54L-24-86H-40L-14-134H-26Z"/></g>;

  return <div className={`home-story ${prepared ? "is-prepared" : ""}`}>
    <div className="hs-switch" role="radiogroup" aria-label={t("Compare the same home")}>
      <span className="hs-thumb" aria-hidden="true"/>
      {([[false, "Unprepared"], [true, "Prepared"]] as const).map(([v, label]) => <button key={label} type="button" role="radio" aria-checked={prepared === v} tabIndex={prepared === v ? 0 : -1} onClick={() => setPrepared(v)}
        onKeyDown={(e) => { if (/^Arrow/.test(e.key)) { e.preventDefault(); setPrepared(!v); ((v ? e.currentTarget.previousElementSibling : e.currentTarget.nextElementSibling) as HTMLElement | null)?.focus(); } }}>{t(label)}</button>)}
    </div>

    <figure className="hs-stage">
      <svg viewBox="0 0 1200 560" preserveAspectRatio="xMidYMax slice" role="img" aria-label={t(prepared ? "A home with cleared ground, a packed go-bag by the door, and a lit evacuation route" : "A home with dry brush against its walls and no evacuation route")}>
        <defs>
          <linearGradient id="hs-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="hs-sky-a"/><stop offset="1" className="hs-sky-b"/></linearGradient>
          <linearGradient id="hs-calm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="hs-calm-a"/><stop offset="1" className="hs-calm-b"/></linearGradient>
        </defs>
        <rect width="1200" height="560" fill="url(#hs-sky)"/><rect className="hs-calm" width="1200" height="560" fill="url(#hs-calm)"/>
        <g className="hs-smoke"><ellipse cx="1010" cy="120" rx="250" ry="74"/><ellipse cx="860" cy="70" rx="260" ry="52"/><ellipse cx="1130" cy="190" rx="190" ry="60"/></g>
        <path className="hs-far" d="M0 330C150 240 280 300 420 262S690 190 850 250 1080 200 1200 232V560H0Z"/>
        <path className="hs-mid" d="M0 392C200 330 360 382 560 352S960 330 1200 366V560H0Z"/>
        {tree(1020, 412, 0.9)}{tree(1110, 430, 1.15)}{tree(80, 420, 1.05)}
        <path className="hs-ground" d="M0 428C260 402 520 416 760 410S1080 418 1200 408V560H0Z"/>
        {/* cleared ring: gravel in the first five feet */}
        <ellipse className="hs-gravel" cx="560" cy="450" rx="290" ry="32"/>
        <path className="hs-road" d="M720 456C840 470 900 500 1010 512S1160 520 1210 522"/><path className="hs-road two" d="M720 456C640 500 480 520 300 528S60 536-10 540"/>
        <path className="hs-route" pathLength={1} d="M720 456C840 470 900 500 1010 512S1160 520 1210 522"/><path className="hs-route two" pathLength={1} d="M720 456C640 500 480 520 300 528S60 536-10 540"/>
        <g className="hs-house">
          <path className="hs-wall" d="M400 300H690V446H400Z"/><path className="hs-wall side" d="M690 330H800V446H690Z"/>
          <path className="hs-roof" d="M372 306 470 206H630L718 306Z"/><path className="hs-roof side" d="M690 334 712 288H796L826 334Z"/>
          <path className="hs-chimney" d="M604 178h30v52h-30Z"/><path className="hs-gutter" d="M372 306H718"/>
          <rect className="hs-window" x="430" y="336" width="62" height="54" rx="3"/><rect className="hs-window" x="606" y="336" width="52" height="54" rx="3"/><path className="hs-pane" d="M461 336v54M430 363h62M632 336v54M606 363h52"/>
          <rect className="hs-door" x="526" y="352" width="52" height="94" rx="3"/><circle className="hs-knob" cx="568" cy="402" r="3.500"/>
          <rect className="hs-garage" x="712" y="366" width="66" height="80" rx="2"/><path className="hs-pane" d="M712 386h66M712 406h66M712 426h66"/>
        </g>
        <g className="hs-leaves">{[392, 430, 466, 508, 552, 590, 634, 676, 704].map((x, i) => <path key={x} transform={`translate(${x} ${300 - (i % 3) * 3}) rotate(${i * 41})`} d="M-9 0Q0-7 9 0 0 7-9 0Z"/>)}</g>
        {([[396, 450, 1.1], [430, 454, 0.9], [476, 452, 1.15], [512, 456, 0.8], [608, 454, 1], [646, 450, 1.2], [690, 454, 0.95], [350, 456, 1.2], [812, 452, 1.1], [846, 456, 0.9], [300, 462, 1], [900, 462, 1]] as const).map(([x, y, s], i) => brush(x, y, s, i))}
        <g className="hs-bag"><path d="M596 410q0-14 13-14t13 14" fill="none"/><rect x="586" y="408" width="46" height="38" rx="7"/><path className="hs-bag-x" d="M609 418v18M600 427h18"/></g>
      </svg>
      <figcaption><ScoreRing score={score} compact/><span><b>{t("Example score")}</b>{t("Yours comes from your own household.")}</span></figcaption>
    </figure>

    <ul className="hs-list" aria-live="polite">{CHANGES.map(([before, after, icon], i) => <li key={after} style={{ transitionDelay: `${i * 90}ms` }}><Icon name={prepared ? (icon as "shield") : "close"} size={18}/><span>{t(prepared ? after : before)}</span></li>)}</ul>
  </div>;
}
