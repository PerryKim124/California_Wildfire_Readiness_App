import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, loadProgress, saveProgress } from "./lib/supabase";
import { CurrentUserContext, FALLBACK_NAME, possessive, useCurrentUser, userFromSession } from "./lib/currentUser";
import {
  ALL_RESOURCES, CA_COUNTIES, CONTACT_KINDS, HouseholdContext, MEMBER_TYPES, OWNER_ID, PET_CHECKS, PET_SPECIES, RESOURCE_CATALOG, ROLES, VEHICLE_POWER,
  MAX_EVAC_PLANS, activeEvacPlan, analyzeHousehold, countyLabel, demoProfile, emptyProfile, initials, loadHousehold, locationLong, locationShort, memberLabel, newEvacPlan, newId, newPet, petScore, plural, saveHousehold, savedEvacPlans, useHousehold,
  type Contact, type ContactKind, type EvacPlan, type EvacuationMap as EvacuationState, type HouseholdProfile, type MapPlace, type Member, type MemberType, type Pet, type ResourceStatus, type SaveState, type SavedRoute, type Vehicle,
} from "./lib/household";
import { ADVISOR_QUESTIONS, QUESTION_BY_ID, matchQuestion, type AdvisorAnswer, type AdvisorQuestion } from "./lib/advisor";
import { ALERTS, EVACUATION_STEPS, MYTHS, SCENARIOS, bagItems, shuffle } from "./lib/games";
import logo from "./assets/CAReady128x.png";
import Auth, { NewPasswordForm, ResetPassword } from "./Auth";
import FireMap from "./FireMap";
import FireHistoryPanel from "./FireHistory";
import { MONTHS, MONTHS_LONG, inSeason, loadFireHistory, summarize, type FireSeason, type HistorySummary } from "./lib/fireHistory";
import { BANDS, TASK_CATEGORIES, computeReadiness, isoDay, scoreGain, syncPlanRecord, todayISO, type Readiness, type TaskCategory, type TaskState } from "./lib/readiness";
import EvacuationMap, { type PickTarget } from "./EvacuationMap";
import LocalFireMap from "./LocalFireMap";
import MapBoundary from "./MapBoundary";
import { getCaliforniaFires, type FireDetection } from "./lib/firms";
import { describePoint, directionTo, directionsUrl, milesBetween, nearestFireToLine, planRoutes, searchPlaces, simplifyLine, toMiles, type Route, type RoutePlan } from "./lib/geo";
import "./enhancements.css";

type IconName =
  | "grid" | "home" | "flame" | "route" | "check" | "game" | "spark"
  | "chart" | "book" | "file" | "settings" | "bell" | "help" | "pin"
  | "chevron" | "arrow" | "shield" | "clock" | "menu" | "close"
  | "users" | "car" | "pet" | "phone" | "box" | "external" | "download";

const iconPaths: Record<IconName, ReactNode> = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></>,
  home: <><path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10M9 20v-6h6v6"/></>,
  flame: <path d="M12 22c4 0 7-3 7-7 0-5-4-8-6-12-1 4-5 6-5 10-1-1-2-2-2-3-2 2-2 4-2 6 0 3 3 6 8 6Zm0-3c-2 0-3-1-3-3 0-1 1-3 3-5 0 2 3 3 3 5 0 2-1 3-3 3Z"/>,
  route: <><circle cx="6" cy="19" r="3"/><circle cx="18" cy="5" r="3"/><path d="M8 17c1-3 7-2 8-5 .6-1.5-.4-2.5-1-3"/></>,
  check: <path d="m5 12 4 4L19 6"/>,
  game: <><rect x="3" y="6" width="18" height="13" rx="5"/><path d="M8 11v4M6 13h4M15 12h.01M18 15h.01"/></>,
  spark: <><path d="m12 3 1.2 4.3L17 9l-3.8 1.7L12 15l-1.2-4.3L7 9l3.8-1.7L12 3Z"/><path d="m19 15 .6 2.4L22 18l-2.4.6L19 21l-.6-2.4L16 18l2.4-.6L19 15Z"/></>,
  chart: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></>,
  book: <><path d="M4 4h11a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3V4Z"/><path d="M7 16h11M8 8h6"/></>,
  file: <><path d="M6 2h8l4 4v16H6z"/><path d="M14 2v5h5M9 12h6M9 16h6"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1l2-1.5-2-3.4-2.4 1a8 8 0 0 0-1.8-1L14.4 3h-4.8l-.4 3a8 8 0 0 0-1.8 1L5 6.1 3 9.5 5.1 11a7 7 0 0 0 0 2L3 14.5 5 18l2.4-1a8 8 0 0 0 1.8 1l.4 3h4.8l.4-3a8 8 0 0 0 1.8-1l2.4 1 2-3.5-2.1-1.5a7 7 0 0 0 .1-1Z"/></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z"/><path d="M10 21h4"/></>,
  help: <><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.7 2.7 0 1 1 3.4 2.6c-.9.3-.9 1.1-.9 2M12 17h.01"/></>,
  pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
  chevron: <path d="m9 18 6-6-6-6"/>,
  arrow: <path d="M5 12h14m-5-5 5 5-5 5"/>,
  shield: <><path d="M12 22S20 18 20 11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m8 12 2.5 2.5L16 9"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></>,
  car: <><path d="m5 11 2-5h10l2 5M3 11h18v7H3z"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></>,
  pet: <><circle cx="8" cy="7" r="2"/><circle cx="16" cy="7" r="2"/><circle cx="5" cy="12" r="2"/><circle cx="19" cy="12" r="2"/><path d="M8 18c0-3 2-5 4-5s4 2 4 5c0 2-2 3-4 2-2 1-4 0-4-2Z"/></>,
  phone: <path d="M7 3H4a2 2 0 0 0-2 2c0 9 7 16 16 16a2 2 0 0 0 2-2v-3l-4-1-2 3c-4-2-6-4-8-8l3-2-2-5Z"/>,
  box: <><path d="m3 7 9-4 9 4-9 4-9-4Z"/><path d="M3 7v10l9 4 9-4V7M12 11v10"/></>,
  external: <><path d="M14 3h7v7M21 3l-9 9"/><path d="M18 13v7H4V6h7"/></>,
  download: <><path d="M12 3v12m-5-5 5 5 5-5"/><path d="M5 21h14"/></>,
};

// ReadyCA logo. Decorative: it always sits next to the "ReadyCA" wordmark.
function BrandMark() {
  return <img className="brand-mark brand-logo" src={logo} alt="" width={38} height={38}/>;
}

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{iconPaths[name]}</svg>;
}

function Button({ children, variant = "primary", icon, onClick, disabled = false }: { children: ReactNode; variant?: "primary" | "secondary" | "ghost" | "danger"; icon?: IconName; onClick?: () => void; disabled?: boolean }) {
  return <button className={`btn btn-${variant}`} onClick={onClick} disabled={disabled}>{icon && <Icon name={icon} size={16}/>}<span>{children}</span></button>;
}

const nav = [
  ["Dashboard", "grid"], ["My Household", "home"], ["Wildfire Risk", "flame"],
  ["Evacuation", "route"], ["Preparedness Plan", "check"], ["Emergency Decision Game", "game"],
  ["AI Readiness Advisor", "spark"], ["Progress", "chart"], ["Sources & Evidence", "book"],
  ["Preparedness Report", "file"], ["Settings", "settings"],
] as [string, IconName][];

function ScoreRing({ score, compact = false }: { score: number; compact?: boolean }) {
  const r = compact ? 42 : 68;
  const c = 2 * Math.PI * r;
  return <div className={`score-ring ${compact ? "compact" : ""}`}>
    <svg viewBox="0 0 180 180">
      <circle className="ring-track" cx="90" cy="90" r={r}/>
      <circle className="ring-value" cx="90" cy="90" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)}/>
    </svg>
    <div className="score-center"><strong>{score}</strong><span>/ 100</span></div>
  </div>;
}

function Badge({ children, tone = "green" }: { children: ReactNode; tone?: "green" | "orange" | "blue" | "gray" }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

// Readiness state shared by the Dashboard, Plan, Progress, score explainer, notifications, and
// report: the computed model (lib/readiness.ts), the animated score shown in rings, task
// actions, and navigation.
type ReadinessContextValue = { readiness: Readiness; score: number; setTaskDone: (id: string, done: boolean) => void; go: (page: string) => void };
const ReadinessContext = createContext<ReadinessContextValue | null>(null);
function useReadiness() {
  const value = useContext(ReadinessContext);
  if (!value) throw new Error("useReadiness must be used inside ReadinessContext");
  return value;
}

// Counts the displayed score toward its real value so changes are visible, without ever
// showing a number the household didn't earn.
function useAnimatedNumber(target: number) {
  const [shown, setShown] = useState(target);
  useEffect(() => {
    if (shown === target) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("a11y-reduce-motion")) { setShown(target); return; }
    const timer = window.setTimeout(() => setShown((v) => v + Math.sign(target - v) * Math.max(1, Math.round(Math.abs(target - v) / 8))), 30);
    return () => window.clearTimeout(timer);
  }, [shown, target]);
  return shown;
}

function App() {
  const [entry, setEntry] = useState<"landing" | "auth" | "setup" | "app" | "reset">(() => (typeof window !== "undefined" && /type=recovery/.test(window.location.hash) ? "reset" : "landing"));
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [session, setSession] = useState<Session | null>(null);
  const userId = session?.user.id;
  const user = useMemo(() => userFromSession(session), [session]);
  const [active, setActive] = useState("Dashboard");
  const [scoreOpen, setScoreOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [panel, setPanel] = useState<"notifications" | "help" | null>(null);
  // True while finishing a password-recovery link: the link signs the person in, but they
  // must set a new password before entering the app. Read from the URL so it's known at once.
  const recovering = useRef(typeof window !== "undefined" && /type=recovery/.test(window.location.hash));
  const afterRecovery = useRef<"app" | "setup">("app");
  const previousUserId = useRef<string | undefined>(undefined);

  // Household profile: the guest demo until someone signs in, then that account's own data.
  const [household, setHousehold] = useState<HouseholdProfile>(demoProfile);
  const [saveState, setSaveState] = useState<SaveState>("local");
  const [saveError, setSaveError] = useState<string | null>(null);
  const householdOwner = useRef<string | undefined>(undefined); // account the loaded profile belongs to; saving is only allowed for it
  const householdDirty = useRef(false);
  const pendingSave = useRef<{ userId: string; profile: HouseholdProfile } | null>(null);
  const updateHousehold = useCallback((change: (p: HouseholdProfile) => HouseholdProfile) => { householdDirty.current = true; setHousehold(change); }, []);

  // The readiness score is computed from the household profile, never stored as a free number.
  const readiness = useMemo(() => computeReadiness(household), [household]);
  const score = useAnimatedNumber(readiness.score);
  const setTaskDone = useCallback((id: string, done: boolean) => updateHousehold((p) => {
    const next = { ...p.plan.done };
    if (done) next[id] = todayISO(); else delete next[id];
    return { ...p, plan: { ...p.plan, done: next } };
  }), [updateHousehold]);
  // Date automatic tasks when they're first satisfied and log today's score for the Progress tracker.
  useEffect(() => {
    const plan = syncPlanRecord(household, readiness);
    if (plan) updateHousehold((p) => ({ ...p, plan }));
  }, [readiness]);

  const flushHousehold = async () => {
    const pending = pendingSave.current;
    if (!pending) return;
    pendingSave.current = null;
    const error = await saveHousehold(pending.userId, pending.profile);
    if (householdOwner.current === pending.userId) { setSaveError(error); setSaveState(error ? "error" : "saved"); }
  };

  // Save household edits shortly after they happen (debounced so typing doesn't spam the database).
  useEffect(() => {
    if (!householdDirty.current || !userId || householdOwner.current !== userId) return;
    pendingSave.current = { userId, profile: household };
    setSaveState("saving");
    const timer = window.setTimeout(flushHousehold, 600);
    return () => window.clearTimeout(timer);
  }, [household, userId]);

  const showGuestHousehold = () => {
    householdOwner.current = undefined; householdDirty.current = false; pendingSave.current = null;
    setHousehold(demoProfile()); setSaveState("local"); setSaveError(null);
  };

  // Keep the session in sync with Supabase (sign in, sign out, name changes, page reloads).
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === "PASSWORD_RECOVERY") { recovering.current = true; setEntry("reset"); }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // When the account changes, load that account's progress and household.
  // Accounts without a household profile yet go through household setup.
  useEffect(() => {
    const signedOut = previousUserId.current && !userId;
    previousUserId.current = userId;
    if (signedOut) { showGuestHousehold(); setActive("Dashboard"); setEntry("landing"); return; }
    if (!userId) return;
    // Never show (or save) the previous account's household while this one loads.
    householdOwner.current = undefined; householdDirty.current = false; pendingSave.current = null;
    setHousehold(emptyProfile()); setSaveState("idle"); setSaveError(null);
    let cancelled = false;
    Promise.all([loadProgress(userId), loadHousehold(userId)]).then(([saved, loaded]) => {
      if (cancelled) return;
      setActive("Dashboard");
      householdDirty.current = false;
      setHousehold(loaded.profile ?? emptyProfile());
      if (loaded.error) {
        // Don't risk overwriting a household we couldn't read: keep edits local and say so.
        setSaveState("error"); setSaveError(`Couldn't load your household (${loaded.error}). Changes won't be saved.`);
        afterRecovery.current = saved ? "app" : "setup";
        if (!recovering.current) setEntry(afterRecovery.current);
        return;
      }
      householdOwner.current = userId;
      afterRecovery.current = saved && loaded.profile ? "app" : "setup";
      // During password recovery, stay on the "set a new password" screen.
      if (!recovering.current) setEntry(afterRecovery.current);
    });
    return () => { cancelled = true; };
  }, [userId]);

  const signOut = async () => {
    await flushHousehold();
    await supabase?.auth.signOut();
    showGuestHousehold(); setActive("Dashboard"); setEntry("landing");
  };

  const finishSetup = async () => {
    if (userId) {
      saveProgress(userId, { score: readiness.score, completed_tasks: readiness.tasks.filter((t) => t.done).map((t) => t.id) });
      // Save even if nothing was edited, so the account counts as set up next time.
      if (householdOwner.current === userId) { pendingSave.current = { userId, profile: household }; setSaveState("saving"); flushHousehold(); }
    }
    setEntry("app");
  };

  useEffect(() => {
    if (!userId || householdOwner.current !== userId || entry !== "app") return;
    const timer = window.setTimeout(() => saveProgress(userId, { score: readiness.score, completed_tasks: readiness.tasks.filter((t) => t.done).map((t) => t.id) }), 1500);
    return () => window.clearTimeout(timer);
  }, [readiness.score, userId, entry]);

  const go = (name: string) => { setActive(name); setMenuOpen(false); setPanel(null); window.scrollTo({ top: 0, behavior: "smooth" }); };

  const openAuth = (mode: "signin" | "signup") => { setAuthMode(mode); setEntry("auth"); };

  const householdContext = { profile: household, update: updateHousehold, saveState, saveError };
  const readinessContext = { readiness, score, setTaskDone, go };
  const withContext = (content: ReactNode) => <CurrentUserContext.Provider value={user}><HouseholdContext.Provider value={householdContext}><ReadinessContext.Provider value={readinessContext}>{content}</ReadinessContext.Provider></HouseholdContext.Provider></CurrentUserContext.Provider>;

  if (entry === "landing") return <Landing onStart={() => userId ? setEntry("setup") : openAuth("signup")} onSignIn={() => userId ? setEntry("app") : openAuth("signin")} onExplore={() => setEntry("app")}/>;
  if (entry === "auth") return <Auth initialMode={authMode} onBack={() => setEntry("landing")}/>;
  if (entry === "reset") return <ResetPassword email={user.email} onDone={() => { recovering.current = false; window.history.replaceState(null, "", window.location.pathname); setEntry(userId ? afterRecovery.current : "landing"); }}/>;
  if (entry === "setup") return withContext(<HouseholdSetup onComplete={finishSetup}/>);

  return withContext(<div className="app">
    <aside className={`sidebar ${menuOpen ? "open" : ""}`}>
      <div className="brand" onClick={() => go("Dashboard")}><BrandMark/><div><b>ReadyCA</b><small>WILDFIRE READINESS</small></div></div>
      <nav>{nav.map(([label, icon]) => <button key={label} className={active === label ? "active" : ""} onClick={() => go(label)}><Icon name={icon}/><span>{label}</span>{active === label && <i/>}</button>)}</nav>
      <div className="sidebar-foot"><Icon name="shield"/><div><b>Emergency guidance</b><span>Follow official local authority instructions. Call 911 for life-threatening emergencies.</span></div></div>
    </aside>

    <div className="page">
      <header>
        <button className="mobile-menu" onClick={() => setMenuOpen(!menuOpen)}><Icon name={menuOpen ? "close" : "menu"}/></button>
        <button className="location" onClick={() => go("Settings")} aria-label="Change preparedness location"><Icon name="pin"/><div><small>PREPAREDNESS LOCATION</small><b>{locationShort(household)}</b></div><Icon name="chevron" size={14}/></button>
        <div className="header-actions">
          <LocalStatusBadge onClick={() => go("Wildfire Risk")}/>
          <button className={`icon-button ${panel === "help" ? "is-open" : ""}`} aria-label="Help" aria-expanded={panel === "help"} onClick={() => setPanel(panel === "help" ? null : "help")}><Icon name="help"/></button>
          <NotificationBell open={panel === "notifications"} onToggle={() => setPanel(panel === "notifications" ? null : "notifications")} userKey={userId ?? "guest"}/>
          {user.signedIn
            ? <><button className="avatar" title={`${user.name}${user.email ? ` · ${user.email}` : ""}`} aria-label={`Account settings for ${user.name}`} onClick={() => go("Settings")}>{user.initials}</button><button className="text-button" onClick={signOut}>Sign out</button></>
            : <button className="text-button" onClick={() => openAuth("signin")}>Sign in</button>}
        </div>
        {panel === "notifications" && <NotificationPanel onClose={() => setPanel(null)} userKey={userId ?? "guest"}/>}
        {panel === "help" && <HelpPanel onClose={() => setPanel(null)}/>}
      </header>

      <main>
        {active === "Dashboard" && <Dashboard openScore={() => setScoreOpen(true)}/>}
        {active === "My Household" && <Household onSignIn={() => openAuth("signin")}/>}
        {active === "Wildfire Risk" && <RiskMap go={go}/>}
        {active === "Evacuation" && <Evacuation onSignIn={() => openAuth("signin")}/>}
        {active === "AI Readiness Advisor" && <Advisor score={score}/>}
        {active === "Emergency Decision Game" && <DecisionGame/>}
        {active === "Progress" && <Progress/>}
        {active === "Sources & Evidence" && <Evidence/>}
        {active === "Preparedness Report" && <Report score={score} go={go}/>}
        {active === "Preparedness Plan" && <PreparednessPlan/>}
        {active === "Settings" && <Settings onSignIn={() => openAuth("signin")} onSignOut={signOut}/>}
      </main>
    </div>
    {scoreOpen && <ScoreModal close={() => setScoreOpen(false)}/>}
    {menuOpen && <div className="scrim mobile-only" onClick={() => setMenuOpen(false)}/>}
    <div className="bottom-nav">{[["Dashboard","grid"],["Wildfire Risk","flame"],["Evacuation","route"],["Progress","chart"]] .map(([label,icon])=><button className={active===label?"active":""} onClick={()=>go(label)} key={label}><Icon name={icon as IconName}/><span>{label==="Wildfire Risk"?"Risk":label}</span></button>)}<button onClick={()=>setMenuOpen(true)}><Icon name="menu"/><span>More</span></button></div>
  </div>);
}

function Landing({onStart,onSignIn,onExplore}:{onStart:()=>void;onSignIn:()=>void;onExplore:()=>void}) {
  return <div className="landing">
    <header className="landing-header"><div className="brand"><BrandMark/><div><b>ReadyCA</b><small>WILDFIRE READINESS</small></div></div><div><button className="text-button">How it works</button><button className="text-button">Preparedness resources</button><Button variant="secondary" onClick={onSignIn}>Sign in</Button></div></header>
    <main className="landing-main"><section className="landing-copy"><Badge tone="orange"><span className="status-dot"/> BUILT FOR CALIFORNIA HOUSEHOLDS</Badge><h1>Be ready before wildfire conditions change.</h1><p>Understand your household's readiness, build a clear evacuation plan, and take the next best step with guidance grounded in trusted emergency sources.</p><div className="landing-actions"><Button onClick={onStart}>Build my readiness plan <Icon name="arrow"/></Button><Button variant="secondary" onClick={onExplore}>Explore the dashboard</Button></div><div className="trust-row"><span><Icon name="shield"/> Evidence-grounded</span><span><Icon name="check"/> Transparent scoring</span><span><Icon name="pin"/> Location-aware</span></div></section>
    <section className="landing-preview"><div className="preview-alert"><span><Icon name="flame"/></span><div><small>LOCAL WILDFIRE RISK</small><b>Moderate</b><p>No active evacuation order near your location.</p></div></div><div className="preview-score"><ScoreRing score={72}/><div><Badge>GOOD PREPAREDNESS</Badge><h2>Your household has a good start.</h2><p>Complete your evacuation plan to improve your score by 8 points.</p><div className="progress"><i style={{width:"72%"}}/></div></div></div><div className="preview-actions"><span><Icon name="route"/> Create evacuation plan <b>+8</b></span><span><Icon name="box"/> Prepare 72-hour kit <b>+6</b></span></div></section></main>
    <footer className="landing-footer"><span><Icon name="shield"/> In an emergency, follow official local instructions. Call 911 for life-threatening emergencies.</span><span>Guidance informed by CAL FIRE · Cal OES · FEMA · Ready.gov</span></footer>
  </div>;
}

function HouseholdSetup({onComplete}:{onComplete:()=>void}) {
  const user = useCurrentUser();
  const { profile, update } = useHousehold();
  const [step,setStep]=useState(0);
  const steps:[string,string,string][]=[
    ["Where do you live?","Your county shapes local risk, alerts, and evacuation guidance.","Location is used to personalize risk and evacuation guidance. ReadyCA never shares it."],
    ["Who's in your household?","Add everyone you're preparing for, including anyone who needs extra help.","Support needs shape evacuation timing and supply recommendations. ReadyCA does not infer sensitive characteristics."],
    ["Pets & transportation","Plan for every animal and every way out.","Vehicles and pets determine seating capacity and what to pack."],
    ["Stay connected","Make sure your household can reconnect if you're separated.","An out-of-area contact and a meeting point are two of the most important parts of a plan."],
  ];
  const [title,copy,why]=steps[step];
  const removeFrom=<K extends "members"|"pets"|"vehicles"|"contacts">(key:K,id:string)=>update(p=>({...p,[key]:(p[key] as {id:string}[]).filter(x=>x.id!==id)}));
  const listItem=(id:string,label:string,sub:string,key:"members"|"pets"|"vehicles"|"contacts")=><li key={id}><span className="hh-list-initials">{initials(label)}</span><div><b>{label}</b><small>{sub}</small></div><RemoveButton label={`Remove ${label}`} onClick={()=>removeFrom(key,id)}/></li>;
  const [meetingPoint,setMeetingPoint]=useState(profile.meetingPoint);
  const next=()=>{
    if(step===3)update(p=>({...p,meetingPoint:tidy(meetingPoint)}));
    if(step<steps.length-1)setStep(step+1); else onComplete();
  };
  return <div className="setup-page"><header><div className="brand"><BrandMark/><div><b>ReadyCA</b><small>HOUSEHOLD SETUP</small></div></div><button className="text-button" onClick={()=>{if(step===3)update(p=>({...p,meetingPoint:tidy(meetingPoint)}));onComplete()}}>Save & finish later</button></header><main><div className="setup-progress"><span>STEP {step+1} OF {steps.length}</span><div>{steps.map((_,i)=><i className={i<=step?"active":""} key={i}/>)}</div></div><Badge tone="blue">USER-PROVIDED INFORMATION</Badge><h1>{title}</h1><p>{copy} You can update these details at any time.</p>
    <div className="setup-body">
      {step===0&&<LocationForm autoSave/>}
      {step===1&&<>
        <h3>You</h3>
        <form className="hh-form" onSubmit={e=>e.preventDefault()}><label>Name<input value={user.name} disabled title="Change your name in Settings"/></label><label>Type<select value={profile.owner.type} onChange={e=>{const type=e.target.value as MemberType;update(p=>({...p,owner:{...p.owner,type}}))}}>{MEMBER_TYPES.map(t=><option key={t}>{t}</option>)}</select></label><label className="hh-wide">Your support needs<input value={profile.owner.supportNeeds} maxLength={120} placeholder="Optional" onChange={e=>{const supportNeeds=e.target.value;update(p=>({...p,owner:{...p.owner,supportNeeds}}))}}/></label></form>
        <h3>Others in your household</h3>
        {profile.members.length>0&&<ul className="hh-list">{profile.members.map(m=>listItem(m.id,m.name,`${memberLabel(m)}${m.supportNeeds?` · ${m.supportNeeds}`:""}`,"members"))}</ul>}
        <MemberForm submitLabel="Add person" onSave={m=>update(p=>({...p,members:[...p.members,m]}))}/>
      </>}
      {step===2&&<>
        <h3>Pets</h3>
        {profile.pets.length>0&&<ul className="hh-list">{profile.pets.map(pet=>listItem(pet.id,pet.name,`${pet.species}${pet.age!=null?` · ${plural(pet.age,"year")}`:""}`,"pets"))}</ul>}
        <PetForm submitLabel="Add pet" onSave={pet=>update(p=>({...p,pets:[...p.pets,pet]}))}/>
        <h3>Vehicles</h3>
        {profile.vehicles.length>0&&<ul className="hh-list">{profile.vehicles.map((v,i)=>listItem(v.id,v.name,`${i===0?"Primary":"Backup"} · ${plural(v.seats,"seat")} · ${v.power}`,"vehicles"))}</ul>}
        <VehicleForm submitLabel="Add vehicle" onSave={v=>update(p=>({...p,vehicles:[...p.vehicles,v]}))}/>
      </>}
      {step===3&&<>
        <h3>Emergency contacts</h3>
        {profile.contacts.length>0&&<ul className="hh-list">{profile.contacts.map(c=>listItem(c.id,c.name,`${c.kind}${c.detail?` · ${c.detail}`:""}`,"contacts"))}</ul>}
        <ContactForm submitLabel="Add contact" kind={profile.contacts.some(c=>c.kind==="Out-of-area contact")?"Emergency contact":"Out-of-area contact"} key={profile.contacts.length} onSave={c=>update(p=>({...p,contacts:[...p.contacts,c]}))}/>
        <h3>Meeting point</h3>
        <form className="hh-form" onSubmit={e=>e.preventDefault()}><label className="hh-wide">Where will everyone meet if separated?<input value={meetingPoint} maxLength={80} placeholder="e.g. Library parking lot on Main St" onChange={e=>setMeetingPoint(e.target.value)}/></label></form>
      </>}
    </div>
    <div className="setup-insight"><Icon name="spark"/><div><b>Why we ask</b><span>{why}</span></div></div><div className="setup-actions"><Button variant="secondary" onClick={()=>setStep(Math.max(0,step-1))} disabled={step===0}>Back</Button><Button onClick={next}>{step===steps.length-1?"View my readiness dashboard":step===0&&!profile.location.county?"Skip for now":"Continue"} <Icon name="arrow"/></Button></div></main></div>;
}

