import { Suspense, lazy, useEffect, useRef } from "react";
import BrandMark from "../components/BrandMark";

import FireToggle from "../components/FireToggle";
import Icon from "../components/Icon";
import LanguageSelect from "../components/LanguageSelect";
import ThemeToggle from "../components/ThemeToggle";
import { useI18n } from "../lib/i18n";
import { SOURCES } from "../lib/sources";
import { navigate } from "../lib/router";
import { prefersReducedMotion, useFireEffects, useReducedMotion } from "../lib/theme";
import BagStory from "./BagStory";
import ChoiceStory from "./ChoiceStory";
import HomeStory from "./HomeStory";
import RouteStory from "./RouteStory";
import Scene from "./Scene";
import SeasonStory from "./SeasonStory";
import "../styles/landing.css";

// The fire is its own chunk, so the headline and buttons never wait for it.
const FireCanvas = lazy(() => import("./FireCanvas"));

const RESOURCES = SOURCES.filter((s) => s.org !== "Data" && s.org !== "CDPH");
const clamp = (v: number) => Math.min(1, Math.max(0, v));

export default function Landing({ onStart, onSignIn, onExplore }: { onStart: () => void; onSignIn: () => void; onExplore: () => void }) {
  const { t } = useI18n();
  const page = useRef<HTMLDivElement>(null), hero = useRef<HTMLElement>(null), dawn = useRef<HTMLElement>(null);
  const fire = useFireEffects(), calm = useReducedMotion();

  // Scroll position drives the scene: smoke rolls in as the hero leaves, and clears onto morning.
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const root = page.current, end = dawn.current;
      if (!root || !end) return;
      const vh = window.innerHeight, y = window.scrollY, left = end.getBoundingClientRect().top / vh;
      root.style.setProperty("--veil", String(Math.min(clamp((y / vh - 0.12) / 0.42), clamp((left - 0.02) / 0.4)).toFixed(3)));
      root.style.setProperty("--rise", clamp(1 - left).toFixed(3));
      root.classList.toggle("is-morning", y > vh * 0.9);
      root.classList.toggle("is-scrolled", y > vh * 0.5);
    };
    const queue = () => { raf ||= requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("scroll", queue); window.removeEventListener("resize", queue); };
  }, []);

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
    const h = el.querySelector<HTMLElement>("h2");
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  };

  return <div ref={page} className={`lp ${fire ? "" : "fire-off"}`}>
    <Scene/>
    {fire && !calm && <Suspense fallback={null}><FireCanvas hero={hero}/></Suspense>}
    {fire && calm && <div className="ember-still" aria-hidden="true"/>}
    <div className="scene-veil" aria-hidden="true"/>

    <header className="lp-header">
      <button type="button" className="brand" onClick={() => window.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" })} aria-label={t("ReadyCA, back to top")}><BrandMark/><b>ReadyCA</b></button>
      <nav aria-label={t("On this page")}>
        <button type="button" onClick={() => scrollTo("how-it-works")}>{t("How it works")}</button>
        <button type="button" onClick={() => scrollTo("resources")}>{t("Preparedness resources")}</button>
      </nav>
      <div className="lp-tools"><LanguageSelect/><FireToggle/><ThemeToggle/><button type="button" className="lp-signin" onClick={onSignIn}>{t("Sign in")}</button></div>
    </header>

    <main>
      <section ref={hero} className="hero">
        <div className="hero-copy">
          <h1 data-fire-text data-fire-glow>{t("Be ready before wildfire conditions change.")}</h1>
          <div className="hero-lower">
            <p data-fire-text>{t("Understand your household's readiness, build a clear evacuation plan, and take the next best step with guidance grounded in trusted emergency sources.")}</p>
            <div className="hero-actions" data-fire-text>
              <button type="button" className="cta" data-fire-pull onClick={onStart}>{t("Build my readiness plan")}<Icon name="arrow"/></button>
              <button type="button" className="cta quiet" data-fire-pull onClick={onExplore}>{t("Explore the dashboard")}</button>
            </div>
          </div>
        </div>
        {fire && !calm && <p className="hero-hint"><span className="with-mouse">{t("Move to carry the flame. Click to scatter embers.")}</span><span className="with-touch">{t("Touch to carry the flame.")}</span></p>}
      </section>

      <section id="how-it-works" className="act act-home">
        <header><h2>{t("The same house can meet a fire two ways.")}</h2><p>{t("ReadyCA shows what stands between them, one task at a time. Flip the switch.")}</p></header>
        <HomeStory/>
      </section>

      <section className="act act-season">
        <header><h2>{t("Understand your risk")}</h2><p>{t("Fire keeps a calendar. Drag through the year, then see your own county's in the app.")}</p></header>
        <SeasonStory/>
      </section>

      <section className="act act-bag">
        <header><h2>{t("Prepare your household")}</h2><p>{t("When the alert comes, packing is already done. What goes in?")}</p></header>
        <BagStory/>
      </section>

      <section className="act act-route">
        <header><h2>{t("Plan your way out")}</h2><p>{t("One route is a hope. Two routes are a plan.")}</p></header>
        <RouteStory/>
      </section>

      <section className="act act-choice">
        <header><h2>{t("Practice your decisions")}</h2><p>{t("Make the hard call here first, where a wrong answer costs nothing.")}</p></header>
        <ChoiceStory onMore={() => navigate("/practice")}/>
      </section>

      <section id="resources" className="act act-resources">
        <header><h2>{t("Preparedness resources")}</h2><p>{t("The public guidance ReadyCA's plan is built on. Read it at the source.")}</p></header>
        <ul>{RESOURCES.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer"><b>{t(s.title)}</b><span>{t(s.use)}</span><small>{s.publisher}</small><Icon name="external" size={17}/></a></li>)}</ul>
      </section>

      <section ref={dawn} className="dawn">
        <h2>{t("Start while the sky is clear.")}</h2>
        <p>{t("Tell us who's home. We'll show you what to do first.")}</p>
        <div className="hero-actions"><button type="button" className="cta solid" onClick={onStart}>{t("Build my readiness plan")}<Icon name="arrow"/></button><button type="button" className="cta line" onClick={onExplore}>{t("Explore the dashboard")}</button></div>
      </section>
    </main>
    <footer className="lp-footer"><p><Icon name="shield"/>{t("In an emergency, follow official local instructions. Call 911 for life-threatening emergencies.")}</p><p>{t("Guidance informed by CAL FIRE · Cal OES · FEMA · Ready.gov")}</p></footer>
  </div>;
}
