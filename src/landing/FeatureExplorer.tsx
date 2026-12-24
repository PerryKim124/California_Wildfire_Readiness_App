import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Icon, { type IconName } from "../components/Icon";
import ScoreRing from "../components/ScoreRing";
import { useI18n } from "../lib/i18n";
import { useLiveCounts } from "./LiveNow";

type Feature = { id: string; icon: IconName; tab: string; title: string; copy: string; points: string[]; path: string; open: string };

const FEATURES: Feature[] = [
  { id: "score", icon: "chart", tab: "Readiness score", title: "Know where your household stands", copy: "A score from 0 to 100 across evacuation, communication, supplies, transportation, pets, home protection and your household itself, with the next tasks ranked by how much they help.", points: ["Tasks ranked by impact, with time estimates", "Your score rises as you finish each one", "Progress history so you can see it improve"], path: "/dashboard", open: "Open the dashboard" },
  { id: "routes", icon: "route", tab: "Evacuation routes", title: "Two ways out, planned before you need them", copy: "Pick destinations in different directions and ReadyCA plans a primary and a backup route to each, checked against live fire detections.", points: ["A backup route that avoids the first where it can", "A household meeting point", "A printable route sheet for the car"], path: "/evacuation", open: "Plan a route" },
  { id: "live", icon: "flame", tab: "Live fire & air", title: "What's happening near home, right now", copy: "NASA satellite fire detections, CAL FIRE's named incidents with containment, and smoke and air quality, all measured from your home and your alert radius.", points: ["Fire detections from the last 24 hours", "Named fires with acres and containment", "Air quality with advice for sensitive people"], path: "/wildfire-risk", open: "See the live map" },
  { id: "care", icon: "users", tab: "Caregivers & check-ins", title: "Keep the people who help you in the loop", copy: "Name an emergency caregiver for anyone in your household. They can get an email if fire is detected near home, and one tap tells everyone you're safe.", points: ["Optional fire alerts to a caregiver", "\u201cWe're safe\u201d check-ins by email", "Never includes medical notes or your address"], path: "/accessibility", open: "Set up a caregiver" },
  { id: "access", icon: "access", tab: "Accessibility", title: "A plan that fits every ability", copy: "Plan for the extra time and help some people need: mobility, vision and hearing, oxygen and powered medical devices, and the medications that must come along.", points: ["Evacuation timing per person", "Medical equipment and backup power", "Alerts by sound, light, vibration and speech"], path: "/accessibility", open: "Plan for access needs" },
  { id: "learn", icon: "spark", tab: "Learn & practice", title: "Practice the hard decisions first", copy: "Ask the readiness advisor questions answered from CAL FIRE's guidance, and practice evacuation decisions in a short game where a wrong answer costs nothing.", points: ["Answers grounded in CAL FIRE guidance", "Knows your own plan", "Scenario practice and a go-bag challenge"], path: "/advisor", open: "Ask the advisor" },
];