function greetingFor(date: Date) {
  const hour = date.getHours();
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

// Incident, route, and shelter details on these pages are San Diego County examples
// until a live data source is connected; say so when the household lives elsewhere.
function SampleDataNote({ go, examples = "The map, incidents, and shelters below are" }: { go:(n:string)=>void; examples?: string }) {
  const { profile } = useHousehold();
  if (profile.location.county === "San Diego") return null;
  return <div className="sample-note"><Icon name="help"/><span>{profile.location.county?`Live incident and route data for ${countyLabel(profile)} isn't connected yet. ${examples} San Diego County examples.`:`Set your location to personalize this page. ${examples} San Diego County examples.`}</span><button className="text-button" onClick={()=>go("Settings")}>{profile.location.county?"Change location":"Set location"}</button></div>;
}

function RiskMap({ go }: { go:(n:string)=>void }) {
  return <div><PageTitle kicker="LIVE SITUATIONAL AWARENESS" title="Wildfire Risk" copy="Monitor local incidents, evacuation zones, shelters, and road conditions."/>
    <SampleDataNote go={go} examples="The fire map shows live NASA satellite detections; the incident and shelter details beside it are"/>
    <div className="map-layout"><section className="card map-panel"><FireMap/><div className="map-disclaimer"><Icon name="shield"/> Emergency information can change rapidly. Always follow official evacuation orders and instructions from local authorities.</div></section>
    <aside className="card risk-side"><span className="kicker">CURRENT LOCAL RISK</span><div className="risk-level"><span>MODERATE</span><i>3</i></div><p>No active evacuation order detected near your selected location.</p><hr/><Info label="Nearest active wildfire" value="Border 2 Fire"/><Info label="Distance" value="42 miles southeast"/><Info label="Fire status" value="18% contained"/><Info label="Last updated" value="8 minutes ago"/><Info label="Evacuation zone" value="No current order"/><Info label="Nearby shelter" value="Canyon Hills · Open"/><Button onClick={()=>go("Evacuation")}>Plan evacuation route <Icon name="arrow"/></Button><div className="verified"><Icon name="shield"/> Verified incident sources</div></aside></div>
    <FireHistoryPanel/>
  </div>;
}

// ---- evacuation planning -------------------------------------------------------

/** "24 min" or "1 hr 5 min". */
function formatDuration(seconds: number) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} hr${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
}

