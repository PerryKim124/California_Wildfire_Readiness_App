import { Suspense, lazy, useEffect, useRef, useState } from "react";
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
import FeatureExplorer from "./FeatureExplorer";
import HowItWorks from "./HowItWorks";
import Faq from "./Faq";
import LiveNow from "./LiveNow";
import QuickCheck from "./QuickCheck";
import "../styles/landing.css";

// The fire is its own chunk, so the headline and buttons never wait for it.
const FireCanvas = lazy(() => import("./FireCanvas"));

const RESOURCES = SOURCES.filter((s) => s.org !== "Data" && s.org !== "CDPH");
// The page's sections, in order, for the header links and the "you are here" marker.
const SECTIONS: [string, string][] = [["what", "What it does"], ["check", "Quick check"], ["how", "How it works"], ["try", "Try it"], ["why", "Why ReadyCA"], ["faq", "FAQ"]];
const clamp = (v: number) => Math.min(1, Math.max(0, v));

export default function Landing({ signedIn, onStart, onSignIn, onExplore }: { signedIn: boolean; onStart: () => void; onSignIn: () => void; onExplore: () => void }) {
  const { t } = useI18n();
  const page = useRef<HTMLDivElement>(null), hero = useRef<HTMLElement>(null), dawn = useRef<HTMLElement>(null);
  const fire = useFireEffects(), calm = useReducedMotion();
  const [here, setHere] = useState("");
  const [menu, setMenu] = useState(false);

  // Which section is on screen, for the header links.
  useEffect(() => {
    const seen = new Map<string, number>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0);
      const best = [...seen].filter(([, r]) => r > 0).sort((a, b) => b[1] - a[1])[0];
      setHere(best ? best[0] : "");
    }, { rootMargin: "-30% 0px -45% 0px", threshold: [0, 0.01, 0.2, 0.5] });
    for (const [id] of SECTIONS) { const el = document.getElementById(id); if (el) io.observe(el); }
    return () => io.disconnect();
  }, []);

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
      root.style.setProperty("--read", clamp(y / Math.max(1, document.documentElement.scrollHeight - vh)).toFixed(4));
    };
    const queue = () => { raf ||= requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("scroll", queue); window.removeEventListener("resize", queue); };
  }, []);

  const scrollTo = (id: string) => {
    setMenu(false);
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
      <nav id="lp-nav" aria-label={t("On this page")} className={menu ? "open" : ""}>
        {SECTIONS.map(([id, label]) => <button key={id} type="button" aria-current={here === id ? "true" : undefined} onClick={() => scrollTo(id)}>{t(label)}</button>)}
        <button type="button" className="lp-nav-start" onClick={onStart}>{t("Get started")}</button>
      </nav>
      <div className="lp-tools"><LanguageSelect/><FireToggle/><ThemeToggle/><button type="button" className="lp-signin" onClick={onSignIn}>{t(signedIn ? "Dashboard" : "Sign in")}</button><button type="button" className="lp-start" onClick={onStart}>{t("Get started")}</button>
        <button type="button" className="lp-menu" aria-expanded={menu} aria-controls="lp-nav" aria-label={t(menu ? "Close menu" : "Open menu")} onClick={() => setMenu(!menu)}><Icon name={menu ? "close" : "menu"}/></button></div>
      <span className="lp-read" aria-hidden="true"/>
    </header>

    <main>
      <section ref={hero} className="hero">
        <div className="hero-copy">
          <h1 data-fire-text data-fire-glow>{t("Be ready before wildfire conditions change.")}</h1>
          <div className="hero-lower">
            <p data-fire-text>{t("Understand your household's readiness, build a clear evacuation plan, and take the next best step with guidance grounded in trusted emergency sources.")}</p>
            <div className="hero-actions" data-fire-text>
              {signedIn ? <button type="button" className="cta" data-fire-pull onClick={onExplore}>{t("Open my dashboard")}<Icon name="arrow"/></button> : <>
                <button type="button" className="cta" data-fire-pull onClick={onExplore}>{t("Explore as guest")}<Icon name="arrow"/></button>
                <button type="button" className="cta quiet" data-fire-pull onClick={onSignIn}>{t("Sign in")}</button>
                <p className="hero-new">{t("New here?")} <button type="button" onClick={onStart}>{t("Create a free account")}</button></p>
              </>}
            </div>
          </div>
          <ul className="hero-facts" data-fire-text>
            <li><Icon name="check" size={16}/>{t("Free, with no ads")}</li>
            <li><Icon name="check" size={16}/>{t("Explore without an account")}</li>
            <li><Icon name="globe" size={16}/>{t("19 languages")}</li>
            <li><Icon name="shield" size={16}/>{t("Built on CAL FIRE and Ready.gov guidance")}</li>
          </ul>
          <LiveNow onOpen={() => navigate("/wildfire-risk")}/>
        </div>
        <button type="button" className="hero-next" onClick={() => scrollTo("what")}>{t("See what ReadyCA does")}<Icon name="chevron" size={16}/></button>
        {fire && !calm && <p className="hero-hint"><span className="with-mouse">{t("Move to carry the flame. Click to scatter embers.")}</span><span className="with-touch">{t("Touch to carry the flame.")}</span></p>}
      </section>

      <section id="what" className="act act-what">
        <header><span className="act-kicker">{t("What it does")}</span><h2>{t("Everything your household needs to get ready for wildfire, in one place.")}</h2><p>{t("ReadyCA is a free wildfire preparedness app for California households. It turns official guidance into a plan for your own home, people and pets, and keeps you informed when fire is near.")}</p></header>
        <FeatureExplorer onOpen={(p) => navigate(p)}/>
      </section>

      <section id="check" className="act act-check">
        <header><span className="act-kicker">{t("Quick check")}</span><h2>{t("How ready are you right now?")}</h2><p>{t("Six questions, about a minute. See where you stand and what would help most.")}</p></header>
        <QuickCheck onStart={onStart}/>
      </section>

      <section id="how" className="act act-how">
        <header><span className="act-kicker">{t("How it works")}</span><h2>{t("Three steps from worried to ready.")}</h2></header>
        <HowItWorks onStart={onStart}/>
      </section>

      <div id="try" className="act-intro"><span className="act-kicker">{t("Try it")}</span><h2>{t("See it work, right here.")}</h2><p>{t("Five quick, hands-on examples of what ReadyCA helps you do. No account needed.")}</p></div>

      <section className="act act-home">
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

      <section id="why" className="act act-why">
        <header><span className="act-kicker">{t("Why ReadyCA")}</span><h2>{t("When a fire starts, the time to plan is already gone.")}</h2><p>{t("Evacuation warnings can come with little notice, and decisions get made fast, often in smoke and with phones overloaded. ReadyCA exists so those decisions are already made: who leaves first, what comes along, which way to go, and who to tell.")}</p></header>
        <div className="why-grid">
          <article><Icon name="shield"/><h3>{t("Built on official guidance")}</h3><p>{t("Every task follows public guidance from CAL FIRE, Cal OES, FEMA and Ready.gov, and links to the source so you can read it yourself.")}</p></article>
          <article><Icon name="access"/><h3>{t("Made for every household")}</h3><p>{t("Older adults, people with disabilities, kids, pets, households without a car, and 19 languages. A plan only works if it fits the people in it.")}</p></article>
          <article><Icon name="home"/><h3>{t("Private by design")}</h3><p>{t("Your plan belongs to your account and only you can read it. Messages to caregivers never include medical notes, medications or your address.")}</p></article>
          <article><Icon name="bell"/><h3>{t("Honest about its limits")}</h3><p>{t("ReadyCA helps you prepare. It doesn't issue evacuation orders: those come from your county, and ReadyCA points you to them.")}</p></article>
        </div>
      </section>

      <section id="resources" className="act act-resources">
        <header><h2>{t("Preparedness resources")}</h2><p>{t("The public guidance ReadyCA's plan is built on. Read it at the source.")}</p></header>
        <ul>{RESOURCES.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer"><b>{t(s.title)}</b><span>{t(s.use)}</span><small>{s.publisher}</small><Icon name="external" size={17}/></a></li>)}</ul>
      </section>

      <section id="faq" className="act act-faq">
        <header><span className="act-kicker">{t("FAQ")}</span><h2>{t("Questions people ask first")}</h2></header>
        <Faq/>
      </section>

      <section ref={dawn} className="dawn">
        <h2>{t("Start while the sky is clear.")}</h2>
        <p>{t("Tell us who's home. We'll show you what to do first.")}</p>
        <div className="hero-actions"><button type="button" className="cta solid" onClick={onStart}>{t("Build my readiness plan")}<Icon name="arrow"/></button><button type="button" className="cta line" onClick={onExplore}>{t(signedIn ? "Open my dashboard" : "Explore as guest")}</button></div>
      </section>
    </main>
    <footer className="lp-footer"><nav aria-label={t("Footer")}>{SECTIONS.map(([id, label]) => <button key={id} type="button" onClick={() => scrollTo(id)}>{t(label)}</button>)}<button type="button" onClick={onSignIn}>{t(signedIn ? "Dashboard" : "Sign in")}</button></nav><p><Icon name="shield"/>{t("In an emergency, follow official local instructions. Call 911 for life-threatening emergencies.")}</p><p>{t("Guidance informed by CAL FIRE · Cal OES · FEMA · Ready.gov")}</p><p>{t("Developed by Perry Kim")}</p></footer>
  </div>;
}