/** Small illustrations of each feature. Example values are labeled as examples. */
function Preview({ id }: { id: string }) {
  const { t, tn } = useI18n();
  const live = useLiveCounts();
  const n = (c: number | string) => (typeof c === "number" ? c : "–");
  const tag = <span className="fx-tag">{t("Example")}</span>;
  const views: Record<string, ReactNode> = {
    score: <><div className="fx-score">{tag}<ScoreRing score={62} compact/><div><b>{t("Getting there")}</b><small>{t("3 tasks to the next level")}</small></div></div>
      <ul className="fx-bars">{([["Evacuation", 80], ["Communication", 55], ["Supplies", 70], ["Pets", 30]] as const).map(([l, v]) => <li key={l}><span>{t(l)}</span><i><i style={{ width: `${v}%` }}/></i><b>{v}%</b></li>)}</ul></>,
    routes: <svg className="fx-map" viewBox="0 0 320 180" role="img" aria-label={t("Example map with a primary and a backup route")}>
      <path className="fx-c" d="M0 40C80 20 120 70 200 50S300 30 320 45M0 120C70 100 140 150 220 120S300 110 320 125"/>
      <path className="fx-r2" d="M40 140C80 170 170 165 220 130S280 60 280 40"/><path className="fx-r1" d="M40 140C70 100 120 110 160 80S250 50 280 40"/>
      <circle className="fx-home" cx="40" cy="140" r="9"/><circle className="fx-dest" cx="280" cy="40" r="9"/>
      <text x="56" y="160">{t("Home")}</text><text x="210" y="28">{t("Destination")}</text><text className="fx-ex" x="8" y="16">{t("Example")}</text></svg>,
    live: <div className="fx-live"><span className="fx-tag live">{t("Live")}</span>
      <div><Icon name="flame"/><b>{n(live.detections)}</b><small>{t("satellite detections in California, last 24 h")}</small></div>
      <div><Icon name="shield"/><b>{n(live.incidents)}</b><small>{t("active CAL FIRE incidents")}</small></div>
      <div><Icon name="wind"/><b>{t("AQI")}</b><small>{t("air quality at your home, once you set your location")}</small></div></div>,
    care: <div className="fx-mail">{tag}<small>{t("To: Maria · From: ReadyCA")}</small><b>{t("Rose checked in: We're safe")}</b><p>{t("Rose checked in on ReadyCA at 4:12 PM: \u201cWe're safe.\u201d")}</p><span className="fx-pill"><Icon name="check" size={14}/>{t("Sent to 3 people")}</span></div>,
    access: <div className="fx-time">{tag}<b>{t("Time to leave: about 50 min")}</b><div className="fx-seg"><i style={{ flex: 15 }}>{t("15 min base")}</i><i className="x" style={{ flex: 20 }}>{t("+20 wheelchair")}</i><i className="x" style={{ flex: 15 }}>{t("+15 oxygen")}</i></div><small>{t("Start when a Warning is issued, not an Order.")}</small></div>,
    learn: <div className="fx-chat">{tag}<p className="q">{t("How far should my shed be from my house?")}</p><p className="a">{t("CAL FIRE's defensible space guidance asks you to keep the first 5 feet around your home ember-resistant…")}</p></div>,
  };
  void tn;
  return <div className="fx-preview" aria-hidden={id === "routes" ? undefined : "true"}>{views[id]}</div>;
}

/** "What ReadyCA does": a tab per feature, each opening the real page in the sample household. */
export default function FeatureExplorer({ onOpen }: { onOpen: (path: string) => void }) {
  const { t } = useI18n();
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const f = FEATURES[active];
  const key = (e: KeyboardEvent) => {
    const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
    const jump = e.key === "Home" ? 0 : e.key === "End" ? FEATURES.length - 1 : null;
    if (!step && jump === null) return;
    e.preventDefault();
    const next = jump ?? (active + step + FEATURES.length) % FEATURES.length;
    setActive(next); tabs.current[next]?.focus();
  };
  return <div className="fx">
    <div className="fx-tabs" role="tablist" aria-label={t("ReadyCA features")} aria-orientation="vertical" onKeyDown={key}>
      {FEATURES.map((x, i) => <button key={x.id} ref={(el) => { tabs.current[i] = el; }} type="button" role="tab" id={`fx-tab-${x.id}`} aria-controls="fx-panel" aria-selected={i === active} tabIndex={i === active ? 0 : -1} onClick={() => setActive(i)}>
        <span className="fx-icon"><Icon name={x.icon}/></span><span>{t(x.tab)}</span><Icon name="chevron" size={14}/>
      </button>)}
    </div>
    <div className="fx-panel" id="fx-panel" role="tabpanel" aria-labelledby={`fx-tab-${f.id}`} key={f.id}>
      <div className="fx-text">
        <h3>{t(f.title)}</h3>
        <p>{t(f.copy)}</p>
        <ul>{f.points.map((p) => <li key={p}><Icon name="check" size={16}/>{t(p)}</li>)}</ul>
        <button type="button" className="cta solid" onClick={() => onOpen(f.path)}>{t(f.open)}<Icon name="arrow"/></button>
        <small className="fx-note">{t("Opens with a sample household. Nothing to sign up for.")}</small>
      </div>
      <Preview id={f.id}/>
    </div>
  </div>;
}