/** "just now", "12 min ago", "3 hrs ago". */
function timeAgo(iso: string) {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours} hr${hours === 1 ? "" : "s"} ago`;
}

/** "Oct 24, 3:05 PM". */
const formatSavedAt = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
/** Distances in directions: "500 ft" under a tenth of a mile, otherwise "2.4 mi". */
const formatStepMiles = (miles: number) => (miles < 0.1 ? `${Math.max(50, Math.round((miles * 5280) / 50) * 50)} ft` : `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi`);
/** First part of a place label: "Del Mar Fairgrounds, Del Mar, …" → "Del Mar Fairgrounds". */
const shortPlace = (place: MapPlace | null) => place?.label.split(",")[0] ?? "";

/** Shrinks a planned route to what the household profile stores. */
const toSavedRoute = (r: Route): SavedRoute => ({ miles: +toMiles(r.meters).toFixed(1), minutes: Math.round(r.seconds / 60), roads: r.roads, line: simplifyLine(r.coords, 400), steps: r.steps, via: r.via });
/** The reverse: a saved route in the shape the map and checks use. */
const fromSavedRoute = (r: SavedRoute): Route => ({ coords: r.line, meters: r.miles * 1609.344, seconds: r.minutes * 60, roads: r.roads, via: r.via, steps: r.steps });

/** Applies a change to the evacuation planner and keeps the "plan saved" flag the score uses in sync. */
function withEvacuation(p: HouseholdProfile, change: (e: EvacuationState) => EvacuationState): HouseholdProfile {
  const evacuation = change(p.evacuation);
  return { ...p, evacuation, evacuationPlanSaved: evacuation.plans.some((plan) => plan.savedAt) };
}
/** A plan with its routes dropped, e.g. after its destination or the home moved. */
const unsaved = (plan: EvacPlan): EvacPlan => ({ ...plan, primary: null, backup: null, backupOverlap: null, savedAt: null });

// Where the household's home is on the map: the exact pin from the Evacuation page if set,
// otherwise the center of their city (or county) from address search, marked approximate.
function useHomePlace(profile: HouseholdProfile, ignoreExact = false): { place: MapPlace | null; approximate: boolean; loading: boolean } {
  const exact = ignoreExact ? null : profile.evacuation.home;
  const { city, county } = profile.location;
  const query = county ? `${city ? `${city}, ` : ""}${county} County, California` : "";
  const [found, setFound] = useState<{ query: string; place: MapPlace | null } | null>(null);
  useEffect(() => {
    if (exact || !query) return;
    const controller = new AbortController();
    searchPlaces(query, controller.signal).then((results) => setFound({ query, place: results[0] ?? null }), () => { if (!controller.signal.aborted) setFound({ query, place: null }); });
    return () => controller.abort();
  }, [exact, query]);
  if (exact) return { place: exact, approximate: false, loading: false };
  if (!query) return { place: null, approximate: false, loading: false };
  const current = found?.query === query ? found : null;
  return { place: current?.place ?? null, approximate: true, loading: !current };
}

// Live NASA FIRMS detections for California, shared between the dashboard, planner, and report.
function useFires() {
  const [state, setState] = useState<{ fires: FireDetection[]; retrievedAt: string | null; error: string | null; loading: boolean }>({ fires: [], retrievedAt: null, error: null, loading: true });
  useEffect(() => {
    let cancelled = false;
    getCaliforniaFires().then(
      (r) => { if (!cancelled) setState({ fires: r.detections, retrievedAt: r.retrievedAt, error: null, loading: false }); },
      (e: unknown) => { if (!cancelled) setState({ fires: [], retrievedAt: null, error: e instanceof Error ? e.message : "Fire data is unavailable.", loading: false }); },
    );
    return () => { cancelled = true; };
  }, []);
  return state;
}

// One place (home or destination). Searches run only when submitted, per the address
// service's usage policy; matches appear as a short list to choose from.
function PlaceSearch({ label, hint, place, onChange, picking, onPickOnMap, children }: { label: string; hint: string; place: MapPlace | null; onChange: (p: MapPlace) => void; picking: boolean; onPickOnMap: () => void; children?: ReactNode }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MapPlace[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = label.toLowerCase().replace(/\W+/g, "-").replace(/^-|-$/g, "");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setBusy(true); setError(null); setResults(null);
    try {
      const found = await searchPlaces(query);
      if (found.length) setResults(found); else setError("No matches in California. Try adding a city or ZIP code.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Address search failed.");
    } finally { setBusy(false); }
  };
  const choose = (p: MapPlace) => { onChange(p); setResults(null); setQuery(""); };
  return <div className="place-search">
    <div className="place-search-head"><label htmlFor={id}>{label}</label><span className={place ? "place-current" : "place-current unset"} title={place?.label}>{place ? place.label : "Not set"}</span></div>
    <form onSubmit={submit} className="place-search-form">
      <input id={id} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={hint} autoComplete="off"/>
      <button className="btn btn-secondary" disabled={busy || !query.trim()}>{busy ? "Searching…" : "Search"}</button>
    </form>
    <div className="place-search-actions">
      <button type="button" className={`text-button ${picking ? "is-active" : ""}`} onClick={onPickOnMap} aria-pressed={picking}><Icon name="pin" size={14}/> {picking ? "Cancel map pick" : "Pick on map"}</button>
      {children}
    </div>
    {error && <p className="place-search-error" role="alert">{error}</p>}
    {results && <ul className="place-results" aria-label={`${label} matches`}>{results.map((r) => <li key={`${r.lat},${r.lng}`}><button type="button" onClick={() => choose(r)}><Icon name="pin" size={14}/>{r.label}</button></li>)}</ul>}
  </div>;
}

// How close a route comes to a satellite fire detection. MODIS pixels are about 1 km across
// and detections are up to 24 hours old, so this is a reason to check official sources,
// not a statement that a road is open or closed.
function RouteFireCheck({ route, fires, firesError }: { route: Route; fires: FireDetection[]; firesError: string | null }) {
  if (firesError) return <div className="route-check unknown"><Icon name="help"/><span>Fire detections are unavailable, so this route couldn't be checked.</span></div>;
  const nearest = nearestFireToLine(route.coords, fires);
  if (!nearest) return <div className="route-check clear"><Icon name="shield"/><span><b>No satellite fire detections</b> in California in the last 24 hours.</span></div>;
  const miles = nearest.miles < 10 ? nearest.miles.toFixed(1) : Math.round(nearest.miles).toLocaleString();
  const near = nearest.fire.nearest ? ` near ${nearest.fire.nearest.name}` : "";
  if (nearest.miles < 5) return <div className="route-check danger" role="alert"><Icon name="flame"/><span><b>Fire detected {miles} mi from this route</b>{near}. Check official evacuation orders and road closures before using it.</span></div>;
  if (nearest.miles < 15) return <div className="route-check caution"><Icon name="flame"/><span><b>Fire detected {miles} mi from this route</b>{near}. Keep an eye on official updates.</span></div>;
  return <div className="route-check clear"><Icon name="shield"/><span><b>Nearest fire detection is {miles} mi away</b>{near}.</span></div>;
}

// Turn-by-turn list. Long lists show the first steps with a "show all" toggle on screen;
// printing always shows every step, since a printed plan has to work without a phone.
const STEPS_PREVIEW = 8;
function DirectionsList({ title, route, tone }: { title: string; route: Route | null; tone: "primary" | "backup" }) {
  const [all, setAll] = useState(false);
  if (!route) return <div className={`directions directions-${tone}`}><h3>{title}</h3><p className="directions-empty">No {tone} route yet.</p></div>;
  const long = route.steps.length > STEPS_PREVIEW;
  return <div className={`directions directions-${tone}`}>
    <h3><i className={`evac-legend-line ${tone}`}/>{title}<span>{toMiles(route.meters).toFixed(1)} mi · {formatDuration(route.seconds)}</span></h3>
    {route.steps.length
      ? <ol className={long && !all ? "is-collapsed" : ""}>{route.steps.map((s, i) => <li key={i}><span>{s.text}</span>{i < route.steps.length - 1 && s.miles > 0 && <small>{formatStepMiles(s.miles)}</small>}</li>)}</ol>
      : <p className="directions-empty">Directions aren't available for this route. Recalculate it to add them.</p>}
    {long && <button type="button" className="text-button no-print" onClick={() => setAll(!all)} aria-expanded={all}>{all ? "Show fewer steps" : `Show all ${route.steps.length} steps`}</button>}
  </div>;
}

// Print-only sketch of the routes for the route sheet. Interactive Leaflet maps don't print
// reliably (browsers don't redraw tiles or the view for the paper size), so the sheet draws
// the saved lines itself: primary solid, backup dashed, home/destination markers, scale bar.
function RouteDiagram({ routes, home, destination }: { routes: RoutePlan; home: MapPlace; destination: MapPlace }) {
  const lines = [routes.primary.coords, routes.backup?.coords ?? []];
  const all = [...lines.flat(), [home.lat, home.lng] as [number, number], [destination.lat, destination.lng] as [number, number]];
  const lats = all.map((p) => p[0]), lngs = all.map((p) => p[1]);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const kx = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180); // shrink longitude so the shape isn't stretched
  const spanX = Math.max((maxLng - minLng) * kx, 1e-6), spanY = Math.max(maxLat - minLat, 1e-6);
  const W = 640, pad = 28, H = Math.round(Math.min(360, Math.max(180, (W - 2 * pad) * (spanY / spanX) + 2 * pad)));
  const scale = Math.min((W - 2 * pad) / spanX, (H - 2 * pad) / spanY);
  const offX = (W - spanX * scale) / 2, offY = (H - spanY * scale) / 2;
  const xy = ([lat, lng]: [number, number]) => [offX + (lng - minLng) * kx * scale, offY + (maxLat - lat) * scale] as const;
  const path = (coords: [number, number][]) => coords.map((c) => xy(c).map((v) => v.toFixed(1)).join(",")).join(" ");
  // Scale bar: a round number of miles about a fifth of the width (1° latitude ≈ 69 mi).
  const milesPerPx = 69.05 / scale, target = (W / 5) * milesPerPx;
  const barMiles = [0.5, 1, 2, 5, 10, 20, 50].find((m) => m >= target * 0.6) ?? 50;
  const [hx, hy] = xy([home.lat, home.lng]), [dx, dy] = xy([destination.lat, destination.lng]);
  return <figure className="route-diagram print-only">
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Route diagram">
      <rect x="0" y="0" width={W} height={H} rx="10" className="rd-bg"/>
      {routes.backup && <polyline points={path(routes.backup.coords)} className="rd-backup"/>}
      <polyline points={path(routes.primary.coords)} className="rd-primary"/>
      <g className="rd-pin rd-home"><circle cx={hx} cy={hy} r="11"/><text x={hx} y={hy + 4}>H</text></g>
      <g className="rd-pin rd-dest"><circle cx={dx} cy={dy} r="11"/><text x={dx} y={dy + 4}>D</text></g>
      <g className="rd-scale"><line x1={pad} x2={pad + barMiles / milesPerPx} y1={H - 14} y2={H - 14}/><text x={pad} y={H - 20}>{barMiles} mi</text></g>
      <text x={W - pad} y={22} className="rd-north">N ↑</text>
    </svg>
    <figcaption><span><i className="evac-legend-line primary"/>Primary route</span>{routes.backup && <span><i className="evac-legend-line backup"/>Backup route</span>}<span><b>H</b> {home.label}</span><span><b>D</b> {destination.label}</span></figcaption>
  </figure>;
}

function Evacuation({ onSignIn }: { onSignIn: () => void }) {
  const { profile, update, saveState } = useHousehold();
  const { home, plans } = profile.evacuation;
  const plan = activeEvacPlan(profile.evacuation);
  const destination = plan?.destination ?? null;
  const cityCenter = useHomePlace(profile, true); // where to center the map before a home is set
  const { fires, error: firesError, retrievedAt } = useFires();
  const [active, setActive] = useState<"primary" | "backup">("primary");
  const [live, setLive] = useState<{ key: string; plan: RoutePlan } | null>(null);
  const [planning, setPlanning] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0); // bumping this recalculates a saved plan's routes
  const [pickMode, setPickMode] = useState<PickTarget | null>(null);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);
  const [planName, setPlanName] = useState(plan?.name ?? "");
  const [meeting, setMeeting] = useState(profile.meetingPoint);
  useEffect(() => setPlanName(plan?.name ?? ""), [plan?.id, plan?.name]);
  useEffect(() => setMeeting(profile.meetingPoint), [profile.meetingPoint]);
  // Keep the map's fallback center stable between renders so it doesn't re-frame needlessly.
  const fallbackCenter = useMemo<[number, number] | null>(() => (cityCenter.place ? [cityCenter.place.lat, cityCenter.place.lng] : null), [cityCenter.place?.lat, cityCenter.place?.lng]);

  // Identifies the trip being planned. Saved routes are dropped whenever either end moves,
  // so a plan with saved routes always matches its current home and destination.
  const tripKey = home && destination ? `${plan?.id}|${home.lat},${home.lng}|${destination.lat},${destination.lng}` : null;
  const savedRoutes = useMemo<RoutePlan | null>(() => (plan?.savedAt && plan.primary
    ? { primary: fromSavedRoute(plan.primary), backup: plan.backup ? fromSavedRoute(plan.backup) : null, backupOverlap: plan.backupOverlap }
    : null), [plan?.savedAt, plan?.primary, plan?.backup, plan?.backupOverlap]);
  const liveRoutes = live && live.key === tripKey ? live.plan : null;
  // A saved plan shows its stored routes (no network needed) unless they were just recalculated.
  const routes = (refresh && liveRoutes) || savedRoutes || liveRoutes;
  const showingSaved = !!savedRoutes && routes === savedRoutes;

  // Plan routes for unsaved trips automatically; saved trips only when asked to recalculate.
  useEffect(() => {
    setPlanError(null);
    if (!home || !destination || !tripKey || (savedRoutes && !refresh)) { setPlanning(false); return; }
    if (!refresh && live?.key === tripKey) return; // already have routes for this exact trip
    const controller = new AbortController();
    setPlanning(true);
    planRoutes(home, destination, controller.signal).then(
      (p) => {
        setLive({ key: tripKey, plan: p });
        if (!p.backup) setActive("primary");
        // Recalculating a saved plan updates what's saved.
        if (refresh && plan?.savedAt) update((prof) => withEvacuation(prof, (e) => ({ ...e, plans: e.plans.map((x) => x.id === plan.id ? { ...x, primary: toSavedRoute(p.primary), backup: p.backup ? toSavedRoute(p.backup) : null, backupOverlap: p.backupOverlap, savedAt: new Date().toISOString() } : x) })));
        setRefresh(0);
      },
      (e: unknown) => { if (!controller.signal.aborted) { setPlanError(e instanceof Error ? e.message : "Couldn't plan a route."); setRefresh(0); } },
    ).finally(() => { if (!controller.signal.aborted) setPlanning(false); });
    return () => controller.abort();
    // savedRoutes is read only to decide whether to fetch; tripKey/refresh capture the inputs.
  }, [tripKey, refresh, !!savedRoutes]);

  // ---- changes to the household's plans ----
  const updatePlan = (id: string, change: (p: EvacPlan) => EvacPlan) => update((p) => withEvacuation(p, (e) => ({ ...e, plans: e.plans.map((x) => (x.id === id ? change(x) : x)) })));

  // Moving the home invalidates every plan's routes; moving a destination only that plan's.
  const setPlace = (target: PickTarget, place: MapPlace) => update((p) => withEvacuation(p, (e) => {
    if (target === "home") {
      const moved = !e.home || e.home.lat !== place.lat || e.home.lng !== place.lng;
      return { ...e, home: place, plans: moved ? e.plans.map(unsaved) : e.plans };
    }
    const current = activeEvacPlan(e);
    if (!current) { const created = { ...newEvacPlan("Plan A"), destination: place }; return { ...e, plans: [created], activePlanId: created.id }; }
    return { ...e, plans: e.plans.map((x) => {
      if (x.id !== current.id) return x;
      const moved = !x.destination || x.destination.lat !== place.lat || x.destination.lng !== place.lng;
      return moved ? { ...unsaved(x), destination: place } : { ...x, destination: place };
    }) };
  }));

  // A clicked, dragged, or device-located point is placed right away with its coordinates,
  // then relabeled with the nearest address once the lookup returns.
  const placePoint = (target: PickTarget, lat: number, lng: number) => {
    setPickMode(null);
    const point = { lat: +lat.toFixed(6), lng: +lng.toFixed(6) };
    setPlace(target, { label: `Dropped pin (${point.lat.toFixed(4)}, ${point.lng.toFixed(4)})`, ...point });
    const planId = plan?.id;
    describePoint(point.lat, point.lng).then((label) => update((p) => {
      const same = (x: MapPlace | null) => x && x.lat === point.lat && x.lng === point.lng;
      if (target === "home") return same(p.evacuation.home) ? { ...p, evacuation: { ...p.evacuation, home: { ...p.evacuation.home!, label } } } : p;
      return { ...p, evacuation: { ...p.evacuation, plans: p.evacuation.plans.map((x) => x.id === planId && same(x.destination) ? { ...x, destination: { ...x.destination!, label } } : x) } };
    }));
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) { setLocateError("This browser can't share its location."); return; }
    setLocating(true); setLocateError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setLocating(false); placePoint("home", pos.coords.latitude, pos.coords.longitude); },
      (err) => { setLocating(false); setLocateError(err.code === err.PERMISSION_DENIED ? "Location permission was denied. Search for your address instead." : "Couldn't get your location. Search for your address instead."); },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };

  const addPlan = () => {
    const created = newEvacPlan(`Plan ${String.fromCharCode(65 + plans.length)}`);
    update((p) => withEvacuation(p, (e) => ({ ...e, plans: [...e.plans, created], activePlanId: created.id })));
    setActive("primary");
  };
  const selectPlan = (id: string) => { update((p) => ({ ...p, evacuation: { ...p.evacuation, activePlanId: id } })); setActive("primary"); setPickMode(null); };
  const deletePlan = () => {
    if (!plan || !window.confirm(`Delete "${plan.name}"? Its saved routes will be removed.`)) return;
    update((p) => withEvacuation(p, (e) => { const rest = e.plans.filter((x) => x.id !== plan.id); return { ...e, plans: rest, activePlanId: rest[0]?.id ?? null }; }));
  };
  const renamePlan = () => { const name = planName.trim(); if (plan && name && name !== plan.name) updatePlan(plan.id, (x) => ({ ...x, name })); else setPlanName(plan?.name ?? ""); };
  const saveMeeting = (e: React.FormEvent) => { e.preventDefault(); update((p) => ({ ...p, meetingPoint: tidy(meeting) })); };

  // Saving stores the routes (with directions) in the household profile.
  const savePlan = () => {
    if (!plan || !routes) return;
    updatePlan(plan.id, (x) => ({ ...x, primary: toSavedRoute(routes.primary), backup: routes.backup ? toSavedRoute(routes.backup) : null, backupOverlap: routes.backupOverlap, savedAt: new Date().toISOString() }));
  };
  const unsavePlan = () => { if (plan) updatePlan(plan.id, unsaved); };

  const route = active === "backup" ? routes?.backup ?? null : routes?.primary ?? null;
  const savedCount = plans.filter((x) => x.savedAt).length;
  const meetingDirty = tidy(meeting) !== profile.meetingPoint;

  return <div className="evac-page"><PageTitle kicker="HOUSEHOLD PLAN" title="Your Evacuation Plan" copy="Save a few destinations in different directions, each with a primary and backup route. Routes are checked against live fire detections."/>

    {saveState === "local" && <div className="save-status local no-print"><Icon name="help" size={15}/><span>You're exploring a sample household. Plans you save here last until you leave this page.</span><Button variant="secondary" onClick={onSignIn}>Sign in to keep your plans</Button></div>}

    <section className="card evac-setup no-print">
      <PlaceSearch label="Home (start)" hint="Street address, city, or ZIP" place={home} onChange={(p) => setPlace("home", p)} picking={pickMode === "home"} onPickOnMap={() => setPickMode(pickMode === "home" ? null : "home")}>
        <button type="button" className="text-button" onClick={useMyLocation} disabled={locating}><Icon name="route" size={14}/> {locating ? "Locating…" : "Use my location"}</button>
      </PlaceSearch>
      <form className="meeting-edit" onSubmit={saveMeeting}>
        <div className="place-search-head"><label htmlFor="meeting-point">Household meeting point</label>{!profile.meetingPoint && <span className="place-current unset">Not set</span>}</div>
        <div className="place-search-form"><input id="meeting-point" value={meeting} onChange={(e) => setMeeting(e.target.value)} placeholder="Where everyone meets if separated"/><button className="btn btn-secondary" disabled={!meetingDirty}>{meetingDirty ? "Save" : "Saved"}</button></div>
        <small>Somewhere nearby and easy to reach on foot, in case you get separated before leaving.</small>
      </form>
      {locateError && <p className="place-search-error" role="alert">{locateError}</p>}
    </section>

    <div className="plan-bar no-print" role="tablist" aria-label="Evacuation plans">
      {plans.map((x) => <button key={x.id} role="tab" aria-selected={x.id === plan?.id} className={`plan-chip ${x.id === plan?.id ? "active" : ""}`} onClick={() => selectPlan(x.id)}>
        <span className={`plan-dot ${x.savedAt ? "saved" : ""}`} aria-hidden="true"/>
        <span className="plan-chip-text"><b>{x.name}</b><small>{x.destination ? shortPlace(x.destination) : "No destination"} · {x.savedAt ? "Saved" : "Not saved"}</small></span>
      </button>)}
      {plans.length < MAX_EVAC_PLANS && <button className="plan-chip plan-add" onClick={addPlan}><Icon name="pin" size={15}/><span className="plan-chip-text"><b>Add destination</b><small>{plans.length ? "Plan for another direction" : "Start your first plan"}</small></span></button>}
    </div>

    {plan && <section className="card plan-editor no-print">
      <div className="plan-name">
        <label htmlFor="plan-name">Plan name</label>
        <input id="plan-name" value={planName} maxLength={40} onChange={(e) => setPlanName(e.target.value)} onBlur={renamePlan} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}/>
        <button type="button" className="text-button danger-text" onClick={deletePlan}>Delete plan</button>
      </div>
      <PlaceSearch label="Destination" hint="A relative's home, hotel, or evacuation center" place={destination} onChange={(p) => setPlace("destination", p)} picking={pickMode === "destination"} onPickOnMap={() => setPickMode(pickMode === "destination" ? null : "destination")}/>
      <p className="evac-setup-tip"><Icon name="help" size={14}/> Pick destinations outside your immediate area in different directions, so one stays usable whichever way a fire comes from. Officials may open specific evacuation centers during a fire; follow their instructions.</p>
    </section>}

    <div className="evac-toolbar no-print">
      <div className="route-tabs" role="tablist" aria-label="Routes">
        <button role="tab" aria-selected={active === "primary"} className={active === "primary" ? "active" : ""} onClick={() => setActive("primary")}>Primary route</button>
        <button role="tab" aria-selected={active === "backup"} className={active === "backup" ? "active" : ""} onClick={() => setActive("backup")} disabled={!routes?.backup}>Backup route</button>
      </div>
      <Button variant="secondary" icon="file" onClick={() => window.print()} disabled={!routes}>Print route sheet</Button>
    </div>

    <div className="print-only print-head"><b>ReadyCA evacuation route sheet</b><span>{plan?.name} · {home?.label} → {destination?.label}</span>{profile.meetingPoint && <span>Meeting point: {profile.meetingPoint}</span>}<span>Printed {new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}. Routes don't know about closures; follow official orders.</span></div>

    {routes && home && destination && <RouteDiagram routes={routes} home={home} destination={destination}/>}

    <div className="map-layout">
      <section className="card route-map">
        <MapBoundary className="evac-map-frame"><EvacuationMap home={home} destination={destination} plan={routes} active={active} fires={fires} pickMode={pickMode} onPick={placePoint} fallbackCenter={fallbackCenter}/></MapBoundary>
        {planning && <div className="evac-status" role="status">{refresh ? "Recalculating routes…" : "Planning routes…"}</div>}
        <div className="map-disclaimer"><Icon name="shield"/> Routes come from OpenStreetMap road data and don't know about closures or traffic. Always follow official evacuation orders and directions from local authorities.</div>
      </section>

      <aside className="card risk-side evac-side">
        {!plan ? <>
          <Badge tone="gray">NO PLAN YET</Badge>
          <h2>Add your first destination</h2>
          <p className="evac-empty">Choose where you'd go: a relative's home, a hotel, or an evacuation center outside your area.</p>
          <Button onClick={addPlan}>Add destination</Button>
        </> : !home || !destination ? <>
          <Badge tone="gray">NO ROUTE YET</Badge>
          <h2>Set your {home ? "destination" : destination ? "home" : "home and destination"}</h2>
          <p className="evac-empty">Search for an address, use your device's location, or pick points on the map. ReadyCA plans a primary route and a backup that avoids it where roads allow.</p>
        </> : planError && !routes ? <>
          <Badge tone="orange">ROUTE UNAVAILABLE</Badge>
          <h2>Couldn't plan this trip</h2>
          <p className="evac-empty" role="alert">{planError}</p>
          <Button variant="secondary" onClick={() => setRefresh((n) => n + 1)}>Try again</Button>
        </> : !route ? <>
          <Badge tone="gray">{planning ? "PLANNING" : "NO ROUTE"}</Badge>
          <h2>{planning ? "Planning your routes…" : "No route found"}</h2>
        </> : <>
          <div className="evac-side-badges"><Badge tone={active === "primary" ? "green" : "blue"}>{active.toUpperCase()} ROUTE</Badge>{plan.savedAt ? <Badge tone="green">✓ SAVED</Badge> : <Badge tone="orange">NOT SAVED</Badge>}</div>
          <h2>Home → {shortPlace(destination)}</h2>
          <div className="route-metrics"><div><b>{formatDuration(route.seconds)}</b><span>Estimated time (no traffic)</span></div><div><b>{toMiles(route.meters).toFixed(1)} mi</b><span>Distance</span></div></div>
          <RouteFireCheck route={route} fires={fires} firesError={firesError}/>
          <Info label="Main roads" value={route.roads.join(", ") || "Local streets"}/>
          {active === "backup" && routes?.backupOverlap != null && <Info label="Shared with primary route" value={`${Math.round(routes.backupOverlap * 100)}% of roads`}/>}
          {active === "primary" && !routes?.backup && <Info label="Backup route" value="None found that avoids this road"/>}
          <Info label="Meeting point" value={profile.meetingPoint || "Not set"}/>
          <Info label="Evacuating" value={`${plural(1+profile.members.length,"person")} · ${plural(profile.pets.length,"pet")}`}/>
          <div className="button-stack no-print">
            {plan.savedAt
              ? <div className="saved-row"><span><Icon name="check" size={15}/> Saved {formatSavedAt(plan.savedAt)}{showingSaved ? "" : " · updated"}</span><button type="button" className="text-button" onClick={unsavePlan}>Unsave</button></div>
              : <Button onClick={savePlan}>Save this plan</Button>}
            <a className="btn btn-secondary" href={directionsUrl(home, destination, route.via)} target="_blank" rel="noreferrer"><Icon name="external" size={16}/><span>Practice in Google Maps</span></a>
            {plan.savedAt && <button type="button" className="text-button recalc" onClick={() => setRefresh((n) => n + 1)} disabled={planning}>{planning ? "Recalculating…" : "Recalculate saved routes"}</button>}
          </div>
          {planError && <p className="place-search-error" role="alert">{planError}</p>}
          <p className="evac-fires-time">{savedCount ? `${plural(savedCount, "plan")} saved. ` : ""}{retrievedAt ? `Fire detections from NASA FIRMS, retrieved ${timeAgo(retrievedAt)}.` : ""}</p>
        </>}
      </aside>
    </div>

    {routes && <section className="card directions-card">
      <div className="card-heading"><div><span className="kicker">TURN-BY-TURN</span><h2>Directions to {shortPlace(destination)}</h2><p>Saved with your plan and printed on the route sheet, so you have them if phones or maps aren't working.</p></div></div>
      <div className="directions-grid"><DirectionsList title="Primary route" route={routes.primary} tone="primary"/><DirectionsList title="Backup route" route={routes.backup} tone="backup"/></div>
    </section>}

    <section className="section-head no-print"><div><span className="kicker">DURING AN EVACUATION</span><h2>Find official shelters and orders</h2><p>Shelters open only during an emergency, and where they open depends on the fire. Check these official sources when an evacuation is ordered.</p></div></section>
    <div className="shelters no-print">{OFFICIAL_LINKS.map(([title, copy, href, icon]) => <a className="card shelter shelter-link" key={title} href={href} target="_blank" rel="noreferrer"><div className="shelter-icon"><Icon name={icon}/></div><div><h3>{title}</h3><p>{copy}</p></div><Icon name="external"/></a>)}</div>
  </div>;
}

/** Official sources for live orders, shelters, and alerts (used by the planner and the report). */
const OFFICIAL_LINKS: [string, string, string, IconName][] = [
  ["Find an open shelter", "American Red Cross shelter map, updated during disasters.", "https://www.redcross.org/get-help/disaster-relief-and-recovery-services/find-an-open-shelter.html", "home"],
  ["Evacuation orders & zones", "Look up your evacuation zone and live orders on Genasys Protect, used by most California counties.", "https://protect.genasys.com/", "route"],
  ["CAL FIRE Go! evacuation guide", "What to do when you're told to leave, and what to take.", "https://www.readyforwildfire.org/prepare-for-wildfire/go-evacuation-guide/", "book"],
];

// Dashboard card: live fire detections around the household's home, the nearest one, and
// the first saved evacuation plan. Uses the exact home pin when set, otherwise the city center.
const NEARBY_MILES = 50;
function LocalOverview({ go }: { go:(n:string)=>void }) {
  const { profile } = useHousehold();
  const home = useHomePlace(profile);
  const { fires, retrievedAt, error, loading } = useFires();
  const savedPlans = savedEvacPlans(profile.evacuation);
  const savedPlan = savedPlans[0] ?? null;
  const at: [number, number] | null = home.place ? [home.place.lat, home.place.lng] : null;
  // Distance from home to each detection, nearest first.
  const ranked = at ? fires.map((f) => ({ f, miles: milesBetween(at, [f.latitude, f.longitude]) })).sort((a, b) => a.miles - b.miles) : [];
  const nearest = ranked[0];
  const nearby = ranked.filter((r) => r.miles <= NEARBY_MILES).length;
  const pending = loading || (!at && home.loading);
  return <section className="card local-card">
    <div className="card-heading"><div><span className="kicker">AROUND YOUR LOCATION</span><h2>Local wildfire overview</h2></div><span className="updated">{retrievedAt ? `Updated ${timeAgo(retrievedAt)}` : loading ? "Loading…" : "Not available"}</span></div>
    {home.place
      ? <MapBoundary className="local-map"><LocalFireMap home={home.place} approximate={home.approximate} destination={savedPlan?.destination ?? null} route={savedPlan?.primary ?? null} fires={fires} radiusMiles={NEARBY_MILES}/></MapBoundary>
      : <div className="local-map local-map-empty">{home.loading ? "Finding your location…" : <><b>Set your location to see nearby fires</b><Button variant="secondary" icon="pin" onClick={() => go("Settings")}>Set location</Button></>}</div>}
    <div className="map-stats">
      <div><span>Nearest fire detection</span><b className={nearest && nearest.miles <= NEARBY_MILES ? "warn-text" : ""}>{error ? "Unavailable" : pending || !at ? "—" : nearest ? `${Math.round(nearest.miles)} mi ${directionTo(at, [nearest.f.latitude, nearest.f.longitude])}` : "None in CA"}</b>{nearest?.f.nearest && <small>near {nearest.f.nearest.name}</small>}</div>
      <div><span>Within {NEARBY_MILES} miles</span><b className={!at || error || pending ? "" : nearby ? "warn-text" : "safe-text"}>{error || pending || !at ? "—" : nearby ? plural(nearby, "detection") : "None"}</b><small>last 24 hours</small></div>
      <div><span>Evacuation route</span>{savedPlan?.primary ? <><b>{savedPlan.primary.miles} mi · {formatDuration(savedPlan.primary.minutes * 60)}</b><small>to {shortPlace(savedPlan.destination)}{savedPlans.length > 1 ? ` · +${savedPlans.length - 1} more` : ""}</small></> : <><b>Not saved</b><small><button className="link-button" onClick={() => go("Evacuation")}>Plan your route</button></small></>}</div>
    </div>
    {home.approximate && home.place && <p className="local-note">Centered on {profile.location.city || `${profile.location.county} County`}. <button className="link-button" onClick={() => go("Evacuation")}>Set your home address</button> for exact distances.</p>}
    <Button variant="secondary" onClick={() => go("Wildfire Risk")}>Open interactive risk map</Button>
  </section>;
}

// ---- household forms (used by the Household pages and by first-time setup) ----

const parseAge=(value:string)=>{const n=Number.parseInt(value,10);return Number.isFinite(n)&&n>=0&&n<=120?n:null};
const tidy=(value:string)=>value.trim().replace(/\s+/g," ");

function FormActions({onCancel,submitLabel}:{onCancel?:()=>void;submitLabel:string}) {
  return <div className="hh-form-actions">{onCancel&&<button type="button" className="btn btn-secondary" onClick={onCancel}><span>Cancel</span></button>}<button type="submit" className="btn btn-primary"><span>{submitLabel}</span></button></div>;
}

function MemberForm({initial,isOwner=false,onSave,onCancel,submitLabel="Save"}:{initial?:Member;isOwner?:boolean;onSave:(m:Member)=>void;onCancel?:()=>void;submitLabel?:string}) {
  const [name,setName]=useState(initial?.name??"");
  const [type,setType]=useState<MemberType>(initial?.type??"Adult");
  const [age,setAge]=useState(initial?.age!=null?String(initial.age):"");
  const [needs,setNeeds]=useState(initial?.supportNeeds??"");
  const submit=()=>{
    if(!isOwner&&!tidy(name))return;
    onSave({id:initial?.id??newId(),name:tidy(name),type,age:parseAge(age),supportNeeds:tidy(needs),planReady:initial?.planReady??false});
    if(!initial){setName("");setType("Adult");setAge("");setNeeds("")}
  };
  return <form className="hh-form" onSubmit={e=>{e.preventDefault();submit()}}>
    <label>Name{isOwner?<input value={initial?.name??""} disabled title="Change your name in Settings"/>:<input value={name} required maxLength={40} placeholder="e.g. Alex" onChange={e=>setName(e.target.value)}/>}</label>
    <label>Type<select value={type} onChange={e=>setType(e.target.value as MemberType)}>{MEMBER_TYPES.map(t=><option key={t}>{t}</option>)}</select></label>
    <label>Age<input value={age} inputMode="numeric" maxLength={3} placeholder="Optional" onChange={e=>setAge(e.target.value.replace(/\D/g,""))}/></label>
    <label className="hh-wide">Support needs<input value={needs} maxLength={120} placeholder="e.g. Uses a wheelchair, needs daily medication" onChange={e=>setNeeds(e.target.value)}/></label>
    <FormActions onCancel={onCancel} submitLabel={submitLabel}/>
  </form>;
}

function PetForm({initial,onSave,onCancel,submitLabel="Save"}:{initial?:Pet;onSave:(p:Pet)=>void;onCancel?:()=>void;submitLabel?:string}) {
  const [name,setName]=useState(initial?.name??"");
  const [species,setSpecies]=useState<Pet["species"]>(initial?.species??"Dog");
  const [age,setAge]=useState(initial?.age!=null?String(initial.age):"");
  const submit=()=>{
    if(!tidy(name))return;
    onSave(initial?{...initial,name:tidy(name),species,age:parseAge(age)}:newPet(tidy(name),species,parseAge(age)));
    if(!initial){setName("");setSpecies("Dog");setAge("")}
  };
  return <form className="hh-form" onSubmit={e=>{e.preventDefault();submit()}}>
    <label>Pet name<input value={name} required maxLength={40} placeholder="e.g. Luna" onChange={e=>setName(e.target.value)}/></label>
    <label>Species<select value={species} onChange={e=>setSpecies(e.target.value as Pet["species"])}>{PET_SPECIES.map(s=><option key={s}>{s}</option>)}</select></label>
    <label>Age<input value={age} inputMode="numeric" maxLength={2} placeholder="Optional" onChange={e=>setAge(e.target.value.replace(/\D/g,""))}/></label>
    <FormActions onCancel={onCancel} submitLabel={submitLabel}/>
  </form>;
}

function VehicleForm({initial,onSave,onCancel,submitLabel="Save"}:{initial?:Vehicle;onSave:(v:Vehicle)=>void;onCancel?:()=>void;submitLabel?:string}) {
  const [name,setName]=useState(initial?.name??"");
  const [seats,setSeats]=useState(String(initial?.seats??5));
  const [power,setPower]=useState<Vehicle["power"]>(initial?.power??"Fuel");
  const submit=()=>{
    if(!tidy(name))return;
    onSave({id:initial?.id??newId(),name:tidy(name),seats:Math.min(Math.max(Number(seats)||1,1),15),power,level:initial?.level??100});
    if(!initial){setName("");setSeats("5");setPower("Fuel")}
  };
  return <form className="hh-form" onSubmit={e=>{e.preventDefault();submit()}}>
    <label>Vehicle<input value={name} required maxLength={40} placeholder="e.g. Toyota Sienna" onChange={e=>setName(e.target.value)}/></label>
    <label>Seats<select value={seats} onChange={e=>setSeats(e.target.value)}>{[2,4,5,6,7,8,9,12,15].map(n=><option key={n}>{n}</option>)}</select></label>
    <label>Power<select value={power} onChange={e=>setPower(e.target.value as Vehicle["power"])}>{VEHICLE_POWER.map(p=><option key={p}>{p}</option>)}</select></label>
    <FormActions onCancel={onCancel} submitLabel={submitLabel}/>
  </form>;
}

function ContactForm({initial,kind,onSave,onCancel,submitLabel="Save"}:{initial?:Contact;kind?:ContactKind;onSave:(c:Contact)=>void;onCancel?:()=>void;submitLabel?:string}) {
  const [name,setName]=useState(initial?.name??"");
  const [contactKind,setContactKind]=useState<ContactKind>(initial?.kind??kind??"Emergency contact");
  const [detail,setDetail]=useState(initial?.detail??"");
  const submit=()=>{
    if(!tidy(name))return;
    onSave({id:initial?.id??newId(),name:tidy(name),kind:contactKind,detail:tidy(detail)});
    if(!initial){setName("");setDetail("")}
  };
  return <form className="hh-form" onSubmit={e=>{e.preventDefault();submit()}}>
    <label>Name<input value={name} required maxLength={60} placeholder="e.g. Aunt Lisa" onChange={e=>setName(e.target.value)}/></label>
    <label>Type<select value={contactKind} onChange={e=>setContactKind(e.target.value as ContactKind)}>{CONTACT_KINDS.map(k=><option key={k}>{k}</option>)}</select></label>
    <label>Phone or location<input value={detail} maxLength={60} placeholder="Optional, e.g. (555) 010-2030 · Arizona" onChange={e=>setDetail(e.target.value)}/></label>
    <FormActions onCancel={onCancel} submitLabel={submitLabel}/>
  </form>;
}

// autoSave: write every change straight to the profile (setup wizard); otherwise save on submit (Settings).
function LocationForm({autoSave=false,onSaved,submitLabel="Save location"}:{autoSave?:boolean;onSaved?:()=>void;submitLabel?:string}) {
  const { profile, update } = useHousehold();
  const [county,setCounty]=useState(profile.location.county);
  const [city,setCity]=useState(profile.location.city);
  useEffect(()=>{setCounty(profile.location.county);setCity(profile.location.city)},[profile.location.county,profile.location.city]);
  const save=(next:{county:string;city:string})=>update(p=>({...p,location:{county:next.county,city:tidy(next.city)}}));
  const dirty=county!==profile.location.county||tidy(city)!==profile.location.city;
  return <form className="hh-form" onSubmit={e=>{e.preventDefault();save({county,city});onSaved?.()}}>
    <label>County<select value={county} required onChange={e=>{setCounty(e.target.value);if(autoSave)save({county:e.target.value,city})}}><option value="">Choose your county</option>{CA_COUNTIES.map(c=><option key={c} value={c}>{c} County</option>)}</select></label>
    <label>City or community<input value={city} maxLength={60} placeholder="Optional, e.g. Paradise" onChange={e=>{setCity(e.target.value);if(autoSave)save({county,city:e.target.value})}}/></label>
    {!autoSave&&<FormActions submitLabel={dirty||!profile.location.county?submitLabel:"Saved"}/>}
  </form>;
}

function RemoveButton({label,onClick}:{label:string;onClick:()=>void}) {
  return <button type="button" className="hh-remove" aria-label={label} title={label} onClick={onClick}><Icon name="close" size={14}/></button>;
}

function EmptyState({icon,title,copy}:{icon:IconName;title:string;copy:string}) {
  return <div className="hh-empty"><Icon name={icon} size={22}/><div><b>{title}</b><span>{copy}</span></div></div>;
}

// ---- household pages --------------------------------------------------------

function HouseholdOverview() {
  const { profile } = useHousehold();
  const a = analyzeHousehold(profile);
  const [simulation,setSimulation]=useState(false);
  const readiness=[["People",a.people,"users"],["Pets",a.pets,"pet"],["Transportation",a.transportation,"car"],["Communication",a.communication,"phone"],["Resources",a.resources,"box"]] as [string,number,IconName][];
  const ranked=[...readiness,["Evacuation",a.evacuation,"route"] as [string,number,IconName]].sort((x,y)=>y[1]-x[1]);
  const [strongest,weakest]=[ranked[0],ranked[ranked.length-1]];
  // Radar vertices (outer ring) in label order: people, pets, transport, resources, communication, evacuation.
  const axes:[number,number,number][]=[[110,18,a.people],[190,60,a.pets],[190,138,a.transportation],[110,178,a.resources],[30,138,a.communication],[30,60,a.evacuation]];
  const radar=axes.map(([x,y,v])=>{const r=Math.max(v,4)/100;return `${Math.round(110+(x-110)*r)},${Math.round(98+(y-98)*r)}`}).join(" ");
  const success=Math.round(ranked.reduce((s,[,v])=>s+v,0)/ranked.length);
  const tone=(v:number)=>v>=80?"green":"orange";
  const checks:[string,string,string][]=[
    ["People readiness",a.people===100?"Ready":`${a.people}%`,tone(a.people)],
    ...(profile.pets.length?[["Pet readiness",a.pets===100?"Ready":`${a.pets}%`,tone(a.pets)] as [string,string,string]]:[]),
    ["Communication reliability",a.communication===100?"Ready":"Needs backup",tone(a.communication)],
    ["Vehicle availability",profile.vehicles.length===0?"No vehicle":a.seats>=a.seatsNeeded?"Ready":"Capacity risk",profile.vehicles.length&&a.seats>=a.seatsNeeded?"green":"orange"],
    ["Resource coverage",`${a.resources}%`,tone(a.resources)],
  ];
  return <div className="household-overview">
    <div className="household-scoreboard">{readiness.map(([label,value,icon])=><article key={label}><span><Icon name={icon}/></span><div><small>{label.toUpperCase()}</small><b>{value}%</b></div><div className="progress"><i style={{width:`${value}%`}}/></div></article>)}</div>
    <div className="twin-grid">
      <section className="twin-radar"><div><span className="kicker">DYNAMIC HOUSEHOLD MODEL</span><h3>Readiness balance</h3><p>{strongest[0]} is your strongest area ({strongest[1]}%). {weakest[1]<100?`${weakest[0]} creates the most exposure (${weakest[1]}%).`:"Every area is fully covered."}</p></div><div className="household-radar"><svg viewBox="0 0 220 190"><g className="radar-grid"><polygon points="110,18 190,60 190,138 110,178 30,138 30,60"/><polygon points="110,46 163,74 163,124 110,150 57,124 57,74"/><line x1="110" y1="18" x2="110" y2="98"/><line x1="190" y1="60" x2="110" y2="98"/><line x1="190" y1="138" x2="110" y2="98"/><line x1="110" y1="178" x2="110" y2="98"/><line x1="30" y1="138" x2="110" y2="98"/><line x1="30" y1="60" x2="110" y2="98"/></g><polygon className="radar-value" points={radar}/></svg><span className="radar-l r-people">People</span><span className="radar-l r-pets">Pets</span><span className="radar-l r-transport">Transport</span><span className="radar-l r-resources">Supplies</span><span className="radar-l r-communication">Communication</span><span className="radar-l r-evacuation">Evacuation</span></div></section>
      <aside className="command-insights"><span className="kicker">READINESS INSIGHTS</span><h3>{a.gaps.length?`${Math.min(a.gaps.length,3)} ways to strengthen your household`:"Your household plan is complete"}</h3>{a.gaps.slice(0,3).map((gap,i)=><article key={gap.title}><span className={`insight-rank rank-${i}`}>{i+1}</span><div><b>{gap.title}</b><p>{gap.copy}</p></div><strong>{gap.points?`+${gap.points} pts`:"Setup"}</strong></article>)}</aside>
    </div>
    <section className={`evac-simulation ${simulation?"has-result":""}`}><div className="simulation-copy"><span className="simulation-icon"><Icon name="route"/></span><div><span className="kicker">HOUSEHOLD IMPACT SIMULATION</span><h3>How prepared are we if evacuation happens right now?</h3><p>Test your current people, pet, communication, vehicle, and supply readiness together.</p></div></div><Button onClick={()=>setSimulation(!simulation)}>{simulation?"Close results":"Run Evacuation Simulation"} <Icon name="arrow"/></Button>
      {simulation&&<div className="simulation-result"><div className="success-gauge"><strong>{success}%</strong><span>estimated evacuation readiness</span></div><div className="simulation-checks">{checks.map(([label,value,t])=><div key={label}><span className={`sim-dot ${t}`}/><b>{label}</b><strong>{value}</strong></div>)}</div><div className="simulation-verdict"><Icon name="spark"/><p><b>Primary constraint: {weakest[0].toLowerCase()}.</b> {a.gaps[0]?`${a.gaps[0].title}: ${a.gaps[0].copy}`:"No gaps found. Keep checking supplies every six months."}</p></div></div>}
    </section>
  </div>;
}

function PeopleModule() {
  const user = useCurrentUser();
  const { profile, update } = useHousehold();
  const owner:Member={id:OWNER_ID,name:user.firstName,...profile.owner};
  const members=[owner,...profile.members];
  const nameOf=(id:string)=>members.find(member=>member.id===id)?.name??"Removed member";
  const [draggedRole,setDraggedRole]=useState("");
  const [editing,setEditing]=useState<string|null>(null); // member id, or "new"
  const assign=(role:string,memberId:string)=>update(p=>({...p,roles:{...p.roles,[role]:memberId}}));
  const unassign=(role:string)=>update(p=>{const roles={...p.roles};delete roles[role];return {...p,roles}});
  const saveMember=(m:Member)=>update(p=>m.id===OWNER_ID
    ?{...p,owner:{type:m.type,age:m.age,supportNeeds:m.supportNeeds,planReady:m.planReady}}
    :p.members.some(x=>x.id===m.id)?{...p,members:p.members.map(x=>x.id===m.id?m:x)}:{...p,members:[...p.members,m]});
  const removeMember=(id:string)=>update(p=>({...p,members:p.members.filter(m=>m.id!==id),roles:Object.fromEntries(Object.entries(p.roles).filter(([,v])=>v!==id))}));
  const assignedCount=ROLES.filter(role=>profile.roles[role]).length;
  return <div className="people-module">
    <div className="module-toolbar"><div><span className="kicker">HOUSEHOLD MAP</span><h3>{plural(members.length,"person")} in this preparedness plan</h3><p>Each person has a role, support needs, and a confirmed go-bag and plan.</p></div><Button onClick={()=>setEditing("new")} disabled={editing==="new"}>Add Person</Button></div>
    <div className="person-grid">{members.map(member=>{
      const isOwner=member.id===OWNER_ID;
      if(editing===member.id)return <article className="person-card editing" key={member.id}><h4>Edit {isOwner?"your details":member.name}</h4><MemberForm initial={member} isOwner={isOwner} onSave={m=>{saveMember(m);setEditing(null)}} onCancel={()=>setEditing(null)}/></article>;
      const status=member.planReady?"READY":member.supportNeeds?"NEEDS SUPPORT":"PLAN NEEDED";
      return <article className="person-card" key={member.id} onDragOver={event=>event.preventDefault()} onDrop={()=>{if(draggedRole)assign(draggedRole,member.id);setDraggedRole("")}}>
        <div className={`person-avatar avatar-${member.planReady?"green":member.supportNeeds?"orange":"blue"}`}>{isOwner?user.initials:initials(member.name)}</div>
        <div className="person-title"><div><h4>{member.name}{isOwner&&<small className="you-tag">You</small>}</h4><span>{memberLabel(member)}</span></div><Badge tone={member.planReady?"green":"orange"}>{status}</Badge></div>
        <div className="person-need"><Icon name={member.supportNeeds?"help":"shield"} size={15}/><span>{member.supportNeeds||"No support needs noted"}</span></div>
        <div className="person-actions"><button onClick={()=>saveMember({...member,planReady:!member.planReady})}>{member.planReady?"✓ Go-bag & plan ready":"Mark go-bag & plan ready"}</button><button onClick={()=>setEditing(member.id)}>Edit profile</button>{!isOwner&&<button className="danger-link" onClick={()=>removeMember(member.id)}>Remove</button>}</div>
      </article>;
    })}
    {editing==="new"&&<article className="person-card editing"><h4>Add a household member</h4><MemberForm submitLabel="Add person" onSave={m=>{saveMember(m);setEditing(null)}} onCancel={()=>setEditing(null)}/></article>}</div>
    <section className="role-board"><div className="role-board-head"><div><span className="kicker">EMERGENCY RESPONSIBILITIES</span><h3>Role coverage</h3><p>Drag a responsibility onto a household member card, or select an unassigned role to assign it to {owner.name}. Select an assigned role to clear it.</p></div><div className="coverage-score"><b>{assignedCount}/{ROLES.length}</b><span>complete</span></div></div><div className="role-list">{ROLES.map(role=>{
      const assigned=profile.roles[role];
      return <button draggable onDragStart={()=>setDraggedRole(role)} onClick={()=>assigned?unassign(role):assign(role,OWNER_ID)} className={assigned?"assigned":""} key={role}><span className="drag-handle">••</span><div><b>{role}</b><small>{assigned?`Assigned to ${nameOf(assigned)}`:"Unassigned · drag to a person"}</small></div>{assigned?<Icon name="check"/>:<Icon name="chevron"/>}</button>;
    })}</div></section>
  </div>;
}

function PetsModule() {
  const { profile, update } = useHousehold();
  const a = analyzeHousehold(profile);
  const [simulation,setSimulation]=useState(false);
  const [editing,setEditing]=useState<string|null>(null);
  const savePet=(pet:Pet)=>update(p=>({...p,pets:p.pets.some(x=>x.id===pet.id)?p.pets.map(x=>x.id===pet.id?pet:x):[...p.pets,pet]}));
  const removePet=(id:string)=>update(p=>({...p,pets:p.pets.filter(x=>x.id!==id)}));
  const toggle=(pet:Pet,check:keyof Pet["checks"])=>savePet({...pet,checks:{...pet.checks,[check]:!pet.checks[check]}});
  const allCarriers=profile.pets.every(pet=>pet.checks.carrier), allKits=profile.pets.every(pet=>pet.checks.supplyKit);
  const sim:[string,boolean][]=[["Family members",a.people===100],["Household supplies",a.resources>=75],["Pet supplies",allKits],["Pet transportation",allCarriers]];
  const blocker=sim.find(([,ok])=>!ok);
  return <div className="pets-module"><div className="module-toolbar"><div><span className="kicker">PET EVACUATION PROFILES</span><h3>Every pet needs a way out</h3><p>Track transportation, medical records, supplies, and a verified emergency contact for each animal.</p></div><Button variant="secondary" onClick={()=>setEditing("new")} disabled={editing==="new"}>Add Pet</Button></div>
    {profile.pets.length===0&&editing!=="new"&&<EmptyState icon="pet" title="No pets added" copy="Add your pets so ReadyCA can plan carriers, supplies, and vehicle space for them."/>}
    <div className="pet-grid">{profile.pets.map(pet=>{
      if(editing===pet.id)return <article className="pet-card editing" key={pet.id}><h4>Edit {pet.name}</h4><PetForm initial={pet} onSave={p=>{savePet(p);setEditing(null)}} onCancel={()=>setEditing(null)}/></article>;
      const score=petScore(pet);
      return <article className="pet-card" key={pet.id}><RemoveButton label={`Remove ${pet.name}`} onClick={()=>removePet(pet.id)}/><div className={`pet-portrait ${pet.species==="Cat"?"pet-cat":"pet-dog"}`}><Icon name="pet" size={32}/></div><div className="pet-card-head"><div><h4>{pet.name}</h4><span>{pet.species}{pet.age!=null?` · ${plural(pet.age,"year")}`:""}</span></div><strong>{score}%</strong></div><div className="progress"><i style={{width:`${score}%`}}/></div>
        <div className="pet-checks">{PET_CHECKS.map(([key,label])=><button className="pet-check" key={key} onClick={()=>toggle(pet,key)} aria-pressed={pet.checks[key]}><span className={pet.checks[key]?"done":"missing"}><Icon name={pet.checks[key]?"check":"close"} size={13}/> {label}</span></button>)}</div>
        <Button variant="secondary" onClick={()=>setEditing(pet.id)}>Edit profile</Button></article>;
    })}
    {editing==="new"&&<article className="pet-card editing"><h4>Add a pet</h4><PetForm submitLabel="Add pet" onSave={p=>{savePet(p);setEditing(null)}} onCancel={()=>setEditing(null)}/></article>}</div>
    {profile.pets.length>0&&<section className="pet-simulator"><div><span className="kicker">PET EVACUATION SIMULATOR</span><h3>What happens if evacuation occurs today?</h3></div><Button onClick={()=>setSimulation(!simulation)}>{simulation?"Reset simulation":"Run readiness check"} <Icon name="arrow"/></Button>{simulation&&<div className="pet-sim-result">{sim.map(([label,ready])=><div className={ready?"ready":"blocked"} key={label}><Icon name={ready?"check":"close"}/><span>{label}</span><b>{ready?"Ready":"Not ready"}</b></div>)}<p><Icon name={blocker?"help":"check"}/><span>{blocker?<><b>Evacuation readiness is limited by {blocker[0].toLowerCase()}.</b> {a.gaps.find(g=>g.title.includes("evacuation profile")||g.title.includes("plan"))?.copy??"Resolve this before the next high-risk day."}</>:<b>Your pets are ready to evacuate.</b>}</span></p></div>}</section>}
  </div>;
}

function TransportationModule() {
  const { profile, update } = useHousehold();
  const [primaryUnavailable,setPrimaryUnavailable]=useState(false);
  const [editing,setEditing]=useState<string|null>(null);
  const a=analyzeHousehold(profile);
  const backupOnly=analyzeHousehold({...profile,vehicles:profile.vehicles.slice(1)});
  const unavailable=primaryUnavailable&&profile.vehicles.length>0;
  const capacity=unavailable?a.seatsWithoutPrimary:a.seats;
  const score=unavailable?backupOnly.transportation:a.transportation;
  const saveVehicle=(v:Vehicle)=>update(p=>({...p,vehicles:p.vehicles.some(x=>x.id===v.id)?p.vehicles.map(x=>x.id===v.id?v:x):[...p.vehicles,v]}));
  const removeVehicle=(id:string)=>update(p=>({...p,vehicles:p.vehicles.filter(x=>x.id!==id)}));
  const makePrimary=(id:string)=>update(p=>({...p,vehicles:[...p.vehicles.filter(x=>x.id===id),...p.vehicles.filter(x=>x.id!==id)]}));
  const summary=profile.vehicles.length===0?"Add the vehicles your household would use to evacuate.":unavailable?(capacity>=a.seatsNeeded?"Your backup vehicles can still carry everyone.":"Without the primary vehicle, not everyone has a seat."):(capacity>=a.seatsNeeded?`Your vehicles have enough seats for everyone (${a.seatsNeeded} people and pets).`:"Your vehicles don't have enough seats for everyone.");
  return <div className="transport-module"><div className="vehicle-summary"><div><span className="kicker">VEHICLE READINESS</span><b>{score}%</b><p>{summary}</p></div><div className="capacity-visual"><span>CAPACITY REQUIRED</span><div><b>{a.seatsNeeded}</b><i>/</i><strong>{capacity}</strong><small>people + pets / seats</small></div><Badge tone={capacity>=a.seatsNeeded?"green":"orange"}>{capacity>=a.seatsNeeded?"CAPACITY SUFFICIENT":"CAPACITY RISK"}</Badge></div></div>
    <div className="module-toolbar"><div><span className="kicker">YOUR VEHICLES</span><h3>{plural(profile.vehicles.length,"vehicle")}</h3><p>The first vehicle is your primary evacuation vehicle. Keep fuel or charge above half during fire season.</p></div><Button variant="secondary" onClick={()=>setEditing("new")} disabled={editing==="new"}>Add Vehicle</Button></div>
    {profile.vehicles.length===0&&editing!=="new"&&<EmptyState icon="car" title="No vehicles added" copy="Add a vehicle so ReadyCA can check seating and fuel for your evacuation."/>}
    <div className="vehicle-grid">{profile.vehicles.map((v,i)=>{
      if(editing===v.id)return <article className="vehicle-card editing" key={v.id}><h4>Edit {v.name}</h4><VehicleForm initial={v} onSave={x=>{saveVehicle(x);setEditing(null)}} onCancel={()=>setEditing(null)}/></article>;
      const off=unavailable&&i===0, low=v.level<50;
      const levelLabel=v.power==="Electric"?"BATTERY LEVEL":v.power==="Hybrid"?"FUEL / CHARGE":"FUEL LEVEL";
      return <article className={`vehicle-card ${off?"unavailable":low?"warning":""}`} key={v.id}><RemoveButton label={`Remove ${v.name}`} onClick={()=>removeVehicle(v.id)}/><div className="vehicle-art"><Icon name="car" size={34}/><Badge tone={off?"gray":low?"orange":"green"}>{off?"UNAVAILABLE":low?(v.power==="Electric"?"CHARGE RECOMMENDED":"REFUEL RECOMMENDED"):"EVACUATION READY"}</Badge></div><h4>{v.name}</h4><span>{i===0?"Primary":"Backup"} vehicle · {plural(v.seats,"seat")} · {v.power}</span>
        <div className="energy-row"><div><span>{levelLabel}</span><b>{off?"—":`${v.level}%`}</b></div><input className="level-input" type="range" min={0} max={100} step={5} value={v.level} aria-label={`${v.name} ${levelLabel.toLowerCase()}`} onChange={e=>saveVehicle({...v,level:Number(e.target.value)})}/></div>
        <div className="person-actions">{i>0&&<button onClick={()=>makePrimary(v.id)}>Make primary</button>}<button onClick={()=>setEditing(v.id)}>Edit vehicle</button></div></article>;
    })}
    {editing==="new"&&<article className="vehicle-card editing"><h4>Add a vehicle</h4><VehicleForm submitLabel="Add vehicle" onSave={x=>{saveVehicle(x);setEditing(null)}} onCancel={()=>setEditing(null)}/></article>}</div>
    {profile.vehicles.length>0&&<section className="what-if"><div><span className="kicker">WHAT-IF SIMULATION</span><h3>What if the primary vehicle is unavailable?</h3><p>ReadyCA recalculates capacity and household readiness using only your backup vehicles.</p></div><button className={`simulation-toggle ${primaryUnavailable?"on":""}`} onClick={()=>setPrimaryUnavailable(!primaryUnavailable)}><i/><span>{primaryUnavailable?"Primary unavailable":"Primary available"}</span></button>{unavailable&&<div className="recalculation"><span><b>{plural(a.seatsWithoutPrimary,"seat")}</b> available capacity</span><span><b>{backupOnly.transportation-a.transportation} pts</b> vehicle readiness</span><strong>{a.seatsWithoutPrimary>=a.seatsNeeded?"Backup vehicles can carry everyone":"Not enough seats without the primary vehicle"}</strong></div>}</section>}
  </div>;
}

// Communication tree slots: one node per contact type, positioned by the existing node-a..d styles.
const CONTACT_SLOTS:[ContactKind,string,string,boolean][]=[["Emergency contact","node-a","EC",true],["Out-of-area contact","node-b","OA",true],["School / childcare","node-c","CH",false],["Neighbor","node-d","NB",false]];

function CommunicationModule() {
  const user = useCurrentUser();
  const { profile, update } = useHousehold();
  const a=analyzeHousehold(profile);
  const [stress,setStress]=useState(false);
  const [adding,setAdding]=useState<ContactKind|null>(null);
  const [meetingPoint,setMeetingPoint]=useState(profile.meetingPoint);
  useEffect(()=>setMeetingPoint(profile.meetingPoint),[profile.meetingPoint]);
  const addContact=(c:Contact)=>{update(p=>({...p,contacts:[...p.contacts,c]}));setAdding(null)};
  const removeContact=(id:string)=>update(p=>({...p,contacts:p.contacts.filter(c=>c.id!==id)}));
  const hasOutOfArea=profile.contacts.some(c=>c.kind==="Out-of-area contact");
  return <div className="communication-module"><div className="comm-summary"><div><span className="kicker">COMMUNICATION READINESS</span><b>{a.communication}%</b><p>{stress?"Cell service outage simulated. Text, messaging, and radio backups remain available.":a.communication===100?"Your contact network and meeting point are complete.":"Your contact network has gaps. Complete the items below to make sure everyone can reconnect."}</p></div><div className="comm-checklist">{a.commChecks.map(([label,ready])=><span className={ready?"ready":"missing"} key={label}><Icon name={ready?"check":"close"} size={13}/>{label}</span>)}</div></div>
    <section className="network-builder"><div className="network-head"><div><span className="kicker">COMMUNICATION TREE</span><h3>Your emergency contact network</h3></div><Button variant="secondary" onClick={()=>setAdding("Emergency contact")}>Add Contact</Button></div><div className="network-canvas"><div className="network-lines"/><div className="network-node root-node"><span>{user.initials}</span><b>{user.firstName}</b><small>Plan owner</small></div>
      {CONTACT_SLOTS.map(([kind,slot,abbr,recommended])=>{
        const matches=profile.contacts.filter(c=>c.kind===kind);
        const first=matches[0];
        if(!first)return <button className={`network-node ${slot} node-missing`} key={kind} onClick={()=>setAdding(kind)}><span>+</span><b>Add {kind.toLowerCase()}</b><small>{recommended?"Recommended":"Optional"}</small></button>;
        return <div className={`network-node ${slot}`} key={kind}><span>{abbr}</span><b>{kind}</b><small>{first.name}{first.detail?` · ${first.detail}`:""}{matches.length>1?` +${matches.length-1}`:""}</small></div>;
      })}</div>
      {adding&&<div className="hh-inline"><h4>Add a contact</h4><ContactForm key={adding} kind={adding} submitLabel="Add contact" onSave={addContact} onCancel={()=>setAdding(null)}/></div>}
      {profile.contacts.length>0&&<ul className="hh-list">{profile.contacts.map(c=><li key={c.id}><span className="hh-list-initials">{initials(c.name)}</span><div><b>{c.name}</b><small>{c.kind}{c.detail?` · ${c.detail}`:""}</small></div><RemoveButton label={`Remove ${c.name}`} onClick={()=>removeContact(c.id)}/></li>)}</ul>}
      <form className="hh-form hh-meeting" onSubmit={e=>{e.preventDefault();update(p=>({...p,meetingPoint:tidy(meetingPoint)}))}}><label className="hh-wide">Emergency meeting point<input value={meetingPoint} maxLength={80} placeholder="e.g. Library parking lot on Main St" onChange={e=>setMeetingPoint(e.target.value)}/></label><FormActions submitLabel={profile.meetingPoint&&tidy(meetingPoint)===profile.meetingPoint?"Saved":"Save meeting point"}/></form>
    </section>
    {!hasOutOfArea&&<div className="comm-gap"><span><Icon name="help"/></span><div><b>No out-of-area emergency contact</b><p>Local networks may be congested or unavailable during a regional emergency.</p></div><strong>+4 pts</strong><Button onClick={()=>setAdding("Out-of-area contact")}>Quick fix</Button></div>}
    <section className="stress-test"><div><span className="kicker">COMMUNICATION STRESS TEST</span><h3>Cell service unavailable</h3><p>See which contact methods remain reliable when normal voice service fails.</p></div><button className={`simulation-toggle ${stress?"on":""}`} onClick={()=>setStress(!stress)}><i/><span>{stress?"Outage active":"Run stress test"}</span></button>{stress&&<div className="method-results">{[["Text message",true],["WhatsApp",true],["Emergency radio",true],["Voice call",false]].map(([method,works])=><span className={works?"works":"fails"} key={method as string}><Icon name={works?"check":"close"}/><b>{method as string}</b><small>{works?"Available":"Unavailable"}</small></span>)}</div>}</section>
  </div>;
}

function SaveStatus({onSignIn}:{onSignIn:()=>void}) {
  const { saveState, saveError } = useHousehold();
  if(saveState==="local")return <div className="save-status local"><Icon name="help" size={15}/><span>You're exploring a sample household. Changes aren't saved.</span><Button variant="secondary" onClick={onSignIn}>Sign in to save</Button></div>;
  if(saveState==="error")return <div className="save-status error" role="alert"><Icon name="close" size={15}/><span>{saveError?.startsWith("Couldn't")?saveError:`Couldn't save your household${saveError?` (${saveError})`:""}. Your latest changes may be lost.`}</span></div>;
  return <div className={`save-status ${saveState}`} aria-live="polite"><Icon name={saveState==="saving"?"clock":"check"} size={15}/><span>{saveState==="saving"?"Saving…":"All changes saved to your account"}</span></div>;
}

