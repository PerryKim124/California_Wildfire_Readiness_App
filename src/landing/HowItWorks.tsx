import { useState } from "react";
import Icon, { type IconName } from "../components/Icon";
import { useI18n } from "../lib/i18n";

const STEPS: { icon: IconName; title: string; time: string; copy: string; detail: string[] }[] = [
  { icon: "users", title: "Tell us who's home", time: "About 3 minutes", copy: "Your county, the people and pets in your household, your vehicles, and anyone who needs extra help.", detail: ["Skip anything you don't know yet", "Add more later, any time", "Explore with a sample household first if you like"] },
  { icon: "chart", title: "Get your plan", time: "Right away", copy: "ReadyCA scores your readiness and lists the tasks that help most first, from a go-bag to a second way out.", detail: ["Each finished task raises your score", "Plan routes and a meeting point", "Track progress over the season"] },
  { icon: "bell", title: "Stay ready", time: "All year", copy: "Watch live fire activity and air quality near home, keep a caregiver informed, and check in when you leave.", detail: ["Fire and smoke near your home", "Caregiver emails and \u201cWe're safe\u201d check-ins", "A reminder before fire season starts"] },
];

/** Three steps, each expanding to show what's involved. */
export default function HowItWorks({ onStart }: { onStart: () => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(0);
  return <>
    <ol className="steps">{STEPS.map((s, i) => <li key={s.title} className={open === i ? "open" : ""}>
      <button type="button" aria-expanded={open === i} aria-controls={`step-${i}`} onClick={() => setOpen(i)} onMouseEnter={() => setOpen(i)} onFocus={() => setOpen(i)}>
        <span className="step-n" aria-hidden="true">{i + 1}</span>
        <span className="step-icon"><Icon name={s.icon}/></span>
        <b>{t(s.title)}</b>
        <small>{t(s.time)}</small>
        <span className="step-copy">{t(s.copy)}</span>
      </button>
      <ul id={`step-${i}`} hidden={open !== i}>{s.detail.map((d) => <li key={d}><Icon name="check" size={15}/>{t(d)}</li>)}</ul>
    </li>)}</ol>
    <div className="steps-cta"><button type="button" className="cta solid" onClick={onStart}>{t("Start step 1")}<Icon name="arrow"/></button><span>{t("Free · Your plan stays private to your account")}</span></div>
  </>;
}