function formatDay(iso:string){return new Date(`${iso}T12:00:00`).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"})}

function Household({onSignIn}:{onSignIn:()=>void}) {
  const { profile, update } = useHousehold();
  const a=analyzeHousehold(profile);
  const [section,setSection]=useState("Overview");
  const [expandedCategory,setExpandedCategory]=useState("Safety Equipment");
  const [editingItem,setEditingItem]=useState<string|null>(null);
  const groups:Record<string,[string,IconName]>={
    Overview:["Command center","grid"], People:["People","users"], Pets:["Pets","pet"],
    Transportation:["Transportation","car"], Communication:["Communication","phone"], Resources:["Household resources","box"],
  };
  const statusOf=(name:string)=>profile.resources[name]?.status??"missing";
  const setResource=(name:string,change:Partial<HouseholdProfile["resources"][string]>)=>update(p=>({...p,resources:{...p.resources,[name]:{...p.resources[name],...change,updatedAt:new Date().toLocaleDateString("en-CA")}}})); // local YYYY-MM-DD, not UTC
  const completion=a.resources;
  const resourceScore=Math.round(a.resources/100*25);
  const gaps=ALL_RESOURCES.filter(item=>statusOf(item.name)!=="ready");
  return <div><PageTitle kicker="PERSONALIZATION" title="Tell us about your household" copy="Your household profile helps ReadyCA personalize evacuation recommendations and identify preparedness gaps."/>
    <div className="profile-progress card"><div><b>Your household profile is {a.completeness}% complete</b><span>{a.missingDetails?`Complete ${plural(a.missingDetails,"more detail")} to improve your recommendations.`:"Every detail is in place. Review it whenever your household changes."}</span></div><div className="progress"><i style={{width:`${a.completeness}%`}}/></div></div>
    <div className="profile-layout"><aside className="profile-nav">{Object.entries(groups).map(([key,[label,icon]])=><button className={section===key?"active":""} onClick={()=>setSection(key)} key={key}><Icon name={icon}/><span>{label}</span><Icon name="chevron" size={14}/></button>)}</aside>
    <section className={`card form-card ${section==="Resources"?"resource-inventory-card":""} ${section!=="Resources"?"household-module-card":""}`}><div className="card-heading"><div><Badge tone="blue">{section==="Resources"?"READINESS INVENTORY":section==="Overview"?"DIGITAL HOUSEHOLD TWIN":"INTERACTIVE HOUSEHOLD MODEL"}</Badge><h2>{groups[section][0]}</h2><p>{section==="Resources"?"Track what is ready, what needs attention, and where critical supplies are stored.":section==="Overview"?"A live model of the people, pets, vehicles, communication systems, and resources your household depends on.":"Update readiness visually and see how each change affects your evacuation plan."}</p></div><Icon name={groups[section][1]} size={28}/></div>
      {section==="Resources"?<div className="resource-inventory">
        <div className="inventory-summary">
          <div className="inventory-completion"><div className="inventory-ring" style={{"--inventory-progress":`${completion*3.6}deg`} as React.CSSProperties}><strong>{completion}%</strong><span>complete</span></div><div><span className="kicker">HOUSEHOLD RESOURCE READINESS</span><h3>{completion>=90?"Your essential supplies are ready":completion>=60?"Your essential supplies are nearly ready":"Start building your emergency supplies"}</h3><p>{a.resourceReady} of {a.resourceTotal} tracked resources are ready. Review the priority gaps below to strengthen your plan.</p></div></div>
          <div className="resource-score"><span>RESOURCE READINESS</span><div><b>{resourceScore}</b><small>/ 25</small></div><p>Contributes directly to your overall readiness score.</p><button onClick={()=>setExpandedCategory("Emergency Supplies")}>View score contribution <Icon name="arrow" size={14}/></button></div>
        </div>

        <div className="inventory-toolbar"><div><span className="kicker">INVENTORY BY CATEGORY</span><h3>Preparedness inventory</h3></div><div className="inventory-legend"><span><i className="ready"/>Ready</span><span><i className="attention"/>Needs attention</span><span><i className="missing"/>Missing</span></div></div>
        <div className="inventory-categories">{RESOURCE_CATALOG.map(category=>{
          const open=expandedCategory===category.name;
          const categoryReady=category.items.filter(item=>statusOf(item.name)==="ready").length;
          return <section className={`inventory-category ${open?"open":""}`} key={category.name}>
            <button className="inventory-category-head" onClick={()=>setExpandedCategory(open?"":category.name)}>
              <span className="category-icon"><Icon name={category.icon}/></span><span><b>{category.name}</b><small>{categoryReady} of {category.items.length} ready</small></span><div className="mini-completion"><i style={{width:`${categoryReady/category.items.length*100}%`}}/></div><Icon name="chevron" size={16}/>
            </button>
            {open&&<div className="inventory-items">{category.items.map(item=>{
              const state=profile.resources[item.name];
              const status=state?.status??"missing";
              if(editingItem===item.name)return <ResourceEditor key={item.name} name={item.name} state={state} onSave={change=>{setResource(item.name,change);setEditingItem(null)}} onCancel={()=>setEditingItem(null)}/>;
              return <article className={`inventory-item status-${status}`} key={item.name}>
                <span className="inventory-status">{status==="ready"?<Icon name="check" size={14}/>:status==="attention"?<Icon name="clock" size={14}/>:<Icon name="close" size={14}/>}</span>
                <div className="inventory-item-main"><div><b>{item.name}</b><span className={`status-label ${status}`}>{status==="ready"?"Ready":status==="attention"?"Needs attention":"Missing"}</span></div><p><Icon name="pin" size={13}/>{state?.location||(status==="missing"?"Not in inventory":"Storage location not set")}</p><small><Icon name="clock" size={12}/>{state?.updatedAt?`Updated ${formatDay(state.updatedAt)}`:item.why}</small></div>
                <div className="inventory-quantity"><span>QUANTITY</span><b>{status==="missing"||!state?.quantity?"—":state.quantity}</b></div>
                {status==="ready"?<button className="inventory-more" onClick={()=>setEditingItem(item.name)}>Update</button>:<button className="inventory-fix" onClick={()=>setResource(item.name,{status:"ready"})}>Mark ready</button>}
              </article>;
            })}</div>}
          </section>;
        })}</div>

        <section className="gap-analysis"><div className="gap-heading"><div><span className="kicker">AUTOMATED GAP ANALYSIS</span><h3>{plural(gaps.length,"resource gap")} need{gaps.length===1?"s":""} your attention</h3><p>Prioritized by readiness impact for your household.</p></div><span className="ai-grounded"><Icon name="spark" size={15}/> Profile-informed</span></div>
          <div className="gap-grid">{[...gaps].sort((x,y)=>y.impact-x.impact).slice(0,3).map(item=><article className={`gap-card ${statusOf(item.name)}`} key={item.name}><div><span className="gap-icon"><Icon name={statusOf(item.name)==="attention"?"clock":"box"}/></span><Badge tone="orange">{statusOf(item.name)==="attention"?"CHECK QUANTITY":"MISSING ITEM"}</Badge></div><h4>{item.name}</h4><p>{item.why}</p><div className="gap-impact"><span>Readiness impact</span><b>+{item.impact} pts</b></div><Button variant="secondary" onClick={()=>setResource(item.name,{status:"ready"})}>{statusOf(item.name)==="attention"?"Update supply":"Add to inventory"} <Icon name="arrow" size={14}/></Button></article>)}</div>
          {gaps.length===0&&<div className="all-ready"><Icon name="check"/><div><b>Your tracked resources are ready</b><span>Continue checking expiration dates and inspecting supplies every six months.</span></div></div>}
        </section>
      </div>:section==="Overview"?<HouseholdOverview/>:section==="People"?<PeopleModule/>:section==="Pets"?<PetsModule/>:section==="Transportation"?<TransportationModule/>:<CommunicationModule/>}
      {section==="Resources"&&<div className="insight"><Icon name="spark"/><div><b>Inventory insights improve your plan</b><span>ReadyCA uses your resource status to surface missing supplies, expiration risks, and score opportunities.</span></div></div>}
      <SaveStatus onSignIn={onSignIn}/>
    </section></div>
  </div>;
}

function ResourceEditor({name,state,onSave,onCancel}:{name:string;state?:HouseholdProfile["resources"][string];onSave:(change:{status:ResourceStatus;quantity:string;location:string})=>void;onCancel:()=>void}) {
  const [status,setStatus]=useState<ResourceStatus>(state?.status??"ready");
  const [quantity,setQuantity]=useState(state?.quantity??"");
  const [location,setLocation]=useState(state?.location??"");
  return <article className="inventory-item editing"><form className="hh-form" onSubmit={e=>{e.preventDefault();onSave({status,quantity:tidy(quantity),location:tidy(location)})}}>
    <label className="hh-wide"><b>{name}</b></label>
    <label>Status<select value={status} onChange={e=>setStatus(e.target.value as ResourceStatus)}><option value="ready">Ready</option><option value="attention">Needs attention</option><option value="missing">Missing</option></select></label>
    <label>Quantity<input value={quantity} maxLength={20} placeholder="e.g. 6 gal" onChange={e=>setQuantity(e.target.value)}/></label>
    <label>Stored at<input value={location} maxLength={60} placeholder="e.g. Garage shelf" onChange={e=>setLocation(e.target.value)}/></label>
    <FormActions onCancel={onCancel} submitLabel="Save"/>
  </form></article>;
}

// ---- Readiness Advisor: a guided chat over a curated question bank (lib/advisor.ts) ----

type ChatMessage = { id: number; role: "user" | "ai"; text?: string; questionId?: string; answer?: AdvisorAnswer; fallback?: boolean };
const FALLBACK_SUGGESTIONS = ["first", "missing", "score-calc"];

function AdvisorReply({message,asked,onAsk,county}:{message:ChatMessage;asked:Set<string>;onAsk:(id:string)=>void;county:string}) {
  const q = message.questionId ? QUESTION_BY_ID[message.questionId] : null;
  // After an unmatched question, always offer something: unasked questions first, then the defaults.
  const pool = q ? q.related : [...FALLBACK_SUGGESTIONS, ...ADVISOR_QUESTIONS.map(x => x.id)];
  const unasked = [...new Set(pool)].filter(id => !asked.has(id));
  const followUps = (q || unasked.length ? unasked : FALLBACK_SUGGESTIONS).slice(0, 3);
  return <div className="message ai-message">
    {message.fallback
      ? <p>I don't have an answer for that yet. I can help with common questions about ReadyCA and your household plan, like these:</p>
      : message.answer && <>{message.answer.paragraphs.map(p => <p key={p}>{p}</p>)}{message.answer.list && <ul>{message.answer.list.map(item => <li key={item}>{item}</li>)}</ul>}{message.answer.after?.map(p => <p key={p}>{p}</p>)}</>}
    {q && <div className="citation"><Icon name="shield" size={14}/> {q.category === "Your plan" ? `Personalized from your household profile · CAL FIRE, Ready.gov${county ? `, ${county} OES` : ""}` : "ReadyCA preparedness guide"}</div>}
    {followUps.length > 0 && <div className="follow-ups">{!message.fallback && <span>Related questions</span>}{followUps.map(id => <button key={id} onClick={() => onAsk(id)}>{QUESTION_BY_ID[id].question}</button>)}</div>}
  </div>;
}

function Advisor({score}:{score:number}) {
  const { readiness } = useReadiness();
  const user = useCurrentUser();
  const { profile } = useHousehold();
  const [messages,setMessages]=useState<ChatMessage[]>([]);
  const [typing,setTyping]=useState(false);
  const [draft,setDraft]=useState("");
  const [category,setCategory]=useState<AdvisorQuestion["category"]>("Your plan");
  const nextId=useRef(1);
  const replyTimer=useRef<number|undefined>(undefined);
  const log=useRef<HTMLDivElement>(null);
  const asked=new Set(messages.filter(m=>m.role==="ai"&&m.questionId).map(m=>m.questionId!));
  const county=countyLabel(profile);

  useEffect(()=>{log.current?.scrollTo({top:log.current.scrollHeight,behavior:"smooth"})},[messages,typing]);
  useEffect(()=>()=>window.clearTimeout(replyTimer.current),[]);

  const send=(userText:string,question:AdvisorQuestion|null)=>{
    if(typing||!userText.trim())return;
    const id=nextId.current; nextId.current+=2;
    setMessages(m=>[...m,{id,role:"user",text:userText.trim()}]);
    setTyping(true);
    // Answer from the profile as it is when the question is asked, after a short "typing" pause.
    const ctx={profile,score,firstName:user.firstName,signedIn:user.signedIn};
    replyTimer.current=window.setTimeout(()=>{
      setTyping(false);
      setMessages(m=>[...m,question?{id:id+1,role:"ai",questionId:question.id,answer:question.answer(ctx)}:{id:id+1,role:"ai",fallback:true}]);
    },650);
  };
  const ask=(questionId:string)=>{const q=QUESTION_BY_ID[questionId];send(q.question,q)};
  const submit=()=>{send(draft,matchQuestion(draft));setDraft("")};

  return <div><PageTitle kicker="EVIDENCE-GROUNDED GUIDANCE" title="AI Readiness Advisor" copy="Ask common questions about ReadyCA and get answers personalized to your household profile and readiness score."/>
    <div className="grounded"><Icon name="shield"/> Grounded in your household profile + verified sources</div>
    <div className="advisor-layout"><section className="card chat">
      <div className="advisor-intro"><div className="ai-mark"><Icon name="spark"/></div><div><b>ReadyCA Advisor</b><span>Guided answers · personalized to your household</span></div>{messages.length>0&&<button className="text-button chat-clear" onClick={()=>{window.clearTimeout(replyTimer.current);setTyping(false);setMessages([])}}>Clear chat</button>}</div>
      <div className="chat-log" ref={log} role="log" aria-live="polite" aria-label="Advisor conversation">
        <div className="message ai-message"><p>Hi {user.firstName}! I answer common questions about ReadyCA and your household's wildfire plan. Choose a question below or type your own.</p></div>
        {messages.map(m=>m.role==="user"?<div className="message user-message" key={m.id}>{m.text}</div>:<AdvisorReply key={m.id} message={m} asked={asked} onAsk={ask} county={county}/>)}
        {typing&&<div className="message ai-message typing" aria-label="Advisor is typing"><i/><i/><i/></div>}
      </div>
      <div className="suggestions">
        <div className="suggestion-tabs" role="tablist">{(["Your plan","About ReadyCA"] as const).map(c=><button role="tab" aria-selected={category===c} className={category===c?"active":""} onClick={()=>setCategory(c)} key={c}>{c==="About ReadyCA"?"Frequently asked":"Your plan"}</button>)}</div>
        {ADVISOR_QUESTIONS.filter(q=>q.category===category).map(q=><button className={asked.has(q.id)?"asked":""} disabled={typing} onClick={()=>ask(q.id)} key={q.id}>{asked.has(q.id)&&<Icon name="check" size={11}/>}{q.question}</button>)}
      </div>
      <form className="chat-input" onSubmit={e=>{e.preventDefault();submit()}}><input value={draft} maxLength={200} placeholder="Ask about your readiness plan..." aria-label="Ask the advisor a question" onChange={e=>setDraft(e.target.value)}/><button type="submit" aria-label="Send" disabled={typing||!draft.trim()}><Icon name="arrow"/></button></form>
    </section><aside className="advisor-recs"><span className="kicker">RECOMMENDED FOR YOU</span><h2>Turn guidance into action</h2>{readiness.next.length===0?<p className="next-empty"><Icon name="check"/> Every task in your plan is done.</p>:readiness.next.slice(0,2).map(t=><article className="card advisor-card" key={t.id}><Badge tone="orange">{t.category.toUpperCase()}</Badge><h3>{t.title}</h3><div><span>Why this matters</span><p>{t.why}</p></div><div className="impact"><span>Estimated effort <b>{t.time}</b></span><span>Readiness impact <b>+{scoreGain(readiness,t)} pts</b></span></div><div className="source"><Icon name="shield" size={14}/> Verified · {t.source}</div><TaskAction task={t} compact/></article>)}</aside></div>
    <div className="ai-disclaimer"><b>Advisor answers are not emergency alerts.</b> They explain preparedness guidance and never replace evacuation orders. Follow local authorities during an emergency.</div>
  </div>;
}

// ---- Emergency Decision Game: five practice modes (content in lib/games.ts) ----

const GAME_MODES:{id:string;title:string;copy:string;icon:IconName}[]=[
  {id:"scenarios",title:"Scenario Decisions",copy:"Make the right call as a fire approaches.",icon:"flame"},
  {id:"bag",title:"Go-Bag Challenge",copy:"Pack the essentials with limited space.",icon:"box"},
  {id:"steps",title:"Evacuation Steps",copy:"Put the evacuation steps in order.",icon:"route"},
  {id:"myths",title:"Myth or Fact",copy:"Separate wildfire myths from facts.",icon:"help"},
  {id:"alerts",title:"Alert Match",copy:"Match each alert to what it means.",icon:"bell"},
];

// Best scores are a per-browser convenience only, so storage failures are ignored.
function loadBestScores():Record<string,number>{try{return JSON.parse(localStorage.getItem("readyca-game-best")??"{}")}catch{return {}}}

function GameResult({score,total,onReplay,children}:{score:number;total:number;onReplay:()=>void;children?:ReactNode}) {
  const pct=Math.round(score/total*100);
  return <div className="game-result"><div className="game-result-score"><b>{score}</b><span>/ {total}</span></div><h2>{pct===100?"Perfect score!":pct>=70?"Strong preparedness":"Keep practicing"}</h2><p>{pct===100?"You know exactly what to do.":pct>=70?"You got most of these right. Review the ones you missed.":"Each round builds the instincts you'll need. Review the explanations and try again."}</p>{children}<Button onClick={onReplay}>Play again <Icon name="arrow"/></Button></div>;
}

function ScenarioGame({onFinish}:{onFinish:(score:number,total:number)=>void}) {
  const [step,setStep]=useState(0),[selected,setSelected]=useState<number|null>(null),[points,setPoints]=useState(0),[done,setDone]=useState(false);
  const [timed,setTimed]=useState(false),[seconds,setSeconds]=useState(30);
  useEffect(()=>{if(!timed||selected!==null||done)return;const timer=window.setInterval(()=>setSeconds(s=>{if(s<=1){window.clearInterval(timer);setSelected(-1);return 0}return s-1}),1000);return()=>window.clearInterval(timer)},[timed,selected,step,done]);
  const s=SCENARIOS[step];
  const pick=(i:number)=>{if(selected!==null)return;setSelected(i);if(i===s.correct)setPoints(p=>p+1)};
  const next=()=>{setSeconds(30);if(step<SCENARIOS.length-1){setStep(x=>x+1);setSelected(null)}else{setDone(true);onFinish(points,SCENARIOS.length)}};
  const replay=()=>{setStep(0);setSelected(null);setPoints(0);setSeconds(30);setDone(false)};
  if(done)return <section className="card game-card"><GameResult score={points} total={SCENARIOS.length} onReplay={replay}/></section>;
  return <section className={`card game-card pressure-${Math.ceil(seconds/10)}`}><div className="smoke-layer"/><div className="game-top"><div><Badge tone="orange">SCENARIO {String(step+1).padStart(2,"0")}</Badge><Badge tone="gray">{s.level.toUpperCase()}</Badge></div><div className="timer-control"><button className={timed?"on":""} onClick={()=>{setTimed(!timed);setSeconds(30)}}><Icon name="clock" size={14}/> Time pressure {timed?"on":"off"}</button>{timed&&<span className={seconds<=10?"urgent":""}>{seconds}s</span>}<span>Score: <b>{points} / {step+(selected!==null?1:0)}</b></span></div></div><div className="scenario-map"><div className="scenario-fire"><Icon name="flame"/><i/></div><div className="scenario-home"><Icon name="home"/></div><div className="scenario-road"/></div><div className="scenario-progress">{SCENARIOS.map((_,i)=><i className={i<=step?"active":""} key={i}/>)}</div><h2>{s.q}</h2><div className="answers">{s.opts.map((o,i)=><button className={selected===null?"":i===s.correct?"correct":i===selected?"wrong":"dim"} onClick={()=>pick(i)} key={o}><span>{String.fromCharCode(65+i)}</span><b>{o}</b>{selected!==null&&i===s.correct&&<Icon name="check"/>}</button>)}</div>
    {selected!==null&&<div className={`explanation ${selected===s.correct?"correct":"review"}`}><div><Icon name={selected===s.correct?"check":"help"}/></div><div><b>{selected===s.correct?"Correct":selected===-1?"Time expired — review the safest action":"Good practice — review this choice"}</b><h3>Preparedness principle</h3><p>{s.why}</p><div className="source"><Icon name="shield" size={14}/> Verified principle · CAL FIRE Ready for Wildfire</div></div></div>}
    <div className="game-actions"><span>Preparedness level: <b>{points>=Math.ceil(SCENARIOS.length*0.7)?"Strong":"Building"}</b></span><Button onClick={next} disabled={selected===null}>{step===SCENARIOS.length-1?"See final score":"Next scenario"} <Icon name="arrow"/></Button></div>
  </section>;
}

function GoBagGame({onFinish}:{onFinish:(score:number,total:number)=>void}) {
  const { profile } = useHousehold();
  const [round,setRound]=useState(0);
  const items=useMemo(()=>shuffle(bagItems(profile)),[profile,round]);
  const slots=items.filter(i=>i.essential).length;
  const [packed,setPacked]=useState<string[]>([]);
  const [checked,setChecked]=useState(false);
  const score=items.filter(i=>i.essential&&packed.includes(i.name)).length;
  const toggle=(name:string)=>{if(checked)return;setPacked(p=>p.includes(name)?p.filter(x=>x!==name):p.length<slots?[...p,name]:p)};
  const check=()=>{setChecked(true);onFinish(score,slots)};
  const replay=()=>{setPacked([]);setChecked(false);setRound(r=>r+1)};
  const missed=items.filter(i=>i.essential&&!packed.includes(i.name));
  return <section className="card game-card">
    <div className="game-top"><div><Badge tone="orange">GO-BAG CHALLENGE</Badge><Badge tone="gray">{plural(slots,"slot")}</Badge></div><span>Packed: <b>{packed.length} / {slots}</b></span></div>
    <h2>An evacuation warning was just issued. Your bag has room for {slots} items. What do you pack?</h2>
    <p className="game-hint">Items marked for your household appear when your profile includes pets, children, or support needs.</p>
    <div className="answers bag-grid">{items.map(item=>{
      const isPacked=packed.includes(item.name);
      const cls=!checked?(isPacked?"packed":""):item.essential?(isPacked?"correct":"missed"):isPacked?"wrong":"dim";
      return <button className={cls} onClick={()=>toggle(item.name)} aria-pressed={isPacked} disabled={!checked&&!isPacked&&packed.length>=slots} key={item.name}><span>{isPacked?<Icon name="check" size={14}/>:<Icon name="box" size={14}/>}</span><b>{item.name}{checked&&<small>{item.why}</small>}</b></button>;
    })}</div>
    {checked?<GameResult score={score} total={slots} onReplay={replay}>{missed.length>0&&<div className="explanation review"><div><Icon name="help"/></div><div><b>Essentials you left behind</b>{missed.map(m=><p key={m.name}><b>{m.name}:</b> {m.why}</p>)}</div></div>}</GameResult>
      :<div className="game-actions"><span>{packed.length<slots?`${plural(slots-packed.length,"slot")} left`:"Bag full"}</span><Button onClick={check} disabled={packed.length===0}>Check my bag <Icon name="arrow"/></Button></div>}
  </section>;
}

function StepsGame({onFinish}:{onFinish:(score:number,total:number)=>void}) {
  const [round,setRound]=useState(0);
  const pool=useMemo(()=>shuffle(EVACUATION_STEPS.map(s=>s.step)),[round]);
  const [order,setOrder]=useState<string[]>([]);
  const [checked,setChecked]=useState(false);
  const correctAt=(i:number)=>order[i]===EVACUATION_STEPS[i].step;
  const score=order.filter((_,i)=>correctAt(i)).length;
  const check=()=>{setChecked(true);onFinish(score,EVACUATION_STEPS.length)};
  const replay=()=>{setOrder([]);setChecked(false);setRound(r=>r+1)};
  return <section className="card game-card">
    <div className="game-top"><div><Badge tone="orange">EVACUATION STEPS</Badge><Badge tone="gray">ORDERING</Badge></div><span>Placed: <b>{order.length} / {EVACUATION_STEPS.length}</b></span></div>
    <h2>An evacuation warning is issued for your neighborhood. Put these steps in the recommended order.</h2>
    <div className="steps-layout">
      <div><span className="kicker">YOUR PLAN</span><ol className="step-order">{EVACUATION_STEPS.map((_,i)=>{const item=order[i];return <li key={i} className={!item?"empty":checked?(correctAt(i)?"correct":"wrong"):""}><span>{i+1}</span>{item?<button disabled={checked} onClick={()=>setOrder(o=>o.filter(x=>x!==item))} aria-label={`Remove ${item}`}>{item}{!checked&&<Icon name="close" size={12}/>}</button>:<em>Select a step</em>}</li>})}</ol></div>
      <div><span className="kicker">STEPS</span><div className="step-pool">{pool.filter(s=>!order.includes(s)).map(s=><button key={s} onClick={()=>setOrder(o=>[...o,s])}>{s}</button>)}{order.length===EVACUATION_STEPS.length&&!checked&&<p className="game-hint">All steps placed. Select a step in your plan to move it back.</p>}</div></div>
    </div>
    {checked?<GameResult score={score} total={EVACUATION_STEPS.length} onReplay={replay}><div className="explanation correct"><div><Icon name="route"/></div><div><b>Recommended order</b>{EVACUATION_STEPS.map((s,i)=><p key={s.step}><b>{i+1}. {s.step}.</b> {s.why}</p>)}<div className="source"><Icon name="shield" size={14}/> CAL FIRE Ready, Set, Go!</div></div></div></GameResult>
      :<div className="game-actions"><span>Select steps in the order you'd do them.</span><Button onClick={check} disabled={order.length<EVACUATION_STEPS.length}>Check my order <Icon name="arrow"/></Button></div>}
  </section>;
}

function MythGame({onFinish}:{onFinish:(score:number,total:number)=>void}) {
  const [round,setRound]=useState(0);
  const deck=useMemo(()=>shuffle(MYTHS),[round]);
  const [index,setIndex]=useState(0),[answer,setAnswer]=useState<boolean|null>(null),[points,setPoints]=useState(0),[streak,setStreak]=useState(0),[done,setDone]=useState(false);
  const card=deck[index];
  const pick=(fact:boolean)=>{if(answer!==null)return;setAnswer(fact);if(fact===card.fact){setPoints(p=>p+1);setStreak(s=>s+1)}else setStreak(0)};
  const next=()=>{if(index<deck.length-1){setIndex(i=>i+1);setAnswer(null)}else{setDone(true);onFinish(points,deck.length)}};
  const replay=()=>{setRound(r=>r+1);setIndex(0);setAnswer(null);setPoints(0);setStreak(0);setDone(false)};
  if(done)return <section className="card game-card"><GameResult score={points} total={deck.length} onReplay={replay}/></section>;
  const right=answer!==null&&answer===card.fact;
  return <section className="card game-card">
    <div className="game-top"><div><Badge tone="orange">MYTH OR FACT</Badge><Badge tone="gray">{index+1} OF {deck.length}</Badge></div><span>Score: <b>{points}</b>{streak>=2&&<> · Streak <b>{streak}</b></>}</span></div>
    <div className="scenario-progress">{deck.map((_,i)=><i className={i<=index?"active":""} key={i}/>)}</div>
    <h2>“{card.statement}”</h2>
    <div className="answers myth-answers">{[false,true].map(fact=><button key={String(fact)} className={answer===null?"":fact===card.fact?"correct":fact===answer?"wrong":"dim"} onClick={()=>pick(fact)}><span>{fact?"F":"M"}</span><b>{fact?"Fact":"Myth"}</b>{answer!==null&&fact===card.fact&&<Icon name="check"/>}</button>)}</div>
    {answer!==null&&<div className={`explanation ${right?"correct":"review"}`}><div><Icon name={right?"check":"help"}/></div><div><b>{right?"Correct":"Not quite"} — it's a {card.fact?"fact":"myth"}</b><p>{card.why}</p></div></div>}
    <div className="game-actions"><span>Answer quickly to build a streak.</span><Button onClick={next} disabled={answer===null}>{index===deck.length-1?"See final score":"Next statement"} <Icon name="arrow"/></Button></div>
  </section>;
}

function AlertMatchGame({onFinish}:{onFinish:(score:number,total:number)=>void}) {
  const [round,setRound]=useState(0);
  const meanings=useMemo(()=>shuffle(ALERTS.map(a=>a.meaning)),[round]);
  const terms=useMemo(()=>shuffle(ALERTS.map(a=>a.term)),[round]);
  const [selected,setSelected]=useState<string|null>(null);
  const [matched,setMatched]=useState<string[]>([]);
  const [missed,setMissed]=useState<string[]>([]); // terms matched wrong at least once
  const [wrongFlash,setWrongFlash]=useState<string|null>(null);
  const done=matched.length===ALERTS.length;
  const score=ALERTS.length-missed.length;
  const choose=(meaning:string)=>{
    if(!selected||done)return;
    if(ALERTS.find(a=>a.term===selected)?.meaning===meaning){
      const next=[...matched,selected];setMatched(next);setSelected(null);
      if(next.length===ALERTS.length)onFinish(ALERTS.length-missed.length,ALERTS.length);
    }else{
      if(!missed.includes(selected))setMissed(m=>[...m,selected]);
      setWrongFlash(meaning);window.setTimeout(()=>setWrongFlash(null),600);
    }
  };
  const replay=()=>{setRound(r=>r+1);setSelected(null);setMatched([]);setMissed([]);setWrongFlash(null)};
  const termFor=(meaning:string)=>ALERTS.find(a=>a.meaning===meaning)!.term;
  return <section className="card game-card">
    <div className="game-top"><div><Badge tone="orange">ALERT MATCH</Badge><Badge tone="gray">KNOW YOUR ALERTS</Badge></div><span>Matched: <b>{matched.length} / {ALERTS.length}</b></span></div>
    <h2>Select an alert, then select what it means.</h2>
    <div className="match-grid">
      <div className="match-col">{terms.map(t=><button key={t} className={matched.includes(t)?"correct":selected===t?"selected":""} disabled={matched.includes(t)||done} onClick={()=>setSelected(t)} aria-pressed={selected===t}>{matched.includes(t)&&<Icon name="check" size={14}/>}{t}</button>)}</div>
      <div className="match-col meanings">{meanings.map(m=>{const isMatched=matched.includes(termFor(m));return <button key={m} className={isMatched?"correct":wrongFlash===m?"wrong":""} disabled={isMatched||!selected||done} onClick={()=>choose(m)}>{isMatched&&<b>{termFor(m)}: </b>}{m}</button>})}</div>
    </div>
    {done?<GameResult score={score} total={ALERTS.length} onReplay={replay}><p className="game-hint">Score counts alerts matched correctly on the first try. Sign up for your county's official alerts so you get warnings and orders directly.</p></GameResult>
      :<div className="game-actions"><span>{selected?`Now select what “${selected}” means.`:"Select an alert to start."}</span></div>}
  </section>;
}

function DecisionGame() {
  const [mode,setMode]=useState("scenarios");
  const [best,setBest]=useState<Record<string,number>>(loadBestScores);
  const finish=(id:string)=>(score:number,total:number)=>{
    const pct=Math.round(score/total*100);
    setBest(current=>{
      if((current[id]??-1)>=pct)return current;
      const next={...current,[id]:pct};
      try{localStorage.setItem("readyca-game-best",JSON.stringify(next))}catch{/* best scores are optional */}
      return next;
    });
  };
  return <div className="game-page"><PageTitle kicker="PRACTICE UNDER PRESSURE" title="Wildfire Ready: Emergency Decision Game" copy="Build the instincts you'll need when a wildfire approaches. Choose a game mode."/>
    <div className="game-modes" role="tablist">{GAME_MODES.map(m=><button role="tab" aria-selected={mode===m.id} className={mode===m.id?"active":""} onClick={()=>setMode(m.id)} key={m.id}><span className="game-mode-icon"><Icon name={m.icon}/></span><b>{m.title}</b><small>{m.copy}</small>{best[m.id]!=null&&<em>Best: {best[m.id]}%</em>}</button>)}</div>
    {mode==="scenarios"&&<ScenarioGame onFinish={finish("scenarios")}/>}
    {mode==="bag"&&<GoBagGame onFinish={finish("bag")}/>}
    {mode==="steps"&&<StepsGame onFinish={finish("steps")}/>}
    {mode==="myths"&&<MythGame onFinish={finish("myths")}/>}
    {mode==="alerts"&&<AlertMatchGame onFinish={finish("alerts")}/>}
  </div>;
}

function Evidence() {
  const sources=[
    ["Keep an emergency kit ready for evacuation.","California Governor's Office of Emergency Services","Emergency Preparedness Guide","Updated March 2024","Emergency supplies"],
    ["Know at least two ways out of your neighborhood.","CAL FIRE","Ready for Wildfire: Go! Guide","Updated May 2024","Evacuation planning"],
    ["Choose an out-of-area household contact.","Federal Emergency Management Agency","Make a Family Emergency Plan","Reviewed January 2024","Communication"],
    ["Include pets in your emergency plan.","Ready.gov","Pets and Animals Preparedness","Updated February 2024","Pet readiness"],
  ];
  return <div><PageTitle kicker="TRUST & TRANSPARENCY" title="Sources & Evidence" copy="See exactly where ReadyCA's preparedness recommendations come from."/>
    <div className="evidence-note"><Icon name="shield"/><div><b>Every recommendation is traceable</b><span>ReadyCA prioritizes current guidance from official emergency management and public safety organizations.</span></div></div>
    <div className="filter-row"><button className="active">All sources</button><button>CAL FIRE</button><button>Cal OES</button><button>FEMA</button><button>Ready.gov</button></div>
    <div className="source-grid">{sources.map((s,i)=><article className="card source-card" key={s[0]}><div className="source-logo">{["CA","CF","F","R"][i]}</div><Badge tone="blue">✓ VERIFIED SOURCE</Badge><span className="source-topic">{s[4]}</span><h3>{s[0]}</h3><div className="evidence-copy"><span>Source organization</span><b>{s[1]}</b><span>Publication</span><b>{s[2]}</b><small>{s[3]}</small></div><p><b>Evidence</b> Official guidance recommends this action as part of household emergency planning and safe evacuation readiness.</p><Button variant="secondary">View Source <Icon name="external" size={15}/></Button></article>)}</div>
  </div>;
}

// ---- preparedness report --------------------------------------------------------
// A household emergency plan built entirely from the household's own data: what to do and
// who to call in an emergency first, then readiness analysis, priorities, and local fire
// context. Designed to print cleanly (Print / Save as PDF) so a copy can live in the go-bag.

/** 1st, 2nd, 3rd, 4th … */
const ordinal = (n: number) => `${n}${["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]}`;

/** Wording for the readiness score, shared by the report cover. */
function scoreBand(score: number) {
  return score >= 85 ? "STRONG PREPAREDNESS" : score >= 65 ? "GOOD PREPAREDNESS" : score >= 40 ? "FAIR PREPAREDNESS" : "GETTING STARTED";
}

// The county's historical fire season (CAL FIRE incidents 2013–2019), loaded on demand.
function useCountyFireHistory(county: string) {
  const [state, setState] = useState<{ county: string; summary: HistorySummary | null; period: string } | null>(null);
  useEffect(() => {
    if (!county) return;
    let cancelled = false;
    loadFireHistory().then((h) => { if (!cancelled) setState({ county, summary: summarize(h, county), period: `${h.years[0]}–${h.years[1]}` }); }, () => { if (!cancelled) setState({ county, summary: null, period: "" }); });
    return () => { cancelled = true; };
  }, [county]);
  return state?.county === county ? state : null;
}

function ReportSection({ title, kicker, children, className = "" }: { title: string; kicker?: string; children: ReactNode; className?: string }) {
  return <section className={`report-section ${className}`}>{kicker && <span className="kicker">{kicker}</span>}<h2>{title}</h2>{children}</section>;
}

function Report({ score, go }: { score: number; go: (n: string) => void }) {
  const user = useCurrentUser();
  const household = `${possessive(user.name)} household`;
  const { profile } = useHousehold();
  const a = analyzeHousehold(profile);
  const plans = savedEvacPlans(profile.evacuation);
  const firstPlan = plans[0] ?? null;
  const fireHistory = useCountyFireHistory(profile.location.county);
  const home = useHomePlace(profile);
  const { fires, retrievedAt, error: firesError } = useFires();
  const [shareNote, setShareNote] = useState<string | null>(null);
  const generated = new Date();

  // Everyone in the plan, the account holder first.
  const people = [{ id: OWNER_ID, name: `${user.firstName || "You"} (you)`, ...profile.owner }, ...profile.members];
  const nameFor = (id: string) => people.find((m) => m.id === id)?.name ?? "Unassigned";
  // Supplies grouped by where they're kept, the question people actually have when leaving.
  const byLocation = new Map<string, string[]>();
  for (const item of ALL_RESOURCES) {
    const r = profile.resources[item.name];
    if (!r || r.status === "missing") continue;
    const where = r.location.trim() || "Location not recorded";
    byLocation.set(where, [...(byLocation.get(where) ?? []), `${item.name}${r.quantity ? ` (${r.quantity})` : ""}${r.status === "attention" ? " · needs attention" : ""}`]);
  }
  const missingSupplies = ALL_RESOURCES.filter((i) => (profile.resources[i.name]?.status ?? "missing") === "missing").map((i) => i.name);
  const { readiness } = useReadiness();
  const areas: [string, number][] = readiness.categories.map((c) => [c.category, c.pct]);
  const topGaps = readiness.next.slice(0, 5);
  const gapPoints = topGaps.reduce((sum, t) => sum + scoreGain(readiness, t), 0);
  // Live fire picture around home.
  const at: [number, number] | null = home.place ? [home.place.lat, home.place.lng] : null;
  const nearest = at ? fires.map((f) => ({ f, miles: milesBetween(at, [f.latitude, f.longitude]) })).sort((x, y) => x.miles - y.miles)[0] : undefined;
  const nearbyCount = at ? fires.filter((f) => milesBetween(at, [f.latitude, f.longitude]) <= NEARBY_MILES).length : 0;
  const fh = fireHistory?.summary;
  // "Before you leave": this household's specifics first, then CAL FIRE's Go! guide steps.
  const kit = ["72-hour emergency kit", "First aid kit", "Identification copies"].map((n) => [n, profile.resources[n]] as const).filter(([, r]) => r && r.status !== "missing");
  const bestVehicle = [...profile.vehicles].sort((x, y) => y.level - x.level)[0];
  const outOfArea = profile.contacts.find((c) => c.kind === "Out-of-area contact") ?? profile.contacts[0];
  const beforeYouLeave = [
    ...people.filter((m) => m.supportNeeds).map((m) => `Help ${m.name.replace(" (you)", "")}: ${m.supportNeeds.toLowerCase()}`),
    ...(profile.pets.length ? [`Load ${profile.pets.map((pet) => pet.name).join(" and ")} in carriers, with food and records`] : []),
    ...kit.map(([n, r]) => `Grab the ${n.toLowerCase()}${r!.location ? ` (${r!.location.toLowerCase()})` : ""}`),
    "Medications, glasses, phone chargers, and the go-bags",
    ...(bestVehicle ? [`Take the ${bestVehicle.name} (${bestVehicle.power === "Electric" ? "charge" : "fuel"} ${bestVehicle.level}%)`] : []),
    "Close windows and doors but leave them unlocked; shut off gas at the meter; leave lights on",
    `Tell ${outOfArea ? outOfArea.name : "an out-of-area contact"} where you're going`,
  ];

  // Plain-text version for Share: the essentials someone needs on their phone.
  const shareText = [
    `${household} wildfire plan (ReadyCA)`,
    `Location: ${locationLong(profile)}`,
    `Meeting point: ${profile.meetingPoint || "not set"}`,
    ...plans.map((p) => `${p.name}: ${p.destination!.label} · ${p.primary!.miles} mi, ${formatDuration(p.primary!.minutes * 60)} via ${p.primary!.roads.slice(0, 2).join(", ") || "local roads"}${p.backup ? ` (backup ${p.backup.miles} mi)` : ""}`),
    ...(profile.contacts.length ? ["Contacts:", ...profile.contacts.map((c) => `- ${c.name} (${c.kind})${c.detail ? `: ${c.detail}` : ""}`)] : []),
    "In a life-threatening emergency, call 911. Follow official evacuation orders.",
  ].join("\n");
  const share = async () => {
    try {
      if (navigator.share) { await navigator.share({ title: `${household} wildfire plan`, text: shareText }); return; }
      await navigator.clipboard.writeText(shareText);
      setShareNote("Plan summary copied. Paste it into a text or email to your household.");
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return; // closed the share sheet
      setShareNote("Couldn't share automatically. Use Print / Save as PDF instead.");
    }
  };

  return <div className="report-page">
    <PageTitle kicker="PERSONALIZED SUMMARY" title="Your Family Preparedness Report" copy={`Personalized for ${household} · ${countyLabel(profile) || "Location not set"} · Generated ${generated.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`}/>
    <div className="report-toolbar no-print">
      <Button icon="download" onClick={() => window.print()}>Print / Save as PDF</Button>
      <Button variant="secondary" icon="external" onClick={share}>Share plan</Button>
      <Button variant="secondary" icon="home" onClick={() => go("My Household")}>Update household</Button>
      <Button variant="secondary" icon="route" onClick={() => go("Evacuation")}>Edit evacuation plans</Button>
      {shareNote && <span className="report-share-note" role="status">{shareNote}</span>}
    </div>

    <article className="report-doc report-v2">
      <header className="report-cover">
        <div className="brand"><BrandMark/><b>ReadyCA</b></div>
        <span className="report-cover-kicker">HOUSEHOLD WILDFIRE PLAN</span>
        <div className="report-score">{score}<small>/ 100</small></div>
        <Badge>{scoreBand(score)}</Badge>
        <dl className="report-cover-facts">
          <div><dt>Prepared for</dt><dd>{household}</dd></div>
          <div><dt>Location</dt><dd>{locationLong(profile)}</dd></div>
          <div><dt>Household</dt><dd>{plural(a.peopleCount, "person")}{profile.pets.length ? ` · ${plural(profile.pets.length, "pet")}` : ""}</dd></div>
          <div><dt>Profile complete</dt><dd>{a.completeness}%</dd></div>
          {fh?.season && <div><dt>Be ready by</dt><dd>End of {MONTHS_LONG[fh.season.readyBy]}</dd></div>}
        </dl>
        <p className="report-cover-note">Call 911 for life-threatening emergencies. Always follow official evacuation orders.</p>
      </header>

      <div className="report-body">
        <ReportSection kicker="KEEP THIS HANDY" title="In an emergency" className="report-emergency">
          <div className="report-grid">
            <div className="report-box">
              <h3><Icon name="route" size={16}/> Where we go</h3>
              {plans.length ? plans.map((p) => <div className="report-plan" key={p.id}>
                <b>{p.name}</b>
                <span>{p.destination!.label}</span>
                <small>Primary: {p.primary!.miles} mi · {formatDuration(p.primary!.minutes * 60)}{p.primary!.roads.length ? ` via ${p.primary!.roads.join(", ")}` : ""}</small>
                {p.backup ? <small>Backup: {p.backup.miles} mi · {formatDuration(p.backup.minutes * 60)}{p.backup.roads.length ? ` via ${p.backup.roads.join(", ")}` : ""}</small> : <small>No separate backup route found</small>}
              </div>) : <p className="report-missing">No saved evacuation plan. <button className="link-button no-print" onClick={() => go("Evacuation")}>Plan your routes</button></p>}
              <div className="report-kv"><span>Meeting point</span><b>{profile.meetingPoint || <em>Not set</em>}</b></div>
            </div>
            <div className="report-box">
              <h3><Icon name="phone" size={16}/> Who to contact</h3>
              {profile.contacts.length ? <ul className="report-list">{profile.contacts.map((c) => <li key={c.id}><b>{c.name}</b><span>{c.kind}{c.detail ? ` · ${c.detail}` : ""}</span></li>)}</ul> : <p className="report-missing">No contacts saved.</p>}
              {!profile.contacts.some((c) => c.kind === "Out-of-area contact") && <p className="report-missing">Add an out-of-area contact: local phone lines often jam during a regional emergency.</p>}
            </div>
            <div className="report-box">
              <h3><Icon name="users" size={16}/> Who's evacuating</h3>
              <ul className="report-list">{people.map((m) => <li key={m.id}><b>{m.name}</b><span>{memberLabel(m)}{m.supportNeeds ? ` · Needs: ${m.supportNeeds}` : ""}</span><i className={m.planReady ? "ok" : "todo"}>{m.planReady ? "Ready" : "Not confirmed"}</i></li>)}
                {profile.pets.map((pet) => { const todo = PET_CHECKS.filter(([k]) => !pet.checks[k]).map(([, l]) => l.toLowerCase()); return <li key={pet.id}><b>{pet.name}</b><span>{pet.species}{todo.length ? ` · Still needs: ${todo.join(", ")}` : ""}</span><i className={todo.length ? "todo" : "ok"}>{todo.length ? "Not ready" : "Ready"}</i></li>; })}</ul>
            </div>
            <div className="report-box">
              <h3><Icon name="shield" size={16}/> Who does what</h3>
              <ul className="report-list">{ROLES.map((role) => <li key={role}><b>{role}</b><span>{profile.roles[role] ? nameFor(profile.roles[role]) : <em>Unassigned</em>}</span></li>)}</ul>
            </div>
            <div className="report-box">
              <h3><Icon name="car" size={16}/> Vehicles</h3>
              {profile.vehicles.length ? <ul className="report-list">{profile.vehicles.map((v) => <li key={v.id}><b>{v.name}</b><span>{v.seats} seats · {v.power === "Electric" ? "Charge" : "Fuel"} {v.level}%</span><i className={v.level >= 50 ? "ok" : "todo"}>{v.level >= 50 ? "OK" : v.power === "Electric" ? "Charge" : "Refuel"}</i></li>)}</ul> : <p className="report-missing">No vehicle added.</p>}
              <div className="report-kv"><span>Seats for everyone</span><b className={a.seats >= a.seatsNeeded ? "safe-text" : "warn-text"}>{a.seats} seats for {a.seatsNeeded} people and pets</b></div>
            </div>
            <div className="report-box">
              <h3><Icon name="check" size={16}/> Before you leave</h3>
              <ul className="report-checklist">{beforeYouLeave.map((t) => <li key={t}>{t}</li>)}</ul>
            </div>
            <div className="report-box report-box-wide">
              <h3><Icon name="box" size={16}/> Where supplies are</h3>
              {byLocation.size ? <ul className="report-list">{[...byLocation].map(([where, items]) => <li key={where}><b>{where}</b><span>{items.join(", ")}</span></li>)}</ul> : <p className="report-missing">No supplies recorded yet.</p>}
              {missingSupplies.length > 0 && <p className="report-missing">Still missing: {missingSupplies.join(", ")}.</p>}
            </div>
          </div>
        </ReportSection>

        <ReportSection kicker="WHERE YOU STAND" title="Readiness by area">
          <div className="report-areas">{areas.map(([name, value]) => <div className="report-area" key={name}><span>{name}</span><div className="progress" role="img" aria-label={`${name}: ${value}%`}><i style={{ width: `${value}%` }} className={value < 50 ? "low" : ""}/></div><b>{value}%</b></div>)}</div>
          {a.strengths.length > 0 && <p className="report-strengths"><b>Strengths:</b> {a.strengths.join(" · ")}</p>}
        </ReportSection>

        <ReportSection kicker="DO THESE NEXT" title="Priority actions">
          {topGaps.length ? <>
            <ol className="report-actions-list">{topGaps.map((t) => { const gain = scoreGain(readiness, t); return <li key={t.id}><div><b>{t.title}</b><span>{t.why}</span></div><strong>+{gain} {gain === 1 ? "pt" : "pts"}</strong></li>; })}</ol>
            {gapPoints > 0 && <p className="report-note">Completing these {topGaps.length === 1 ? "action" : `${topGaps.length} actions`} adds about <b>+{gapPoints} points</b> to your readiness score{readiness.next.length > topGaps.length ? `; ${plural(readiness.next.length - topGaps.length, "more task")} ${readiness.next.length - topGaps.length === 1 ? "remains" : "remain"} after that` : ""}.</p>}
          </> : <p className="report-note"><Icon name="check" size={15}/> No open gaps in your household profile. Review it before each fire season.</p>}
        </ReportSection>

        <ReportSection kicker="LOCAL CONTEXT" title={`Wildfire in ${countyLabel(profile) || "your area"}`}>
          <div className="report-grid two">
            <div className="report-box">
              <h3><Icon name="clock" size={16}/> Fire season</h3>
              {!profile.location.county ? <p className="report-missing">Set your county to see its fire history.</p>
                : !fireHistory ? <p className="report-note">Loading fire history…</p>
                : !fh ? <p className="report-missing">Fire history couldn't be loaded.</p>
                : fh.season ? <>
                  <p className="report-big">Be ready by the end of {MONTHS_LONG[fh.season.readyBy]}</p>
                  <p className="report-note">{Math.round(fh.season.share * 100)}% of fires here started {MONTHS_LONG[fh.season.start]} through {MONTHS_LONG[fh.season.end]}, most in {MONTHS_LONG[fh.season.peak]}. {plural(fh.fires, "fire")} recorded {fireHistory.period}{fh.rank ? ` (${fh.rank === 1 ? "the most" : `${ordinal(fh.rank)} most`} of 58 counties)` : ""}{fh.largest[0] ? `; largest: ${fh.largest[0].name} (${fh.largest[0].year}), ${Math.round(fh.largest[0].acres).toLocaleString()} acres` : ""}.</p>
                </> : <p className="report-note">{plural(fh.fires, "fire")} recorded {fireHistory.period}: too few to show a season. Fires can start in any month.</p>}
            </div>
            <div className="report-box">
              <h3><Icon name="flame" size={16}/> Right now</h3>
              {firesError ? <p className="report-missing">Live fire detections are unavailable.</p>
                : !retrievedAt || !at ? <p className="report-note">Loading live detections…</p>
                : <>
                  <p className="report-big">{nearbyCount ? `${plural(nearbyCount, "fire detection")} within ${NEARBY_MILES} miles` : `No fire detections within ${NEARBY_MILES} miles`}</p>
                  <p className="report-note">{nearest ? `Nearest: ${Math.round(nearest.miles)} mi ${directionTo(at, [nearest.f.latitude, nearest.f.longitude])}${nearest.f.nearest ? ` near ${nearest.f.nearest.name}` : ""}. ` : "No detections in California. "}NASA FIRMS satellite data from the last 24 hours, retrieved {timeAgo(retrievedAt)}{home.approximate ? `, measured from the center of ${profile.location.city || countyLabel(profile)}` : ""}. Conditions change quickly; check official sources.</p>
                </>}
            </div>
          </div>
        </ReportSection>

        {firstPlan && <ReportSection kicker="TURN-BY-TURN" title={`Directions: ${firstPlan.name}`} className="report-directions">
          <p className="report-note">From {profile.evacuation.home?.label} to {firstPlan.destination!.label}. Saved {formatSavedAt(firstPlan.savedAt!)}. Routes don't know about closures; follow officials' directions.</p>
          <div className="directions-grid"><DirectionsList title="Primary route" route={fromSavedRoute(firstPlan.primary!)} tone="primary"/><DirectionsList title="Backup route" route={firstPlan.backup ? fromSavedRoute(firstPlan.backup) : null} tone="backup"/></div>
        </ReportSection>}

        <ReportSection kicker="OFFICIAL SOURCES" title="Alerts, orders, and shelters">
          <ul className="report-links">
            <li><b>Emergency alerts:</b> sign up for your county's alerts at <a href="https://calalerts.org/" target="_blank" rel="noreferrer">calalerts.org</a></li>
            {OFFICIAL_LINKS.map(([title, copy, href]) => <li key={href}><b>{title}:</b> {copy} <a href={href} target="_blank" rel="noreferrer">{href.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "")}</a></li>)}
          </ul>
        </ReportSection>

        <footer className="report-footer">Generated by ReadyCA on {generated.toLocaleString("en-US", { dateStyle: "long", timeStyle: "short" })} from your household profile. Fire history: CAL FIRE incident records{fireHistory?.period ? ` ${fireHistory.period}` : ""}. Live detections: NASA FIRMS. Routes: OpenStreetMap contributors via OSRM. This plan supports, and never replaces, instructions from emergency officials.</footer>
      </div>
    </article>
  </div>;
}

// ---- shared readiness UI ------------------------------------------------------

/** "Oct 24" (adds the year when it isn't this year). */
function formatDate(iso: string) {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
}

const CATEGORY_ICON: Record<TaskCategory, IconName> = { Evacuation: "route", Communication: "phone", Household: "users", Supplies: "box", Transportation: "car", Pets: "pet", "Home protection": "shield" };

// What a task's button does: go where the task is done, open the official site that does
// it, or check it off. Automatic tasks can't be checked off by hand; they complete when the
// household profile shows the work is done.
function TaskAction({ task, compact = false }: { task: TaskState; compact?: boolean }) {
  const { setTaskDone, go } = useReadiness();
  if (task.done) {
    if (task.auto) return <span className="task-auto-done"><Icon name="check" size={14}/> {compact ? "Done" : "Done automatically"}</span>;
    return <button type="button" className="text-button task-undo" onClick={() => setTaskDone(task.id, false)}>Undo</button>;
  }
  const label = task.page === "Preparedness Report" ? "Open report" : task.page ? `Go to ${task.page === "My Household" ? "household" : task.page.toLowerCase()}` : "";
  return <div className="task-actions">
    {task.link && <a className="btn btn-secondary" href={task.link.href} target="_blank" rel="noreferrer"><span>{task.link.label}</span><Icon name="external" size={14}/></a>}
    {task.auto
      ? task.page && <Button variant="secondary" onClick={() => go(task.page!)}>{label} <Icon name="arrow"/></Button>
      : <>{task.page && !compact && <Button variant="ghost" onClick={() => go(task.page!)}>{label}</Button>}<Button onClick={() => setTaskDone(task.id, true)}><Icon name="check" size={15}/> Mark done</Button></>}
  </div>;
}

/** Progress bar toward the next score band, with the band thresholds marked. */
function BandMeter({ score }: { score: number }) {
  return <div className="band-meter" role="img" aria-label={`Score ${score} of 100`}>
    <div className="band-track"><i style={{ width: `${score}%` }}/>{BANDS.slice(1).map((b) => <span key={b.min} style={{ left: `${b.min}%` }} className={score >= b.min ? "reached" : ""}/>)}</div>
    <div className="band-labels">{BANDS.map((b, i) => <small key={b.min} style={{ left: `${b.min}%` }} className={i === 0 ? "first" : ""}><span className="band-full">{b.label}</span><span className="band-short">{["Start", "Building", "Good", "Strong"][i]}</span></small>)}</div>
  </div>;
}

// Where the household is relative to its county's fire season (from CAL FIRE history):
// how many days until the "be ready by" date, or that the season is under way.
function useSeasonCountdown() {
  const { profile } = useHousehold();
  const history = useCountyFireHistory(profile.location.county);
  const season = history?.summary?.season ?? null;
  return useMemo(() => {
    if (!profile.location.county) return { state: "no-location" as const };
    if (!history) return { state: "loading" as const };
    if (!season) return { state: "no-season" as const };
    return { state: "ok" as const, ...countdown(season) };
  }, [profile.location.county, history, season]);
}

function countdown(season: FireSeason, now = new Date()) {
  const range = `${MONTHS[season.start]}–${MONTHS[season.end]}`;
  if (inSeason(season, now.getMonth())) {
    const endYear = season.end < now.getMonth() ? now.getFullYear() + 1 : now.getFullYear();
    return { season, range, inSeason: true, readyBy: null as Date | null, days: Math.ceil((new Date(endYear, season.end + 1, 1).getTime() - now.getTime()) / 86_400_000) };
  }
  let start = new Date(now.getFullYear(), season.start, 1);
  if (start <= now) start = new Date(now.getFullYear() + 1, season.start, 1);
  const readyBy = new Date(start.getFullYear(), start.getMonth(), 0); // last day of the month before
  return { season, range, inSeason: false, readyBy, days: Math.max(0, Math.ceil((readyBy.getTime() - now.getTime()) / 86_400_000)) };
}

// Live fire picture around home, using the household's alert radius.
function useLocalFireStatus() {
  const { profile } = useHousehold();
  const home = useHomePlace(profile);
  const { fires, error, loading, retrievedAt } = useFires();
  const radius = profile.preferences.fireRadiusMiles;
  if (error) return { state: "error" as const, radius };
  if (loading || !home.place) return { state: home.place || home.loading || loading ? "loading" as const : "no-location" as const, radius };
  const at: [number, number] = [home.place.lat, home.place.lng];
  const ranked = fires.map((f) => ({ f, miles: milesBetween(at, [f.latitude, f.longitude]) })).sort((a, b) => a.miles - b.miles);
  const nearby = ranked.filter((r) => r.miles <= radius);
  const nearest = ranked[0] ?? null;
  return { state: nearby.length ? (nearby[0].miles <= 15 ? "near" as const : "watch" as const) : "clear" as const, radius, nearby: nearby.length, nearest, direction: nearest ? directionTo(at, [nearest.f.latitude, nearest.f.longitude]) : "", retrievedAt, approximate: home.approximate };
}

// Header badge: the live local fire status (it used to always say "MODERATE RISK").
function LocalStatusBadge({ onClick }: { onClick: () => void }) {
  const s = useLocalFireStatus();
  const [tone, label, title] =
    s.state === "near" ? ["orange", "FIRE NEARBY", `Fire detected ${Math.round(s.nearest!.miles)} mi ${s.direction} of home`]
    : s.state === "watch" ? ["orange", "FIRE ACTIVITY", `${plural(s.nearby!, "fire detection")} within ${s.radius} mi`]
    : s.state === "clear" ? ["green", "NO NEARBY FIRES", `No satellite fire detections within ${s.radius} mi in the last 24 hours`]
    : s.state === "error" ? ["gray", "FIRE DATA OFFLINE", "Live fire detections are unavailable right now"]
    : s.state === "no-location" ? ["gray", "SET LOCATION", "Set your location to see nearby fires"]
    : ["gray", "CHECKING…", "Checking live fire detections"];
  return <button type="button" className={`status-badge badge badge-${tone}`} onClick={onClick} title={title} aria-label={`Local fire status: ${title}. Open the wildfire risk map.`}><span className="status-dot"/>{label}</button>;
}

// ---- notifications ------------------------------------------------------------

type Notice = { id: string; tone: "critical" | "action" | "info"; icon: IconName; title: string; copy: string; page?: string };

// Read state is kept per account on this device, so the bell only shows what's new.
const readStore = {
  key: (user: string) => `readyca-read-${user}`,
  get(user: string): string[] { try { return JSON.parse(localStorage.getItem(this.key(user)) ?? "[]"); } catch { return []; } },
  set(user: string, ids: string[]) { try { localStorage.setItem(this.key(user), JSON.stringify(ids.slice(-200))); } catch { /* storage unavailable */ } window.dispatchEvent(new Event("readyca-read")); },
};
function useReadIds(user: string) {
  const [ids, setIds] = useState(() => readStore.get(user));
  useEffect(() => { const sync = () => setIds(readStore.get(user)); sync(); window.addEventListener("readyca-read", sync); return () => window.removeEventListener("readyca-read", sync); }, [user]);
  return ids;
}

// Notifications built from live data and the household's plan, filtered by its preferences.
function useNotices(): Notice[] {
  const { profile } = useHousehold();
  const { readiness } = useReadiness();
  const fire = useLocalFireStatus();
  const season = useSeasonCountdown();
  const prefs = profile.preferences;
  const out: Notice[] = [];
  if (prefs.fireAlerts && (fire.state === "near" || fire.state === "watch")) {
    out.push({ id: `fire-${todayISO()}-${fire.nearby}`, tone: "critical", icon: "flame", page: "Wildfire Risk", title: fire.state === "near" ? "Fire detected near your home" : "Fire activity in your area", copy: `${plural(fire.nearby!, "satellite fire detection")} within ${fire.radius} mi; nearest ${Math.round(fire.nearest!.miles)} mi ${fire.direction}${fire.nearest!.f.nearest ? ` near ${fire.nearest!.f.nearest.name}` : ""}. Check official orders.` });
  }
  if (prefs.seasonReminders && season.state === "ok") {
    if (season.inSeason) out.push({ id: `season-on-${new Date().getFullYear()}-${season.season.start}`, tone: "action", icon: "clock", page: "Preparedness Plan", title: "Fire season is under way", copy: `Most fires in your county start ${season.range}. Keep go-bags packed and vehicles fueled.` });
    else if (season.days <= 60) out.push({ id: `season-${season.readyBy!.getFullYear()}`, tone: "action", icon: "clock", page: "Preparedness Plan", title: `${season.days} days until fire season`, copy: `Aim to finish your top tasks by ${season.readyBy!.toLocaleDateString("en-US", { month: "long", day: "numeric" })}.` });
  }
  if (prefs.planReminders) for (const t of readiness.next.slice(0, 2)) out.push({ id: `task-${t.id}`, tone: "action", icon: CATEGORY_ICON[t.category], page: "Preparedness Plan", title: t.title, copy: `${t.why} Worth +${scoreGain(readiness, t)} points.` });
  const h = profile.plan.history;
  const weekAgo = h.filter((x) => Date.parse(x.date) <= Date.now() - 7 * 86_400_000).pop();
  if (weekAgo && readiness.score > weekAgo.score) out.push({ id: `progress-${readiness.score}`, tone: "info", icon: "chart", page: "Progress", title: "Your readiness is improving", copy: `Your score rose from ${weekAgo.score} to ${readiness.score} this week.` });
  return out;
}

function NotificationBell({ open, onToggle, userKey }: { open: boolean; onToggle: () => void; userKey: string }) {
  const notices = useNotices();
  const read = useReadIds(userKey);
  const unread = notices.filter((n) => !read.includes(n.id)).length;
  return <button type="button" className={`icon-button notify ${open ? "is-open" : ""}`} aria-expanded={open} aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} onClick={onToggle}><Icon name="bell"/>{unread > 0 && <i className="notify-count">{unread > 9 ? "9+" : unread}</i>}</button>;
}

// Closes a header panel on Escape or a click outside it.
function useDismiss(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const click = (e: MouseEvent) => { const t = e.target as HTMLElement; if (ref.current && !ref.current.contains(t) && !t.closest(".header-actions")) onClose(); };
    document.addEventListener("keydown", key); document.addEventListener("mousedown", click);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("mousedown", click); };
  }, [onClose]);
  return ref;
}

function NotificationPanel({ onClose, userKey }: { onClose: () => void; userKey: string }) {
  const notices = useNotices();
  const read = useReadIds(userKey);
  const { go } = useReadiness();
  const ref = useDismiss(onClose);
  const unread = notices.filter((n) => !read.includes(n.id));
  const markAll = () => readStore.set(userKey, [...read, ...notices.map((n) => n.id)]);
  const open = (n: Notice) => { readStore.set(userKey, [...read, n.id]); if (n.page) go(n.page); };
  return <div className="notification-panel" ref={ref} role="dialog" aria-label="Notifications">
    <div className="panel-head"><div><b>Notifications</b><span>{unread.length ? `${unread.length} new` : "You're all caught up"}</span></div><div className="panel-head-actions">{unread.length > 0 && <button type="button" className="text-button" onClick={markAll}>Mark all read</button>}<button type="button" onClick={onClose} aria-label="Close notifications"><Icon name="close"/></button></div></div>
    {notices.length === 0 ? <div className="panel-empty"><Icon name="check"/><b>Nothing needs your attention</b><span>Turn on reminders in Settings to get plan and fire-season nudges.</span></div>
      : notices.map((n) => <button type="button" className={`notification ${read.includes(n.id) ? "is-read" : ""}`} key={n.id} onClick={() => open(n)}>
        <span className={`notification-icon ${n.tone}`}><Icon name={n.icon}/></span>
        <div><small>{n.tone === "critical" ? "FIRE ACTIVITY" : n.tone === "action" ? "ACTION" : "UPDATE"}</small><b>{n.title}</b><p>{n.copy}</p></div>
        {!read.includes(n.id) && <i className="unread-dot" aria-label="Unread"/>}
      </button>)}
    <button type="button" className="panel-foot text-button" onClick={() => go("Settings")}>Notification settings</button>
  </div>;
}

function HelpPanel({ onClose }: { onClose: () => void }) {
  const { go } = useReadiness();
  const ref = useDismiss(onClose);
  const steps: [string, string, string][] = [
    ["My Household", "Add your household", "People, pets, vehicles, contacts, and supplies."],
    ["Evacuation", "Plan two ways out", "Save destinations and routes; print a route sheet."],
    ["Preparedness Plan", "Work through your plan", "Tasks ranked by impact; many complete automatically."],
    ["Preparedness Report", "Print your report", "A one-stop plan for your go-bag and fridge."],
  ];
  return <div className="notification-panel help-panel" ref={ref} role="dialog" aria-label="Help">
    <div className="panel-head"><div><b>Help</b><span>Getting the most from ReadyCA</span></div><button type="button" onClick={onClose} aria-label="Close help"><Icon name="close"/></button></div>
    <ol className="help-steps">{steps.map(([page, title, copy], i) => <li key={page}><button type="button" onClick={() => go(page)}><span className="help-num">{i + 1}</span><div><b>{title}</b><small>{copy}</small></div><Icon name="chevron" size={14}/></button></li>)}</ol>
    <div className="help-links">
      <button type="button" className="text-button" onClick={() => go("AI Readiness Advisor")}><Icon name="spark" size={14}/> Ask the Readiness Advisor</button>
      <button type="button" className="text-button" onClick={() => go("Sources & Evidence")}><Icon name="book" size={14}/> Where our guidance comes from</button>
      <button type="button" className="text-button" onClick={() => go("Settings")}><Icon name="settings" size={14}/> Text size and accessibility</button>
    </div>
    <div className="help-emergency"><Icon name="shield" size={16}/><span><b>In an emergency, call 911.</b> ReadyCA isn't an alert system. <a href="https://calalerts.org/" target="_blank" rel="noreferrer">Sign up for county alerts</a>.</span></div>
  </div>;
}

// ---- dashboard ------------------------------------------------------------------

function Dashboard({ openScore }: { openScore: () => void }) {
  const user = useCurrentUser();
  const { profile } = useHousehold();
  const { readiness, score, go } = useReadiness();
  const fire = useLocalFireStatus();
  const season = useSeasonCountdown();
  const plans = savedEvacPlans(profile.evacuation);
  const a = analyzeHousehold(profile);
  const now = new Date();
  // Change over the last 30 days, from the dated score history.
  const monthAgo = profile.plan.history.filter((h) => Date.parse(h.date) <= Date.now() - 30 * 86_400_000).pop();
  const delta = monthAgo ? readiness.score - monthAgo.score : null;
  const top = readiness.next.slice(0, 4);
  const topGain = readiness.next.slice(0, 3).reduce((s, t) => s + scoreGain(readiness, t), 0);
  const supplies = ALL_RESOURCES.filter((r) => profile.resources[r.name]?.status === "ready").length;

  const fireTile = fire.state === "near" || fire.state === "watch"
    ? { tone: "alert", title: fire.state === "near" ? `Fire ${Math.round(fire.nearest!.miles)} mi ${fire.direction}` : `${plural(fire.nearby!, "fire detection")} nearby`, copy: `Within ${fire.radius} mi of home in the last 24 hours. Check official orders.` }
    : fire.state === "clear" ? { tone: "ok", title: `No fires within ${fire.radius} mi`, copy: fire.nearest ? `Nearest detection ${Math.round(fire.nearest.miles)} mi ${fire.direction}. Updated ${timeAgo(fire.retrievedAt!)}.` : "No satellite detections in California today." }
    : fire.state === "error" ? { tone: "muted", title: "Fire data unavailable", copy: "Live detections couldn't be loaded. Check official sources." }
    : fire.state === "no-location" ? { tone: "muted", title: "Set your location", copy: "See live fire detections near your home." }
    : { tone: "muted", title: "Checking for fires…", copy: "Loading live NASA satellite detections." };
  const seasonTile = season.state !== "ok"
    ? { tone: "muted", title: season.state === "loading" ? "Loading fire season…" : season.state === "no-location" ? "Fire season" : "Fires can start any month", copy: season.state === "no-location" ? "Set your county to see when fires usually start." : season.state === "loading" ? "Reading your county's fire history." : "Too few recorded fires to show a season. Stay ready year-round." }
    : season.inSeason ? { tone: "alert", title: "Fire season is under way", copy: `Most fires here start ${season.range}. About ${season.days} days remain.` }
    : { tone: season.days <= 60 ? "alert" : "ok", title: `${season.days} days until fire season`, copy: `Be ready by ${season.readyBy!.toLocaleDateString("en-US", { month: "long", day: "numeric" })}. Most fires here start ${season.range}.` };
  const planTile = plans.length
    ? { tone: "ok", title: plural(plans.length, "evacuation plan") + " saved", copy: `${plans[0].primary!.miles} mi to ${plans[0].destination!.label.split(",")[0]}${plans[0].backup ? ", with a backup route" : ""}.` }
    : { tone: "alert", title: "No evacuation plan saved", copy: "Plan two ways out before you need them." };

  return <div className="dashboard dash-v2">
    <section className="welcome">
      <div><div className="eyebrow">{now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }).toUpperCase()}</div>
        <h1>{greetingFor(now)}, {user.firstName}.</h1>
        <p>{readiness.next.length ? <>Your household is <b>{readiness.score}% ready</b>. {top.length >= 3 ? `Your next three tasks would add about ${topGain} points.` : `${plural(readiness.next.length, "task")} left.`}</> : "Every task in your plan is done. Review it before each fire season."}</p></div>
      <div className="welcome-actions"><Button variant="secondary" icon="pin" onClick={() => go("Settings")}>{countyLabel(profile) || "Set your location"}</Button><Button icon="check" onClick={() => go("Preparedness Plan")}>Open my plan</Button></div>
    </section>

    <div className="status-tiles">
      {[["flame", "LOCAL FIRE ACTIVITY", fireTile, "Wildfire Risk"], ["clock", "FIRE SEASON", seasonTile, "Progress"], ["route", "EVACUATION", planTile, "Evacuation"]].map(([icon, kicker, t, page]) => {
        const tile = t as { tone: string; title: string; copy: string };
        return <button type="button" key={kicker as string} className={`card status-tile tone-${tile.tone}`} onClick={() => go(page as string)}>
          <span className="status-tile-icon"><Icon name={icon as IconName}/></span>
          <div><small>{kicker as string}</small><b>{tile.title}</b><span>{tile.copy}</span></div><Icon name="chevron" size={14}/>
        </button>;
      })}
    </div>

    <div className="dash-grid">
      <section className="card readiness-card v2">
        <div className="card-heading"><div><span className="kicker">HOUSEHOLD READINESS</span><h2>Your readiness score</h2></div><Badge tone={readiness.band.tone}>{readiness.band.label.toUpperCase()}</Badge></div>
        <div className="readiness-main"><ScoreRing score={score}/><div className="readiness-copy">
          <div className="score-large">{score}<span>/ 100</span></div>
          <p>{readiness.doneCount} of {readiness.applicable.length} tasks done{readiness.band.next ? ` · ${readiness.band.next - readiness.score} points to ${BANDS.find((b) => b.min === readiness.band.next)!.label.toLowerCase()}` : ""}.</p>
          {delta != null && <span className={`score-delta ${delta > 0 ? "up" : delta < 0 ? "down" : ""}`}><Icon name="chart" size={14}/> {delta > 0 ? `+${delta}` : delta} in the last 30 days</span>}
        </div></div>
        <div className="mini-categories">{readiness.categories.map((c) => <div key={c.category} title={`${c.category}: ${c.done} of ${c.total} tasks`}><span><Icon name={CATEGORY_ICON[c.category]} size={13}/>{c.category}</span><div className="progress"><i style={{ width: `${c.pct}%` }} className={c.pct < 50 ? "low" : ""}/></div><b>{c.pct}%</b></div>)}</div>
        <div className="readiness-actions"><Button variant="secondary" onClick={openScore}>How is this calculated?</Button><Button variant="ghost" onClick={() => go("Progress")}>Track progress <Icon name="arrow"/></Button></div>
      </section>

      <section className="card next-card">
        <div className="card-heading"><div><span className="kicker">YOUR NEXT STEPS</span><h2>{top.length ? "Highest-impact tasks" : "You're all set"}</h2></div>{top.length > 0 && <span className="number-chip">+{100 - readiness.score} pts available</span>}</div>
        {top.length ? <ul className="next-list">{top.map((t) => <li key={t.id}>
          <span className="next-icon"><Icon name={CATEGORY_ICON[t.category]}/></span>
          <div className="next-text"><b>{t.title}</b><small>{t.category} · {t.time} · {t.auto ? "Updates automatically" : "You confirm"}</small></div>
          <strong>+{scoreGain(readiness, t)}</strong>
          <TaskAction task={t} compact/>
        </li>)}</ul> : <p className="next-empty"><Icon name="check"/> Every task in your plan is complete. Review your plan before fire season and after any household change.</p>}
        <Button variant="ghost" onClick={() => go("Preparedness Plan")}>See full plan ({readiness.next.length} to do) <Icon name="arrow"/></Button>
      </section>
    </div>

    <div className="lower-grid">
      <LocalOverview go={go}/>
      <section className="card household-card">
        <div className="card-heading"><div><span className="kicker">HOUSEHOLD SNAPSHOT</span><h2>Who and what's ready</h2></div><span className="updated">Profile {a.completeness}% complete</span></div>
        {([
          ["users", "People ready", `${[profile.owner, ...profile.members].filter((m) => m.planReady).length} of ${a.peopleCount}`, a.people === 100],
          ["pet", "Pets ready", profile.pets.length ? `${profile.pets.filter((p) => petScore(p) === 100).length} of ${profile.pets.length}` : "No pets", a.pets === 100],
          ["car", "Seats for everyone", profile.vehicles.length ? `${a.seats} for ${a.seatsNeeded}` : "No vehicle", profile.vehicles.length > 0 && a.seats >= a.seatsNeeded],
          ["phone", "Out-of-area contact", profile.contacts.some((c) => c.kind === "Out-of-area contact") ? "Added" : "Missing", profile.contacts.some((c) => c.kind === "Out-of-area contact")],
          ["box", "Supplies ready", `${supplies} of ${ALL_RESOURCES.length}`, supplies >= ALL_RESOURCES.length * 0.75],
        ] as [IconName, string, string, boolean][]).map(([icon, label, value, ok]) => <button type="button" className="snapshot-row" key={label} onClick={() => go("My Household")}>
          <span className={`snapshot-icon ${ok ? "ok" : "todo"}`}><Icon name={icon} size={16}/></span><span>{label}</span><b className={ok ? "" : "warn-text"}>{value}</b><Icon name="chevron" size={13}/>
        </button>)}
        <Button variant="ghost" onClick={() => go("My Household")}>Manage household <Icon name="arrow"/></Button>
      </section>
    </div>
  </div>;
}

function ScoreModal({ close }: { close: () => void }) {
  const { readiness, score } = useReadiness();
  const [weights, setWeights] = useState(false);
  const earned = readiness.applicable.filter((t) => t.done).reduce((s, t) => s + t.points, 0);
  const total = readiness.applicable.reduce((s, t) => s + t.points, 0);
  const skipped = readiness.tasks.length - readiness.applicable.length;
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); }; document.addEventListener("keydown", key); return () => document.removeEventListener("keydown", key); }, [close]);
  return <div className="modal-wrap"><div className="scrim" onClick={close}/><div className="modal" role="dialog" aria-modal="true" aria-label="How your readiness score is calculated">
    <div className="modal-head"><div><span className="kicker">TRANSPARENT SCORING</span><h2>How your readiness score is calculated</h2><p>Your score is the share of preparedness points you've earned: <b>{earned} of {total}</b>.</p></div><button className="icon-button" onClick={close} aria-label="Close"><Icon name="close"/></button></div>
    <div className="score-summary"><ScoreRing score={score} compact/><div><Badge tone={readiness.band.tone}>{readiness.band.label.toUpperCase()}</Badge><b>{readiness.doneCount} of {readiness.applicable.length} tasks done</b><p>{readiness.categories.length ? `Strongest: ${[...readiness.categories].sort((a, b) => b.pct - a.pct)[0].category.toLowerCase()}. Biggest opportunity: ${[...readiness.categories].sort((a, b) => (b.points - b.earned) - (a.points - a.earned))[0].category.toLowerCase()}.` : ""}</p></div></div>
    <div className="rule-note"><Icon name="shield"/><div><b>Rules-based, not a black box</b><span>Each task has a fixed weight. Most update automatically from your household profile; the rest you confirm in your plan.{skipped ? ` ${plural(skipped, "task")} that don't apply to your household ${skipped === 1 ? "isn't" : "aren't"} counted.` : ""}</span></div></div>
    <div className="score-breakdown">{readiness.categories.map((c) => <div className="score-row" key={c.category}><div><b>{c.category}</b><span>{c.earned} / {c.points} pts</span></div><div className="progress"><i style={{ width: `${c.pct}%` }}/></div></div>)}</div>
    <button className="accordion" onClick={() => setWeights(!weights)} aria-expanded={weights}><span>How are these weights determined?</span><Icon name="chevron"/></button>
    {weights && <div className="accordion-copy">Weights follow CAL FIRE "Ready, Set, Go!", Cal OES, FEMA, and Ready.gov guidance. Actions that most directly speed a safe evacuation (a saved plan with two routes, alerts, contacts) weigh more than helpful extras. The score is never adjusted by hand.</div>}
    {readiness.next.length > 0 && <div className="modal-recs"><h3>The fastest ways to improve your score</h3>{readiness.next.slice(0, 3).map((t) => <div className="modal-rec" key={t.id}><div><b>{t.title}</b><span>{t.time} · {t.category} · {t.source}</span></div><strong>+{scoreGain(readiness, t)}</strong><TaskAction task={t} compact/></div>)}</div>}
  </div></div>;
}

// ---- preparedness plan --------------------------------------------------------------

function PreparednessPlan() {
  const { readiness, score, setTaskDone } = useReadiness();
  const [view, setView] = useState<"todo" | "done" | "all">("todo");
  const [category, setCategory] = useState<TaskCategory | "All">("All");
  const visible = readiness.applicable.filter((t) => (view === "all" || (view === "done") === t.done) && (category === "All" || t.category === category));
  const groups = TASK_CATEGORIES.map((c) => ({ c, tasks: visible.filter((t) => t.category === c).sort((a, b) => Number(a.done) - Number(b.done) || b.points - a.points) })).filter((g) => g.tasks.length);
  const upNext = readiness.next.slice(0, 3);
  const notApplicable = readiness.tasks.filter((t) => !t.applicable);
  return <div className="plan-page">
    <PageTitle kicker="YOUR ACTION PLAN" title="Preparedness Plan" copy="Every task that makes your household safer in a wildfire, ranked by impact. Many check themselves off as you complete your household profile."/>

    <section className="card plan-summary">
      <ScoreRing score={score} compact/>
      <div className="plan-summary-text">
        <div className="plan-summary-head"><b>{readiness.score} / 100</b><Badge tone={readiness.band.tone}>{readiness.band.label.toUpperCase()}</Badge></div>
        <p>{readiness.doneCount} of {readiness.applicable.length} tasks done · <b>{100 - readiness.score} points</b> still available{readiness.band.next ? ` · ${readiness.band.next - readiness.score} to the next level` : ""}</p>
        <BandMeter score={readiness.score}/>
      </div>
      <ul className="plan-legend"><li><span className="task-kind auto"><Icon name="spark" size={12}/></span>Updates from your profile</li><li><span className="task-kind manual"><Icon name="check" size={12}/></span>You confirm when done</li></ul>
    </section>

    {view === "todo" && category === "All" && upNext.length > 0 && <section className="up-next">
      <h2>Up next</h2>
      <div className="up-next-grid">{upNext.map((t) => <article className="card up-next-card" key={t.id}>
        <div className="up-next-top"><span className="next-icon"><Icon name={CATEGORY_ICON[t.category]}/></span><span className="point-label">+{scoreGain(readiness, t)} POINTS</span></div>
        <h3>{t.title}</h3><p>{t.why}</p>
        <div className="meta"><span><Icon name="clock" size={14}/>{t.time}</span><span>{t.category}</span><span>{t.source}</span></div>
        <TaskAction task={t}/>
      </article>)}</div>
    </section>}

    <div className="plan-filters">
      <div className="segmented" role="tablist" aria-label="Task status">{([["todo", `To do (${readiness.next.length})`], ["done", `Done (${readiness.doneCount})`], ["all", `All (${readiness.applicable.length})`]] as const).map(([v, label]) => <button key={v} role="tab" aria-selected={view === v} className={view === v ? "active" : ""} onClick={() => setView(v)}>{label}</button>)}</div>
      <div className="chip-row" role="group" aria-label="Filter by category">{(["All", ...readiness.categories.map((c) => c.category)] as (TaskCategory | "All")[]).map((c) => <button key={c} className={`chip ${category === c ? "active" : ""}`} aria-pressed={category === c} onClick={() => setCategory(c)}>{c !== "All" && <Icon name={CATEGORY_ICON[c]} size={13}/>}{c}</button>)}</div>
    </div>

    {groups.length === 0 ? <div className="card plan-empty"><Icon name="check"/><b>{view === "todo" ? "Nothing left to do here" : "No completed tasks here yet"}</b><span>{view === "todo" ? "Every task in this view is done. Nice work." : "Tasks you finish will appear here with the date you finished them."}</span></div>
      : groups.map(({ c, tasks }) => { const cat = readiness.categories.find((x) => x.category === c)!; return <section className="plan-group" key={c}>
        <header><span className="next-icon"><Icon name={CATEGORY_ICON[c]}/></span><h2>{c}</h2><span className="plan-group-count">{cat.done} of {cat.total} done</span><div className="progress"><i style={{ width: `${cat.pct}%` }}/></div></header>
        {tasks.map((t) => <article className={`card plan-task ${t.done ? "is-done" : ""}`} key={t.id}>
          {t.auto ? <span className={`task-check auto ${t.done ? "checked" : ""}`} title={t.done ? "Done: detected from your household profile" : "Completes automatically from your household profile"}>{t.done ? <Icon name="check" size={15}/> : <Icon name="spark" size={13}/>}</span>
            : <button type="button" role="checkbox" aria-checked={t.done} aria-label={`${t.done ? "Mark not done" : "Mark done"}: ${t.title}`} className={`task-check manual ${t.done ? "checked" : ""}`} onClick={() => setTaskDone(t.id, !t.done)}>{t.done && <Icon name="check" size={15}/>}</button>}
          <div className="task-body"><h3>{t.title}</h3><p>{t.why}</p>
            <div className="meta"><span className="task-points">+{scoreGain(readiness, t)} pts</span><span><Icon name="clock" size={13}/>{t.time}</span><span>{t.source}</span><span className={`task-kind-label ${t.auto ? "auto" : "manual"}`}>{t.auto ? "Automatic" : "You confirm"}</span>{t.done && t.doneAt && <span className="task-done-date"><Icon name="check" size={13}/>Done {formatDate(t.doneAt)}</span>}</div>
          </div>
          <TaskAction task={t}/>
        </article>)}
      </section>; })}
    {notApplicable.length > 0 && <p className="plan-na">Not counted for your household: {notApplicable.map((t) => t.title.toLowerCase()).join("; ")}.</p>}
  </div>;
}

// ---- progress tracker ----------------------------------------------------------------

type HistoryPoint = { date: string; score: number };
// Score over time, from the dated history in the household profile. Single series, so no
// legend; band thresholds are drawn as faint reference lines. Hover or focus shows values.
function ScoreHistoryChart({ points }: { points: HistoryPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  if (points.length < 2) return <div className="chart-empty"><Icon name="chart"/><b>Your history starts today</b><span>Come back after completing a few tasks to see your score climb.</span></div>;
  const W = 640, H = 230, L = 34, R = 16, T = 14, B = 30;
  const t0 = Date.parse(points[0].date), t1 = Math.max(Date.parse(points[points.length - 1].date), t0 + 86_400_000);
  const x = (d: string) => L + ((Date.parse(d) - t0) / (t1 - t0)) * (W - L - R);
  const y = (s: number) => T + (1 - s / 100) * (H - T - B);
  // A step line: the score holds until the next recorded change.
  const path = points.map((p, i) => i === 0 ? `M${x(p.date)},${y(p.score)}` : `H${x(p.date)}V${y(p.score)}`).join("");
  const area = `${path}V${y(0)}H${x(points[0].date)}Z`;
  const ticks = [points[0], points[Math.floor((points.length - 1) / 2)], points[points.length - 1]].filter((p, i, a) => a.findIndex((q) => q.date === p.date) === i);
  return <figure className="score-chart">
    <figcaption><button type="button" className="text-button" onClick={() => setTable(!table)} aria-pressed={table}>{table ? "Show chart" : "Show as table"}</button></figcaption>
    {table ? <table className="history-table"><thead><tr><th scope="col">Date</th><th scope="col">Score</th></tr></thead><tbody>{[...points].reverse().map((p) => <tr key={p.date}><th scope="row">{formatDate(p.date)}</th><td>{p.score}</td></tr>)}</tbody></table>
      : <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Readiness score from ${points[0].score} on ${formatDate(points[0].date)} to ${points[points.length - 1].score} today`} onMouseLeave={() => setHover(null)}>
        {[0, 25, 50, 75, 100].map((v) => <g key={v} className="grid"><line x1={L} x2={W - R} y1={y(v)} y2={y(v)}/><text x={L - 6} y={y(v) + 3}>{v}</text></g>)}
        {BANDS.slice(1).map((b) => <g key={b.min} className="band-ref"><line x1={L} x2={W - R} y1={y(b.min)} y2={y(b.min)}/><text x={W - R} y={y(b.min) - 4}>{b.label}</text></g>)}
        <path d={area} className="area"/><path d={path} className="line"/>
        {points.map((p, i) => <g key={p.date}>
          <circle cx={x(p.date)} cy={y(p.score)} r={hover === i ? 6 : 4} className="dot"/>
          <rect x={x(p.date) - 14} y={T} width={28} height={H - T - B} className="hit" tabIndex={0} aria-label={`${formatDate(p.date)}: score ${p.score}`} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}/>
        </g>)}
        {ticks.map((p) => <text key={p.date} x={x(p.date)} y={H - 10} className="x-tick" textAnchor="middle">{p === points[points.length - 1] ? "Today" : formatDate(p.date)}</text>)}
        {hover != null && (() => { const p = points[hover]; const tx = Math.min(Math.max(x(p.date), L + 50), W - R - 50); return <g className="tip" transform={`translate(${tx},${Math.max(y(p.score) - 40, T + 2)})`}><rect x={-50} y={0} width={100} height={30} rx={6}/><text x={0} y={13} textAnchor="middle">{formatDate(p.date)}</text><text x={0} y={25} textAnchor="middle" className="tip-score">Score {p.score}</text></g>; })()}
      </svg>}
  </figure>;
}

function Progress() {
  const { profile } = useHousehold();
  const { readiness, score, go } = useReadiness();
  const season = useSeasonCountdown();
  const [range, setRange] = useState<30 | 90 | 0>(0);
  const today = todayISO();
  const all: HistoryPoint[] = [...profile.plan.history.filter((h) => h.date !== today), { date: today, score: readiness.score }];
  // For a range, start from the score in effect at the range's first day.
  const points = range ? (() => { const from = isoDay(new Date(Date.now() - range * 86_400_000)); const before = all.filter((p) => p.date < from).pop(); return [...(before ? [{ date: from, score: before.score }] : []), ...all.filter((p) => p.date >= from)]; })() : all;
  const monthAgo = all.filter((h) => Date.parse(h.date) <= Date.now() - 30 * 86_400_000).pop();
  const delta = monthAgo ? readiness.score - monthAgo.score : null;
  const activity = readiness.tasks.filter((t) => t.done && t.doneAt).sort((a, b) => b.doneAt!.localeCompare(a.doneAt!));
  const nextBand = readiness.band.next != null ? BANDS.find((b) => b.min === readiness.band.next)! : null;
  // Tasks to finish before fire season: the highest-impact ones, enough to reach the next band.
  const goalTasks: TaskState[] = [];
  for (const t of readiness.next) { if (nextBand && readiness.score + goalTasks.reduce((s, g) => s + scoreGain(readiness, g), 0) >= nextBand.min && goalTasks.length >= 2) break; goalTasks.push(t); if (goalTasks.length === 4) break; }
  return <div className="progress-page">
    <PageTitle kicker="READINESS OVER TIME" title="Your Preparedness Progress" copy="Your real score history, where you're strongest, and what you've finished, all from your household's plan."/>
    <div className="metric-grid kpis">
      <div className="card big-metric"><span>READINESS SCORE</span><b>{score}<em>/100</em></b><small>{readiness.band.label}</small></div>
      <div className="card big-metric"><span>LAST 30 DAYS</span><b className={delta && delta > 0 ? "safe-text" : ""}>{delta == null ? "—" : delta > 0 ? `+${delta}` : delta}<em>pts</em></b><small>{delta == null ? "Not enough history yet" : monthAgo ? `From ${monthAgo.score} on ${formatDate(monthAgo.date)}` : ""}</small></div>
      <div className="card big-metric"><span>TASKS DONE</span><b>{readiness.doneCount}<em>/ {readiness.applicable.length}</em></b><small>{readiness.next.length ? `${readiness.next.length} to go` : "All done"}</small></div>
      <div className="card big-metric"><span>NEXT LEVEL</span><b>{nextBand ? nextBand.min - readiness.score : 0}<em>pts</em></b><small>{nextBand ? `to ${nextBand.label.toLowerCase()}` : "Top level reached"}</small></div>
    </div>

    <div className="progress-layout">
      <section className="card chart-card">
        <div className="card-heading"><div><span className="kicker">SCORE HISTORY</span><h2>{delta && delta > 0 ? "Your readiness is trending up" : "Your readiness over time"}</h2></div>
          <div className="segmented small" role="tablist" aria-label="Time range">{([[30, "30 days"], [90, "90 days"], [0, "All"]] as const).map(([v, l]) => <button key={v} role="tab" aria-selected={range === v} className={range === v ? "active" : ""} onClick={() => setRange(v)}>{l}</button>)}</div></div>
        <ScoreHistoryChart points={points}/>
      </section>
      <section className="card category-card">
        <span className="kicker">BY CATEGORY</span><h2>Where you're strongest</h2>
        {[...readiness.categories].sort((a, b) => b.pct - a.pct).map((c) => <button type="button" className="category-row" key={c.category} onClick={() => go("Preparedness Plan")}><div><span><Icon name={CATEGORY_ICON[c.category]} size={14}/>{c.category}</span><b>{c.pct}%</b></div><div className="progress"><i style={{ width: `${c.pct}%` }} className={c.pct < 50 ? "low" : ""}/></div><small>{c.done} of {plural(c.total, "task")}</small></button>)}
      </section>
    </div>

    <div className="progress-layout lower">
      <section className="card goal-card">
        <span className="kicker">FIRE-SEASON GOAL</span>
        {season.state === "ok" ? <>
          <h2>{season.inSeason ? "Fire season is under way" : `${season.days} days to get ready`}</h2>
          <p>{season.inSeason ? `Most fires in ${countyLabel(profile)} start ${season.range}. Finish these now:` : `Most fires in ${countyLabel(profile)} start ${season.range}. Finish these by ${season.readyBy!.toLocaleDateString("en-US", { month: "long", day: "numeric" })}${nextBand ? ` to reach ${nextBand.label.toLowerCase()}` : ""}:`}</p>
        </> : <><h2>Be ready year-round</h2><p>{season.state === "no-location" ? "Set your county to see when fires usually start there." : season.state === "loading" ? "Loading your county's fire season…" : "Fires can start in any month here. Focus on these:"}</p></>}
        {goalTasks.length ? <ul className="goal-list">{goalTasks.map((t) => <li key={t.id}><span className="next-icon"><Icon name={CATEGORY_ICON[t.category]} size={15}/></span><div><b>{t.title}</b><small>+{scoreGain(readiness, t)} pts · {t.time}</small></div><TaskAction task={t} compact/></li>)}</ul> : <p className="next-empty"><Icon name="check"/> Every task is done.</p>}
      </section>
      <section className="card activity-card">
        <span className="kicker">RECENT ACTIVITY</span><h2>What you've finished</h2>
        {activity.length ? <ol className="activity-list">{activity.slice(0, 8).map((t) => <li key={t.id}><span className={`activity-dot ${t.auto ? "auto" : ""}`}><Icon name={t.auto ? "spark" : "check"} size={12}/></span><div><b>{t.title}</b><small>{formatDate(t.doneAt!)} · {t.category} · {t.auto ? "detected from your profile" : "marked done"}</small></div><strong>+{scoreGain(readiness, t)}</strong></li>)}</ol>
          : <p className="next-empty">Tasks you finish will show up here with the date.</p>}
        {activity.length > 8 && <Button variant="ghost" onClick={() => go("Preparedness Plan")}>See all {activity.length} completed tasks <Icon name="arrow"/></Button>}
      </section>
    </div>
  </div>;
}

// ---- settings ------------------------------------------------------------------------

// Accessibility preferences apply to this device (stored locally), and take effect by
// toggling classes on <html> (see the a11y-* rules in enhancements.css).
type A11y = { text: "standard" | "large" | "larger"; reduceMotion: boolean; highContrast: boolean };
const A11Y_DEFAULT: A11y = { text: "standard", reduceMotion: false, highContrast: false };
const a11yStore = {
  get(): A11y { try { return { ...A11Y_DEFAULT, ...JSON.parse(localStorage.getItem("readyca-a11y") ?? "{}") }; } catch { return A11Y_DEFAULT; } },
  set(v: A11y) { try { localStorage.setItem("readyca-a11y", JSON.stringify(v)); } catch { /* storage unavailable */ } applyA11y(v); window.dispatchEvent(new Event("readyca-a11y")); },
};
function applyA11y(v: A11y) {
  const c = document.documentElement.classList;
  c.toggle("a11y-text-large", v.text === "large"); c.toggle("a11y-text-larger", v.text === "larger");
  c.toggle("a11y-reduce-motion", v.reduceMotion); c.toggle("a11y-high-contrast", v.highContrast);
}
if (typeof window !== "undefined") applyA11y(a11yStore.get());
function useA11y(): [A11y, (v: A11y) => void] {
  const [v, setV] = useState(a11yStore.get);
  useEffect(() => { const sync = () => setV(a11yStore.get()); window.addEventListener("readyca-a11y", sync); return () => window.removeEventListener("readyca-a11y", sync); }, []);
  return [v, a11yStore.set.bind(a11yStore)];
}

function Toggle({ label, detail, checked, onChange, id }: { label: string; detail: string; checked: boolean; onChange: (v: boolean) => void; id: string }) {
  return <div className="toggle-row"><div><label htmlFor={id}>{label}</label><small>{detail}</small></div><button id={id} type="button" role="switch" aria-checked={checked} className={`switch ${checked ? "on" : ""}`} onClick={() => onChange(!checked)}><span/></button></div>;
}

function SettingsSection({ icon, title, copy, children, id }: { icon: IconName; title: string; copy: string; children: ReactNode; id: string }) {
  return <section className="card settings-section" id={id} aria-labelledby={`${id}-title`}><header><span className="settings-icon"><Icon name={icon}/></span><div><h2 id={`${id}-title`}>{title}</h2><p>{copy}</p></div></header><div className="settings-body">{children}</div></section>;
}

function AccountSettings({ onSignIn, onSignOut }: { onSignIn: () => void; onSignOut: () => void }) {
  const user = useCurrentUser();
  const [name, setName] = useState(user.name === FALLBACK_NAME ? "" : user.name);
  const [status, setStatus] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  // Pick up the new value when the name changes (here or in another tab); only clear
  // the status message when a different account signs in, so "Name updated." stays visible.
  useEffect(() => { setName(user.name === FALLBACK_NAME ? "" : user.name); }, [user.name]);
  useEffect(() => { setStatus(null); }, [user.email]);
  if (!user.signedIn) return <SettingsSection id="account" icon="users" title="Account" copy="Sign in to save your household, plans, and progress across devices.">
    <div className="account-guest"><div className="avatar">{user.initials}</div><div><b>You're browsing as a guest</b><small>The sample household resets when you leave. Sign in or create an account to keep your own plan.</small></div><Button onClick={onSignIn}>Sign in</Button></div>
  </SettingsSection>;
  const save = async () => {
    const trimmed = name.trim().replace(/\s+/g, " ");
    if (!trimmed || !supabase) return;
    setSaving(true); setStatus(null);
    // Updating user metadata triggers onAuthStateChange, which refreshes the name app-wide.
    const { error } = await supabase.auth.updateUser({ data: { full_name: trimmed } });
    setSaving(false);
    setStatus(error ? { tone: "error", text: error.message } : { tone: "info", text: "Name updated." });
  };
  return <SettingsSection id="account" icon="users" title="Account" copy="Your name, sign-in email, and password.">
    <form className="account-row" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="avatar">{user.initials}</div>
      <div className="account-fields"><label>Display name<input value={name} maxLength={60} required placeholder="Your name" onChange={(e) => setName(e.target.value)}/></label><small>Signed in as {user.email}</small>{status && <span className={`auth-message ${status.tone}`}>{status.text}</span>}</div>
      <button className="btn btn-primary" type="submit" disabled={saving || !name.trim() || name.trim() === user.name}><span>{saving ? "Saving…" : "Save name"}</span></button>
    </form>
    <div className="settings-divider"/>
    <div className="password-block"><h3>Change password</h3><p>Use at least 8 characters. You'll stay signed in on this device.</p><NewPasswordForm submitLabel="Update password"/></div>
    <div className="settings-divider"/>
    <div className="settings-inline"><div><b>Sign out</b><small>Your plan stays saved to your account.</small></div><Button variant="secondary" onClick={onSignOut}>Sign out</Button></div>
  </SettingsSection>;
}

function Settings({ onSignIn, onSignOut }: { onSignIn: () => void; onSignOut: () => void }) {
  const user = useCurrentUser();
  const { profile, update, saveState } = useHousehold();
  const { readiness, go } = useReadiness();
  const [a11y, setA11y] = useA11y();
  const [notice, setNotice] = useState<string | null>(null);
  const prefs = profile.preferences;
  const setPref = (change: Partial<typeof prefs>) => update((p) => ({ ...p, preferences: { ...p.preferences, ...change } }));
  const flash = (text: string) => { setNotice(text); window.setTimeout(() => setNotice((n) => (n === text ? null : n)), 4000); };

  // Data export: everything ReadyCA stores about the household, as a JSON file.
  const download = () => {
    const data = { exportedAt: new Date().toISOString(), account: user.signedIn ? { name: user.name, email: user.email } : null, readiness: { score: readiness.score, band: readiness.band.label, tasksDone: readiness.tasks.filter((t) => t.done).map((t) => ({ id: t.id, title: t.title, doneAt: t.doneAt })) }, household: profile };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `readyca-household-${todayISO()}.json` });
    document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    flash("Your data was downloaded.");
  };
  const resetPlan = () => {
    if (!window.confirm("Reset your Preparedness Plan? Tasks you checked off and your score history will be cleared. Your household details stay.")) return;
    update((p) => ({ ...p, plan: { done: {}, history: [] } }));
    flash("Plan progress was reset.");
  };
  const deleteHousehold = () => {
    if (!window.confirm(`Delete all household data${user.signedIn ? " saved to your account" : ""}? This removes members, pets, vehicles, contacts, supplies, evacuation plans, and progress. This can't be undone.`)) return;
    update(() => emptyProfile());
    flash(user.signedIn ? "Household data deleted from your account." : "Sample household cleared.");
  };

  return <div className="settings-page"><PageTitle kicker="ACCOUNT & PREFERENCES" title="Settings" copy="Manage your account, location, notifications, accessibility, and your data."/>
    {notice && <div className="settings-toast" role="status"><Icon name="check" size={15}/>{notice}</div>}
    <nav className="settings-jump" aria-label="Settings sections">{[["account", "Account"], ["location", "Location"], ["notifications", "Notifications"], ["accessibility", "Accessibility"], ["privacy", "Data & privacy"]].map(([id, label]) => <a key={id} href={`#${id}`} onClick={(e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>{label}</a>)}</nav>

    <AccountSettings onSignIn={onSignIn} onSignOut={onSignOut}/>

    <SettingsSection id="location" icon="pin" title="Preparedness location" copy={`${locationLong(profile)}. Your county sets local fire risk and fire-season timing.`}>
      <LocationForm/>
      <div className="settings-inline"><div><b>Household</b><small>{plural(1 + profile.members.length, "person")} · {plural(profile.pets.length, "pet")} · {plural(profile.vehicles.length, "vehicle")}</small></div><Button variant="secondary" onClick={() => go("My Household")}>Manage household</Button></div>
    </SettingsSection>

    <SettingsSection id="notifications" icon="bell" title="Emergency notifications" copy="What appears in the bell menu while you use ReadyCA.">
      <Toggle id="pref-fires" label="Fire detections near home" detail="Alert when NASA satellites detect a fire within your chosen distance." checked={prefs.fireAlerts} onChange={(v) => setPref({ fireAlerts: v })}/>
      {prefs.fireAlerts && <div className="radius-row"><label htmlFor="pref-radius">Alert distance</label><select id="pref-radius" value={prefs.fireRadiusMiles} onChange={(e) => setPref({ fireRadiusMiles: Number(e.target.value) })}>{[10, 25, 50, 100].map((m) => <option key={m} value={m}>Within {m} miles</option>)}</select></div>}
      <Toggle id="pref-plan" label="Plan reminders" detail="Nudges for your highest-impact unfinished tasks." checked={prefs.planReminders} onChange={(v) => setPref({ planReminders: v })}/>
      <Toggle id="pref-season" label="Fire-season reminders" detail="A heads-up two months before your county's fire season." checked={prefs.seasonReminders} onChange={(v) => setPref({ seasonReminders: v })}/>
      <p className="settings-note"><Icon name="shield" size={14}/> ReadyCA doesn't send texts or emergency alerts. For evacuation orders, <a href="https://calalerts.org/" target="_blank" rel="noreferrer">sign up for your county's official alerts</a>.</p>
    </SettingsSection>

    <SettingsSection id="accessibility" icon="help" title="Accessibility" copy="Saved on this device.">
      <div className="toggle-row"><div><span className="setting-label" id="text-size-label">Text size</span><small>Makes text and controls larger throughout the app.</small></div>
        <div className="segmented small" role="radiogroup" aria-labelledby="text-size-label">{([["standard", "Standard"], ["large", "Large"], ["larger", "Extra large"]] as const).map(([v, l]) => <button key={v} role="radio" aria-checked={a11y.text === v} className={a11y.text === v ? "active" : ""} onClick={() => setA11y({ ...a11y, text: v })}>{l}</button>)}</div></div>
      <Toggle id="a11y-motion" label="Reduce motion" detail="Turns off animations and smooth scrolling." checked={a11y.reduceMotion} onChange={(v) => setA11y({ ...a11y, reduceMotion: v })}/>
      <Toggle id="a11y-contrast" label="Higher contrast" detail="Darker text and stronger borders." checked={a11y.highContrast} onChange={(v) => setA11y({ ...a11y, highContrast: v })}/>
    </SettingsSection>

    <SettingsSection id="privacy" icon="shield" title="Data & privacy" copy="What ReadyCA stores and how to take it with you or remove it.">
      <ul className="privacy-list">
        <li><b>Your household plan</b> (people, pets, vehicles, contacts, supplies, evacuation plans, and progress) {user.signedIn ? "is saved to your account. Database rules let only you read or change it." : "stays in this browser tab while you explore the sample household."}</li>
        <li><b>Addresses you search</b> are sent to OpenStreetMap's address and routing services to find places and routes.</li>
        <li><b>Fire detections</b> come from NASA FIRMS; your location isn't sent there.</li>
        <li><b>Accessibility and notification read status</b> are stored only on this device.</li>
      </ul>
      <div className="privacy-actions">
        <div className="settings-inline"><div><b>Download my data</b><small>A JSON file of everything ReadyCA has about your household.</small></div><Button variant="secondary" icon="download" onClick={download}>Download</Button></div>
        <div className="settings-inline"><div><b>Reset plan progress</b><small>Clears checked-off tasks and score history. Household details stay.</small></div><Button variant="secondary" onClick={resetPlan}>Reset progress</Button></div>
        <div className="settings-inline danger"><div><b>Delete household data</b><small>Removes your household plan{user.signedIn ? " from your account" : ""}. Your sign-in stays active.</small></div><Button variant="danger" onClick={deleteHousehold}>Delete data</Button></div>
      </div>
      {saveState === "error" && <p className="settings-note error">Changes couldn't be saved to your account right now.</p>}
    </SettingsSection>
  </div>;
}

function PageTitle({kicker,title,copy}:{kicker:string;title:string;copy:string}){return <section className="page-title"><span className="kicker">{kicker}</span><h1>{title}</h1><p>{copy}</p></section>}
function Info({label,value}:{label:string;value:string}){return <div className="info-row"><span>{label}</span><b>{value}</b></div>}

export default App;
