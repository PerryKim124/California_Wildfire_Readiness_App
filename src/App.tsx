import { Fragment, createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { FunctionsHttpError, isAuthRetryableFetchError, type Session } from "@supabase/supabase-js";
import { supabase, authStorageKey, loadProgress, saveProgress } from "./lib/supabase";
import { CurrentUserContext, FALLBACK_NAME, initialsFor, possessive, useCurrentUser, userFromSession, type CurrentUser } from "./lib/currentUser";
import { OFFLINE, isOnline, markNetworkFailure, useBrowserOnline, markNetworkOk, setUnsavedChanges, useOnline, withTimeout } from "./lib/network";
import { OfflineContext, readOfflinePlan, removeOfflinePlan, storedSessionUserId, useOffline, writeOfflinePlan, type OfflinePlan } from "./lib/offlinePlan";
import OfflineBanner, { OfflinePlanSettings, useRequestedAccessTab } from "./components/OfflineBanner";
import {
  ALL_RESOURCES, CA_COUNTIES, CONTACT_KINDS, HouseholdContext, MEMBER_TYPES, OWNER_ID, PET_CHECKS, PET_SPECIES, RESOURCE_CATALOG, ROLES, VEHICLE_POWER,
  MAX_EVAC_PLANS, activeEvacPlan, analyzeHousehold, countyLabel, demoProfile, emptyProfile, initials, loadHousehold, locationLong, locationShort, memberLabel, newEvacPlan, newId, newPet, petScore, plural, saveHousehold, savedEvacPlans, useHousehold,
  type Contact, type ContactKind, type EvacPlan, type EvacuationMap as EvacuationState, type HouseholdProfile, type MapPlace, type Member, type MemberType, type Pet, type ResourceStatus, type SaveState, type SavedRoute, type Vehicle,
} from "./lib/household";
import { NO_EDIT_ACCESS, OFFLINE_SAVE_ERROR } from "./lib/household";
import { ADVISOR_QUESTIONS, type AdvisorContext } from "./lib/advisor";
import { MENU_SUGGESTIONS, actionKey, newConversation, respondToAction, respondToText, type Action, type ConversationState, type Reply, type Suggestion } from "./lib/advisorEngine";
import { loadKnowledge, type Block, type KnowledgeBase } from "./lib/calfireKnowledge";
import { formatPrice, loadProducts, needsForResource, needsForTask, productsFor, sourceNote, stockLabel, type Need, type Product, type ProductCatalog } from "./lib/products";
import { ALERTS, EVACUATION_STEPS, MYTHS, SCENARIOS, bagItems, dailyChallenge, drawScenarios, shuffle, type Scenario } from "./lib/games";
import Badge from "./components/Badge";
import BrandMark from "./components/BrandMark";
import Button from "./components/Button";
import Icon, { type IconName } from "./components/Icon";
import LanguageSelect from "./components/LanguageSelect";
import ScoreRing from "./components/ScoreRing";
import CommandMenu, { SHORTCUT, type Command } from "./components/CommandMenu";
import { BottomNav, PAGES, SidebarNav } from "./components/Navigation";
import ReadinessRing from "./components/ReadinessRing";
import ScoreToast from "./components/ScoreToast";
import GuestGuide from "./components/GuestGuide";
import { clearGuestHousehold, readGuestHousehold, saveGuestHousehold } from "./lib/guest";
import { useModalFocus } from "./lib/useModalFocus";
import PageSkeleton from "./components/PageSkeleton";
import ThemeToggle from "./components/ThemeToggle";
import GameScene from "./components/GameScene";
import ContactGraph from "./components/ContactGraph";
import Landing from "./landing/Landing";
import { navigate, pathForPage, restoreScroll, currentRoute, useRoute } from "./lib/router";
import { prefersReducedMotion, setFireEffects, toggleTheme, useFireEffects, useTheme } from "./lib/theme";
import Auth, { NewPasswordForm, ResetPassword } from "./Auth";
import FireMap from "./FireMap";
import FireHistoryPanel, { BarChart, type Bar } from "./FireHistory";
import { MONTHS, MONTHS_LONG, inSeason, loadFireHistory, summarize, type FireSeason, type HistorySummary } from "./lib/fireHistory";
import { improvementPaths, phrase } from "./lib/paths";
import { SOURCES, SOURCE_ORGS, type SourceOrg } from "./lib/sources";
import { BANDS, PLAN_TASKS, TASK_CATEGORIES, computeReadiness, isoDay, scoreGain, syncPlanRecord, taskMinutes, todayISO, type Readiness, type TaskCategory, type TaskState } from "./lib/readiness";
import EvacuationMap, { type PickTarget } from "./EvacuationMap";
import LocalFireMap from "./LocalFireMap";
import MapBoundary from "./MapBoundary";
import { KIND_LABEL, getCaliforniaFires, isThreat, type FireDetection } from "./lib/firms";
import { ALERT_ACTIONS, forecastPage, getWeatherAlerts, type WeatherAlert } from "./lib/nwsAlerts";
import { PERISHABLE, SOON_DAYS, daysUntil, expiringItems, normalizeExpiry } from "./lib/expiry";
import { NOT_SET_UP, SharingContext, acceptInvite, captureInvite, clearPendingInvite, createInvite, inviteLink, myHouseholdPeople, myInvites, pendingInvite, removeMembership, revokeInvite, saveChoice, savedChoice, setPersonRole, sharedWithMe, useSharing, type Access, type HouseholdPerson, type Invite, type SharedHousehold } from "./lib/sharing";
import { getIncidents, type Incident } from "./lib/calfire";
import { aqiLevel, getAirQuality, type AirQuality } from "./lib/airQuality";
import { getWind, groupFires, headlineFire, windEffect, LIGHT_WIND_MPH, type FireGroup, type WindEffect, type WindReading, type WindResult } from "./lib/wind";
import { ZONE_CHECK_MS, getHomeZone, getZoneStatus, parseZone, zoneCode, zonePlaceKey, zoneUrl, type ActiveZone, type HomeZone, type ZoneStatus } from "./lib/evacZone";
import { compassPoint, describePoint, directionTo, directionsUrl, milesBetween, nearestFireToLine, planRoutes, searchPlaces, simplifyLine, toMiles, type Route, type RoutePlan } from "./lib/geo";
import { activeLocale, useI18n } from "./lib/i18n";
import { clearDeviceData, deviceKey, exportDeviceData } from "./lib/deviceStorage";
import { clearTranslationCache } from "./lib/machineTranslate";
import { householdValues, rememberPersonal, roadsIn } from "./lib/personalText";
import { ALERT_CHANNELS, BACKUP_TARGET_HOURS, BASE_MINUTES, DEVICES, MED_CHECKS, MED_GOAL_DAYS, MED_MIN_DAYS, NEEDS, TRANSPORT, analyzeAccess, deviceInfo, isEmail, isStale, needInfo, patchPersonAccess, personAccess, sameEmail, suggestNeeds, type AbilityNeed, type AccessAnalysis, type AccessPerson, type AccessPlan, type Caregiver, type DeviceKind, type MedicalDevice, type Medication, type PersonAccessPatch, type TransportMode } from "./lib/accessibility";
import "./enhancements.css";
import "./accessibility.css";
import RiskLevel from "./components/RiskLevel";

// Readiness state shared by the Dashboard, Plan, Progress, score explainer, notifications, and
// report: the computed model (lib/readiness.ts), the animated score shown in rings, task
// actions, and navigation.
// `go` also accepts "Preparedness Report" (the Plan tab of the Preparedness Plan) and
// "Page#section" to scroll to a section, e.g. "Settings#sources".
type PlanTab = "todo" | "plan";
type ReadinessContextValue = { readiness: Readiness; score: number; setTaskDone: (id: string, done: boolean) => void; go: (page: string) => void; planTab: PlanTab; setPlanTab: (tab: PlanTab) => void };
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
    if (prefersReducedMotion()) { setShown(target); return; }
    const timer = window.setTimeout(() => setShown((v) => v + Math.sign(target - v) * Math.max(1, Math.round(Math.abs(target - v) / 8))), 30);
    return () => window.clearTimeout(timer);
  }, [shown, target]);
  return shown;
}

const COMMAND_KEYWORDS: Record<string, string> = { "My Household": "people pets vehicles contacts supplies kit", "Wildfire Risk": "map fires incidents", "Evacuation": "route map leave shelter", "Accessibility": "medical alerts medication caregiver", "Preparedness Plan": "tasks to do checklist", "Emergency Decision Game": "practice quiz", "AI Readiness Advisor": "ask chat question", "Progress": "score history", "Settings": "account language notifications privacy", "Leave Now": "evacuate go now leave checklist grab" };

function App() {
  const route = useRoute();
  const [session, setSession] = useState<Session | null>(null);
  const userId = session?.user.id;
  // The copy of the plan saved on this device (lib/offlinePlan.ts), while the app shows it read-only
  // because the server can't be reached. offlineRef follows it without waiting for a render.
  const [offlineCopy, setOfflineCopy] = useState<OfflinePlan | null>(null);
  const offlineRef = useRef<OfflinePlan | null>(null);
  const [blockedAt, setBlockedAt] = useState(0); // last time a change was refused while read-only
  const [loadAttempt, setLoadAttempt] = useState(0); // bumped to load the household again after reconnecting
  // Shared households (lib/sharing.ts). `viewing` is someone else's household on screen (null: your
  // own); everything that loads or saves the household uses `hid`, the owner's id.
  const [viewing, setViewing] = useState<SharedHousehold | null>(null);
  const viewingRef = useRef<SharedHousehold | null>(null);
  viewingRef.current = viewing;
  const hid = viewing?.ownerId ?? userId;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  const [sharedList, setSharedList] = useState<SharedHousehold[]>([]);
  const [sharedTick, setSharedTick] = useState(0);
  const [shareNotice, setShareNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  useState(() => captureInvite()); // an ?invite= code in the address, kept until it's accepted
  const choiceFor = useRef<string | undefined>(undefined); // account whose saved household choice was applied
  // Shown with the copy: the account's name, but never a session usable for server requests.
  const user = useMemo<CurrentUser>(() => session || !offlineCopy ? userFromSession(session) : offlineUser(offlineCopy.name), [session, offlineCopy]);
  const active = route.page ?? "Dashboard";
  const planTab: PlanTab = route.planTab ?? "todo";
  const setPlanTab = useCallback((tab: PlanTab) => navigate(tab === "plan" ? "/plan/emergency-plan" : "/plan", { quiet: true }), []);
  const { t } = useI18n();
  const [scoreOpen, setScoreOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const theme = useTheme();
  const fireEffects = useFireEffects();
  const [panel, setPanel] = useState<"notifications" | "help" | null>(null);
  // True while finishing a password-recovery link: the link signs the person in, but they
  // must set a new password before entering the app. Read from the URL so it's known at once.
  const recovering = useRef(typeof window !== "undefined" && /type=recovery/.test(window.location.hash));
  const [resetting, setResetting] = useState(recovering.current);
  const afterRecovery = useRef<"app" | "setup">("app");
  // False while a saved session or its household is still loading, so an app page opened from a
  // link or refreshed shows a skeleton instead of the sample household.
  const [ready, setReady] = useState(!supabase);
  const [sessionChecked, setSessionChecked] = useState(!supabase);
  const previousUserId = useRef<string | undefined>(undefined);

  // Household profile: the guest demo until someone signs in, then that account's own data.
  const [household, setHousehold] = useState<HouseholdProfile>(() => readGuestHousehold() ?? demoProfile());
  const [saveState, setSaveState] = useState<SaveState>("local");
  const [saveError, setSaveError] = useState<string | null>(null);
  const householdOwner = useRef<string | undefined>(undefined); // account the loaded profile belongs to; saving is only allowed for it
  const householdDirty = useRef(false);
  const pendingSave = useRef<{ userId: string; profile: HouseholdProfile } | null>(null);
  const updateHousehold = useCallback((change: (p: HouseholdProfile) => HouseholdProfile) => {
    if (offlineRef.current) { setBlockedAt(Date.now()); return; } // the device copy can't be changed
    if (viewingRef.current?.role === "viewer") { setBlockedAt(Date.now()); return; } // shared with view-only access
    householdDirty.current = true; setHousehold(change);
  }, []);

  // Tell the page translator which text is personal, during render so it knows before the text is
  // on the page. These values are never sent for translation or cached (lib/personalText.ts).
  useMemo(() => rememberPersonal("household", householdValues(household)), [household]);
  useMemo(() => rememberPersonal("user", user.signedIn && user.name !== FALLBACK_NAME ? [user.name, user.firstName, user.email] : []), [user]);
  useMemo(() => rememberPersonal("sharing", [viewing, ...sharedList].flatMap((h) => (h ? [h.ownerName, h.ownerEmail] : []))), [viewing, sharedList]);

  // The readiness score is computed from the household profile, never stored as a free number.
  const readiness = useMemo(() => computeReadiness(household), [household]);
  const score = useAnimatedNumber(readiness.score);
  const lastTask = useRef<{ id: string; at: number } | null>(null); // offered as "Undo" in the score toast
  const setTaskDone = useCallback((id: string, done: boolean) => {
    lastTask.current = done ? { id, at: Date.now() } : null;
    updateHousehold((p) => {
      const next = { ...p.plan.done };
      if (done) next[id] = todayISO(); else delete next[id];
      return { ...p, plan: { ...p.plan, done: next } };
    });
  }, [updateHousehold]);
  // Date automatic tasks when they're first satisfied and log today's score for the Progress tracker.
  useEffect(() => {
    if (offlineRef.current) return; // nothing is recorded into the read-only device copy
    const plan = syncPlanRecord(household, readiness);
    if (plan) updateHousehold((p) => ({ ...p, plan }));
  }, [readiness]);

  // CHANGE 13: Saves run one at a time, in order. Without this, a slow autosave could finish
  // after a newer save and put the old caregiver address back.
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const queueSave = (id: string, profile: HouseholdProfile): Promise<string | null> => {
    const run = saveQueue.current.then(() => saveHousehold(id, profile, userIdRef.current ?? id)).catch((e) => (e instanceof Error ? e.message : "Unexpected error"));
    saveQueue.current = run;
    return run;
  };

  // Households whose edits the server refused. They stay view-only until the page is reloaded, even
  // if the list says "editor", so automatic saves can't keep retrying.
  const refusedEdits = useRef(new Set<string>());
  const usableRole = (h: SharedHousehold): SharedHousehold => (refusedEdits.current.has(h.ownerId) ? { ...h, role: "viewer" } : h);
  /** The server refused an edit to a shared household. Show it as it's really saved, view-only,
   *  instead of leaving edits on screen that its owner will never see. */
  const undoRefusedEdit = (id: string) => {
    refusedEdits.current.add(id);
    const v = viewingRef.current;
    if (!v || v.ownerId !== id) return;
    const viewOnly = usableRole(v);
    householdDirty.current = false; pendingSave.current = null;
    viewingRef.current = viewOnly; setViewing(viewOnly);
    setShareNotice({ tone: "error", text: NO_EDIT_ACCESS });
    setLoadAttempt((n) => n + 1);
  };

  const flushHousehold = async () => {
    const pending = pendingSave.current;
    if (!pending) return;
    pendingSave.current = null;
    const error = await queueSave(pending.userId, pending.profile);
    if (error === OFFLINE_SAVE_ERROR) {
      // Keep the edits and try again when the connection is back (see the retry effect below).
      // Only the newest edits are ever written, through the same queue, so order is kept.
      markNetworkFailure();
      if (!pendingSave.current) pendingSave.current = pending;
      if (householdOwner.current === pending.userId) { setSaveError(error); setSaveState("offline"); }
      return;
    }
    if (error === NO_EDIT_ACCESS) { undoRefusedEdit(pending.userId); return; }
    if (!error) { markNetworkOk(); keepOfflineCopy(pending.userId, pending.profile); }
    if (householdOwner.current === pending.userId) { setSaveError(error); setSaveState(error ? "error" : "saved"); }
  };

  // CHANGE 14: Save the newest edits immediately and report whether it worked. It always
  // writes, even if autosave seems done, because an earlier autosave may have failed. A failed
  // save is put back in line so signing out still tries again.
  const latestHousehold = useRef(household);
  latestHousehold.current = household;
  const saveNow = async (): Promise<string | null> => {
    if (offlineRef.current) return "You're offline. Reconnect to make changes.";
    if (!userId || !hid) return "Sign in to save your household.";
    if (viewingRef.current?.role === "viewer") return "You can view this household but not change it.";
    if (householdOwner.current !== hid) return "Your household hasn't loaded, so changes can't be saved. Refresh the page and try again.";
    const profile = latestHousehold.current;
    pendingSave.current = null; setSaveState("saving");
    const error = await queueSave(hid, profile);
    if (error === NO_EDIT_ACCESS) { undoRefusedEdit(hid); return error; }
    if (householdOwner.current === hid) {
      if (error && !pendingSave.current) pendingSave.current = { userId: hid, profile };
      if (error === OFFLINE_SAVE_ERROR) markNetworkFailure();
      else if (!error) { markNetworkOk(); keepOfflineCopy(hid, profile); }
      setSaveError(error); setSaveState(error === OFFLINE_SAVE_ERROR ? "offline" : error ? "error" : "saved");
    }
    return error;
  };

  // Edits made while offline are saved as soon as the connection is back (checked every 15 s too,
  // because the browser's "online" event isn't reliable).
  useEffect(() => {
    if (saveState !== "offline") return;
    const retry = () => { if (navigator.onLine !== false) void flushHousehold(); };
    window.addEventListener("online", retry);
    const timer = window.setInterval(retry, 15_000);
    return () => { window.removeEventListener("online", retry); window.clearInterval(timer); };
  }, [saveState]);
  useEffect(() => { setUnsavedChanges(saveState === "saving" || saveState === "offline"); }, [saveState]);

  // Save household edits shortly after they happen (debounced so typing doesn't spam the database).
  useEffect(() => {
    if (!householdDirty.current || !hid || householdOwner.current !== hid) return;
    pendingSave.current = { userId: hid, profile: household }; // userId here is the household's id
    setSaveState("saving");
    const timer = window.setTimeout(flushHousehold, 600);
    return () => window.clearTimeout(timer);
  }, [household, hid]);

  // A guest's changes to the sample household survive a refresh, in this tab only.
  useEffect(() => {
    if (!userId && saveState === "local" && !householdOwner.current && householdDirty.current) saveGuestHousehold(household);
  }, [household, userId, saveState]);

  const showGuestHousehold = () => {
    clearGuestHousehold();
    householdOwner.current = undefined; householdDirty.current = false; pendingSave.current = null;
    setHousehold(demoProfile()); setSaveState("local"); setSaveError(null);
  };

  // ---- the offline copy -------------------------------------------------------------
  const userName = useRef(user.name);
  userName.current = user.name;
  /** Update the device copy after a successful load or save of this account's household. */
  const keepOfflineCopy = (id: string, profile: HouseholdProfile) => { if (householdOwner.current === id && id === userIdRef.current) writeOfflinePlan(id, profile, userName.current); }; // your own household only
  /** Show the device copy, read-only. Nothing is saved, and the server isn't asked for anything with it. */
  const showOfflineCopy = (copy: OfflinePlan) => {
    markNetworkFailure();
    viewingRef.current = null; setViewing(null); // the copy is always your own household
    const same = offlineRef.current?.userId === copy.userId && offlineRef.current.savedAt === copy.savedAt;
    offlineRef.current = same ? offlineRef.current : copy;
    householdOwner.current = undefined; householdDirty.current = false; pendingSave.current = null;
    if (!same) { setOfflineCopy(copy); setHousehold(copy.profile); }
    setSaveState("readonly"); setSaveError(null); setReady(true); setSessionChecked(true);
    // Open the plan rather than the landing, sign-in, or setup page.
    if (currentRoute().entry !== "app") navigate("/dashboard", { replace: true });
  };
  /** Stop showing the copy (signed out, session no longer valid, or removed in Settings). */
  const exitOfflineCopy = (to: string | null) => {
    if (!offlineRef.current) return;
    offlineRef.current = null; setOfflineCopy(null);
    showGuestHousehold(); setReady(true);
    if (to) navigate(to);
  };
  const leaveOfflineCopy = () => {
    if (!offlineRef.current) return;
    if (!userId) { exitOfflineCopy("/"); return; }
    // Signed in, but the household can't load until the connection is back.
    offlineRef.current = null; setOfflineCopy(null);
    setHousehold(emptyProfile()); setSaveState("error"); setSaveError("Couldn't load your household: you're offline. Reconnect to see it. Changes won't be saved.");
  };

  // Keep the session in sync with Supabase (sign in, sign out, name changes, page reloads).
  useEffect(() => {
    if (!supabase) return;
    const auth = supabase.auth;
    // Offline, an expired access token can't be refreshed, so getSession() reports no session
    // (after retrying for about 25 seconds) even though the person never signed out; supabase-js
    // keeps that session in storage. So the device copy is shown when it belongs to the account
    // whose session is still stored here. No stored session means signed out (or removed by
    // Supabase as invalid), and the copy goes too.
    const stored = readOfflinePlan();
    const copy = stored && storedSessionUserId(authStorageKey) === stored.userId ? stored : null;
    if (stored && !copy) removeOfflinePlan();
    let settled = false;
    if (copy && navigator.onLine === false) showOfflineCopy(copy);
    // A connection that accepts requests but never answers: don't keep a skeleton up meanwhile.
    const slow = copy ? window.setTimeout(() => { if (!settled) showOfflineCopy(copy); }, 5000) : undefined;
    auth.getSession().then(({ data, error }) => {
      settled = true;
      setSession(data.session);
      if (data.session) return;
      if (copy && error && isAuthRetryableFetchError(error)) { showOfflineCopy(copy); return; }
      if (copy) { removeOfflinePlan(); exitOfflineCopy("/signin"); }
      setReady(true);
    }).catch(() => { settled = true; if (copy) showOfflineCopy(copy); else setReady(true); }).finally(() => setSessionChecked(true));
    const { data } = auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === "PASSWORD_RECOVERY") { recovering.current = true; setResetting(true); }
      // Signed out (here or in another tab), or Supabase found the session invalid.
      if (event === "SIGNED_OUT") { removeOfflinePlan(); exitOfflineCopy("/signin"); }
    });
    return () => { window.clearTimeout(slow); data.subscription.unsubscribe(); };
  }, []);

  // While showing the copy, keep trying to reconnect: restore the session, then load the newest
  // household from Supabase (the load below) before anything can be changed again.
  useEffect(() => {
    if (!offlineCopy || !supabase) return;
    const auth = supabase.auth;
    let busy = false, stopped = false;
    const attempt = async () => {
      if (busy || stopped || navigator.onLine === false) return;
      busy = true;
      try {
        const { data, error } = await withTimeout(auth.getSession(), 15_000, "Reconnecting");
        if (stopped) return;
        if (data.session) { setLoadAttempt((n) => n + 1); setSession(data.session); }
        else if (!error || !isAuthRetryableFetchError(error)) { removeOfflinePlan(); exitOfflineCopy("/signin"); }
      } catch { /* still offline */ } finally { busy = false; }
    };
    window.addEventListener("online", attempt);
    const timer = window.setInterval(attempt, 20_000);
    return () => { stopped = true; window.removeEventListener("online", attempt); window.clearInterval(timer); };
  }, [offlineCopy]);

  // When the account changes, load that account's progress and household.
  // Accounts without a household profile yet go through household setup.
  useEffect(() => {
    const signedOut = previousUserId.current && !userId;
    previousUserId.current = userId;
    if (signedOut) { offlineRef.current = null; setOfflineCopy(null); viewingRef.current = null; setViewing(null); choiceFor.current = undefined; showGuestHousehold(); setReady(true); navigate("/"); return; }
    if (!userId || !hid) return;
    // Open the household this account had open last time (someone else's, shared with them).
    if (choiceFor.current !== userId) {
      choiceFor.current = userId;
      const choice = savedChoice(userId);
      if (choice && choice.ownerId !== viewingRef.current?.ownerId && !offlineRef.current) { viewingRef.current = choice; setViewing(choice); return; }
    }
    const sharedNow = hid !== userId;
    // This account's device copy stays on screen (read-only) while its newest household loads.
    // Never show (or save) another account's household while this one loads.
    const shown = offlineRef.current?.userId === userId ? offlineRef.current : null;
    const deviceCopy = readOfflinePlan();
    const copy = shown ?? (deviceCopy?.userId === userId ? deviceCopy : null);
    householdOwner.current = undefined; householdDirty.current = false; pendingSave.current = null;
    if (!shown) { offlineRef.current = null; setOfflineCopy(null); setHousehold(emptyProfile()); setSaveState("idle"); setSaveError(null); }
    if (copy && navigator.onLine === false) { showOfflineCopy(copy); return; } // the reconnect loop loads it later
    let cancelled = false;
    // Where a signed-in person lands: setup if it isn't finished; the page they asked for if it's
    // an app page; otherwise the dashboard.
    const enter = () => {
      if (afterRecovery.current === "setup") navigate("/setup", { replace: true });
      else if (currentRoute().entry !== "app") navigate("/dashboard", { replace: true });
      else restoreScroll();
    };
    Promise.all([sharedNow ? Promise.resolve(null) : withTimeout(loadProgress(userId), 12_000).catch(() => null), loadHousehold(hid),
      // The role in a shared household comes from the server, before anything can be edited.
      sharedNow ? withTimeout(sharedWithMe(), 12_000).catch(() => null) : Promise.resolve(null)]).then(([saved, loaded, list]) => {
      if (cancelled) return;
      const listed = list?.find((x) => x.ownerId === hid);
      if (listed) { const confirmed = usableRole(listed); saveChoice(userId, confirmed); viewingRef.current = confirmed; setViewing(confirmed); }
      if (sharedNow && !loaded.error && !loaded.profile) {
        // Not shared with this account anymore (or sharing was turned off): back to your own.
        setShareNotice({ tone: "error", text: "That household isn't shared with you anymore, so your own household is shown." });
        saveChoice(userId, null); viewingRef.current = null; setViewing(null);
        return;
      }
      // Server unreachable: show this account's device copy if there is one. A permission error
      // or a missing household is an answer from the server, not being offline.
      if (loaded.offline) { markNetworkFailure(); if (copy) { showOfflineCopy(copy); return; } }
      setReady(true);
      householdDirty.current = false;
      offlineRef.current = null; setOfflineCopy(null);
      setHousehold(loaded.profile ?? emptyProfile());
      if (loaded.error) {
        // Don't risk overwriting a household we couldn't read: keep edits local and say so.
        setSaveState("error"); setSaveError(loaded.offline ? "Couldn't load your household: you're offline and this device has no saved copy. Reconnect to load it. Changes won't be saved." : `Couldn't load your household (${loaded.error}). Changes won't be saved.`);
        afterRecovery.current = saved || loaded.offline ? "app" : "setup";
        if (!recovering.current) enter();
        return;
      }
      markNetworkOk();
      setSaveState("idle");
      householdOwner.current = hid;
      if (loaded.profile) keepOfflineCopy(hid, loaded.profile);
      afterRecovery.current = sharedNow || (saved && loaded.profile) ? "app" : "setup";
      // During password recovery, stay on the "set a new password" screen.
      if (!recovering.current) enter();
    });
    return () => { cancelled = true; };
  }, [userId, hid, loadAttempt]);

  // ---- shared households ------------------------------------------------------------
  /** Show someone's shared household, or your own (null). Pending edits are saved first. */
  const openHousehold = (h: SharedHousehold | null) => {
    if (!userId || offlineRef.current) return;
    if ((h?.ownerId ?? null) === (viewingRef.current?.ownerId ?? null)) return;
    void flushHousehold();
    saveChoice(userId, h);
    viewingRef.current = h; setViewing(h);
    navigate("/dashboard");
  };
  // The list of households shared with this account; it also corrects a stale saved choice.
  useEffect(() => {
    if (!userId || offlineCopy || !supabase) { setSharedList([]); return; }
    let cancelled = false;
    sharedWithMe().then((all) => {
      if (cancelled) return;
      const list = all.map(usableRole);
      setSharedList(list);
      const v = viewingRef.current;
      const now = v && list.find((x) => x.ownerId === v.ownerId);
      if (now && (now.role !== v.role || now.ownerName !== v.ownerName)) { saveChoice(userId, now); viewingRef.current = now; setViewing(now); }
    }, () => { if (!cancelled) setSharedList([]); });
    return () => { cancelled = true; };
  }, [userId, offlineCopy, sharedTick]);
  // Accept an invite link once signed in (sign in first if needed).
  const accepting = useRef(false);
  useEffect(() => {
    if (!sessionChecked || offlineCopy || !supabase || accepting.current) return;
    const code = pendingInvite();
    if (!code) return;
    if (!userId) { if (currentRoute().entry !== "auth") navigate("/signin", { replace: true }); return; }
    if (!ready) return;
    accepting.current = true;
    acceptInvite(code).then((h) => {
      clearPendingInvite();
      setShareNotice({ tone: "ok", text: t(h.role === "editor" ? "You joined {name}'s household. You can view and edit its plan." : "You joined {name}'s household. You can view its plan.", { name: h.ownerName || t("their") }) });
      setSharedTick((n) => n + 1);
      openHousehold(h);
    }, (e: unknown) => {
      clearPendingInvite();
      setShareNotice({ tone: "error", text: e instanceof Error ? e.message : "Couldn't accept the invite." });
    }).finally(() => { accepting.current = false; });
  }, [sessionChecked, userId, ready, offlineCopy]);

  const signOut = async () => {
    const unsavedOffline = !offlineRef.current && saveState === "offline" && !!pendingSave.current;
    if (unsavedOffline && !window.confirm(t("Your latest changes aren't saved yet because you're offline. Sign out anyway? Those changes will be lost."))) return;
    if (!offlineRef.current && !unsavedOffline) await flushHousehold();
    // The device copy goes first, so even if signing out stalls, reopening the app can't show it.
    removeOfflinePlan();
    await signOutOnDevice();
    offlineRef.current = null; setOfflineCopy(null); viewingRef.current = null; setViewing(null); choiceFor.current = undefined; setSession(null);
    showGuestHousehold(); navigate("/");
  };

  // Deletes the account through the delete-account Edge Function (only the server may remove a
  // sign-in), then clears this device. Resolves to an error message, or null when it's gone.
  const deleteAccount = async (email: string): Promise<string | null> => {
    if (!supabase || !userId) return "Sign in to delete your account.";
    await saveQueue.current; // let a save that's already running finish first
    const { error } = await supabase.functions.invoke("delete-account", { body: { confirmEmail: email }, timeout: 30_000 });
    if (error) {
      if (!(error instanceof FunctionsHttpError)) return "Couldn't confirm that your account was deleted. Check your connection, then try again.";
      const response = error.context as Response;
      const body = await response.json().catch(() => null);
      if (response.status === 404 && body?.code === "NOT_FOUND") return "Account deletion isn't set up on this site yet, so nothing was deleted.";
      return body?.error ?? "Your account couldn't be deleted. Please try again.";
    }
    showGuestHousehold(); // also stops any waiting autosave
    clearAccountFromDevice(userId);
    removeOfflinePlan();
    await supabase.auth.signOut({ scope: "local" });
    navigate("/");
    return null;
  };

  const finishSetup = async () => {
    if (userId) {
      saveProgress(userId, { score: readiness.score, completed_tasks: readiness.tasks.filter((t) => t.done).map((t) => t.id) });
      // Save even if nothing was edited, so the account counts as set up next time.
      if (householdOwner.current === userId) { pendingSave.current = { userId, profile: household }; setSaveState("saving"); flushHousehold(); }
    }
    navigate("/dashboard");
  };

  useEffect(() => {
    if (!userId || householdOwner.current !== userId || route.entry !== "app") return;
    const timer = window.setTimeout(() => saveProgress(userId, { score: readiness.score, completed_tasks: readiness.tasks.filter((t) => t.done).map((t) => t.id) }), 1500);
    return () => window.clearTimeout(timer);
  }, [readiness.score, userId, route.entry]);

  const go = (target: string) => {
    const [name, section] = target.split("#");
    // The Preparedness Report now lives in the Preparedness Plan, as its "Plan" tab.
    setMenuOpen(false); setPanel(null);
    navigate(pathForPage(name), { section });
  };

  const openAuth = (mode: "signin" | "signup") => navigate(mode === "signup" ? "/signup" : "/signin");

  // Household setup needs an account: send people who open its link signed out to sign up.
  useEffect(() => { if (sessionChecked && !session && supabase && route.entry === "setup") navigate("/signup", { replace: true }); }, [sessionChecked, session, route.entry]);
  useEffect(() => { document.title = route.page ? `${t(route.page)} · ReadyCA` : `ReadyCA: ${t("California wildfire readiness")}`; }, [route.page, t]);
  useEffect(() => { if (ready && !userId) restoreScroll(); }, [ready]);
  // Close menus when the page changes, including with the browser's back button.
  useEffect(() => { setMenuOpen(false); setPanel(null); setScoreOpen(false); }, [route.path]);

  const commands: Command[] = [
    ...PAGES.map(([page, icon]): Command => ({ id: pathForPage(page).slice(1), label: page, icon, group: "Screens", keywords: COMMAND_KEYWORDS[page], run: () => go(page) })),
    { id: "leave", label: "Leave now: evacuation checklist", icon: "route", group: "Screens", keywords: COMMAND_KEYWORDS["Leave Now"], run: () => go("Leave Now") },
    { id: "emergency-plan", label: "Your household's emergency plan", icon: "file", group: "Screens", keywords: "report print share", run: () => go("Preparedness Report") },
    { id: "theme", label: theme === "night" ? "Switch to day" : "Switch to night", icon: theme === "night" ? "sun" : "moon", group: "Actions", keywords: "theme dark light", run: () => toggleTheme(document.querySelector(".theme-toggle")) },
    { id: "fire", label: fireEffects ? "Turn fire effects off" : "Turn fire effects on", icon: "flame", group: "Actions", keywords: "animation motion", run: () => setFireEffects(!fireEffects) },
    { id: "language", label: "Change language", icon: "globe", group: "Actions", keywords: "translate español 中文", run: () => go("Settings#language") },
    { id: "sources", label: "Sources & evidence", icon: "book", group: "Actions", run: () => go("Settings#sources") },
    ...(route.entry !== "landing" ? [{ id: "home", label: "ReadyCA home page", icon: "arrow", group: "Actions", run: () => navigate("/") } satisfies Command] : []),
    user.signedIn ? { id: "signout", label: "Sign out", icon: "close", group: "Actions", run: () => { void signOut(); } } : { id: "signin", label: "Sign in", icon: "users", group: "Actions", run: () => openAuth("signin") },
  ];
  const commandMenu = <CommandMenu open={commandOpen} setOpen={setCommandOpen} commands={commands}/>;

  const householdContext = { profile: household, update: updateHousehold, saveState, saveError, saveNow };
  const readinessContext = { readiness, score, setTaskDone, go, planTab, setPlanTab };
  const offlineContext = { readOnly: !!offlineCopy, savedAt: offlineCopy?.savedAt ?? null, blocked: () => setBlockedAt(Date.now()), leaveCopy: leaveOfflineCopy,
    saveCopyNow: () => { if (userId && !offlineRef.current && (saveState === "saved" || saveState === "idle")) keepOfflineCopy(userId, latestHousehold.current); } };
  const sharingContext = { viewing, shared: sharedList, open: openHousehold, refresh: () => setSharedTick((n) => n + 1) };
  const withContext = (content: ReactNode) => <SharingContext.Provider value={sharingContext}><OfflineContext.Provider value={offlineContext}><CurrentUserContext.Provider value={user}><HouseholdContext.Provider value={householdContext}><ReadinessContext.Provider value={readinessContext}>{content}</ReadinessContext.Provider></HouseholdContext.Provider></CurrentUserContext.Provider></OfflineContext.Provider></SharingContext.Provider>;

  if (resetting) return <ResetPassword email={user.email} onDone={() => { recovering.current = false; setResetting(false); navigate(userId ? (afterRecovery.current === "setup" ? "/setup" : "/dashboard") : "/", { replace: true }); }}/>;
  if (route.entry === "landing") return <><Landing signedIn={!!userId} onStart={() => userId ? navigate("/setup") : openAuth("signup")} onSignIn={() => userId ? navigate("/dashboard") : openAuth("signin")} onExplore={() => navigate("/dashboard")}/>{commandMenu}</>;
  if (route.entry === "auth") return <>{pendingInvite() && <p className="invite-note" role="status"><Icon name="users" size={16}/> {t("Sign in, or create an account, to open the household plan you were invited to.")}</p>}<Auth initialMode={route.authMode} onBack={() => navigate("/")} onGuest={() => navigate("/dashboard")}/></>;
  if (route.entry === "setup") return withContext(<HouseholdSetup onComplete={finishSetup}/>);

  return withContext(<div className="app">
    {!offlineCopy && !viewing && <AlertPointSync/>}
    <aside className={`sidebar ${menuOpen ? "open" : ""}`}>
      <button type="button" className="brand" onClick={() => go("Dashboard")} aria-label={t("ReadyCA dashboard")}><BrandMark/><span><b>ReadyCA</b><small>{t("WILDFIRE READINESS")}</small></span></button>
      <SidebarNav active={active} onGo={go}/>
      <div className="sidebar-tools">
        <LanguageSelect/>
        <ThemeToggle/>
        <button type="button" className="icon-button" aria-label={t("Help")} onClick={() => { setMenuOpen(false); setPanel("help"); }}><Icon name="help"/></button>
      </div>
      <div className="sidebar-foot"><Icon name="shield"/><div><b>{t("Emergency guidance")}</b><span>{t("Follow official local authority instructions. Call 911 for life-threatening emergencies.")}</span></div></div>
    </aside>

    <div className="page">
      <header>
        <button className="mobile-menu" onClick={() => setMenuOpen(!menuOpen)} aria-label={t(menuOpen ? "Close menu" : "Open menu")}><Icon name={menuOpen ? "close" : "menu"}/></button>
        <button className="location" onClick={() => go("Settings")} aria-label={t("Change preparedness location")}><Icon name="pin"/><div><small>{t("PREPAREDNESS LOCATION")}</small><b>{locationShort(household)}</b></div><Icon name="chevron" size={14}/></button>
        <div className="header-actions">
          <LocalStatusBadge onClick={() => go("Wildfire Risk")}/>
          <button type="button" className={`leave-button ${active === "Leave Now" ? "is-open" : ""}`} onClick={() => go("Leave Now")} aria-label={t("Leave now: evacuation checklist")}><Icon name="route" size={16}/><span>{t("Leave now")}</span></button>
          <button type="button" className="command-button" onClick={() => setCommandOpen(true)} aria-label={t("Search screens and actions")}><Icon name="search" size={16}/><span>{t("Search")}</span><kbd>{SHORTCUT}</kbd></button>
          <LanguageSelect/>
          <ThemeToggle/>
          <button className={`icon-button ${panel === "help" ? "is-open" : ""}`} aria-label={t("Help")} aria-expanded={panel === "help"} onClick={() => setPanel(panel === "help" ? null : "help")}><Icon name="help"/></button>
          <NotificationBell open={panel === "notifications"} onToggle={() => setPanel(panel === "notifications" ? null : "notifications")} userKey={userId ?? "guest"}/>
          {user.signedIn
            ? <><button className="avatar" title={`${user.name}${user.email ? ` · ${user.email}` : ""}`} aria-label={t("Account settings for {name}", { name: user.name })} onClick={() => go("Settings")}>{user.initials}</button><button className="text-button" onClick={signOut}>{t("Sign out")}</button></>
            : <button className="text-button" onClick={() => openAuth("signin")}>{t("Sign in")}</button>}
        </div>
        {panel === "notifications" && <NotificationPanel onClose={() => setPanel(null)} userKey={userId ?? "guest"}/>}
        {panel === "help" && <HelpPanel onClose={() => setPanel(null)}/>}
      </header>

      <OfflineBanner blockedAt={blockedAt} go={go}/>
      <SharedBanner blockedAt={blockedAt} notice={shareNotice} onDismiss={() => setShareNotice(null)}/>
      <main>{!ready ? <PageSkeleton/> : <>
        <ZoneBanner go={go}/>
        {active === "Dashboard" && <Dashboard openScore={() => setScoreOpen(true)} guide={!user.signedIn && saveState === "local" && <GuestGuide onGo={go} onSignUp={() => openAuth("signup")} onReset={showGuestHousehold}/>}/>}
        {active === "My Household" && <Household onSignIn={() => openAuth("signin")}/>}
        {active === "Wildfire Risk" && <RiskMap go={go}/>}
        {active === "Evacuation" && <Evacuation onSignIn={() => openAuth("signin")}/>}
        {active === "AI Readiness Advisor" && <Advisor score={score}/>}
        {active === "Emergency Decision Game" && <DecisionGame/>}
        {active === "Progress" && <Progress/>}
        {active === "Preparedness Plan" && <PreparednessPlan score={score}/>}
        {active === "Accessibility" && <Accessibility onSignIn={() => openAuth("signin")}/>}
        {active === "Leave Now" && <LeaveNow/>}
        {active === "Settings" && <Settings onSignIn={() => openAuth("signin")} onSignOut={signOut} userId={userId} onDeleteAccount={deleteAccount}/>}
      </>}</main>
    </div>
    {scoreOpen && <ScoreModal close={() => setScoreOpen(false)}/>}
    {ready && <SensoryAlertHost/>}
    {menuOpen && <div className="scrim mobile-only" onClick={() => setMenuOpen(false)}/>}
    <ScoreToast score={readiness.score} owner={ready ? userId ?? "guest" : null} lastTask={lastTask} onUndo={(id) => setTaskDone(id, false)}/>
    <BottomNav active={active} onGo={go} onMore={() => setMenuOpen(true)}/>
    {commandMenu}
  </div>);
}

/** The account shown with the device copy while offline: its name only, never a usable session. */
function offlineUser(name: string): CurrentUser {
  const shown = name.trim() || FALLBACK_NAME;
  return { signedIn: true, name: shown, firstName: shown.split(/\s+/)[0], initials: initialsFor(shown), email: null };
}

/** Signs out on this device even with no connection. supabase-js removes the stored session when
 *  the server can't be reached; if the call stalls, the stored session is removed directly. */
async function signOutOnDevice() {
  if (!supabase) return;
  try { await withTimeout(supabase.auth.signOut(), 6000, "Signing out"); } catch { /* offline or slow */ }
  if (authStorageKey) for (const key of [authStorageKey, `${authStorageKey}-user`, `${authStorageKey}-code-verifier`]) {
    try { localStorage.removeItem(key); } catch { /* storage blocked */ }
  }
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
  const listItem=(id:string,label:string,sub:ReactNode,key:"members"|"pets"|"vehicles"|"contacts")=><li key={id}><span className="hh-list-initials">{initials(label)}</span><div><b translate="no">{label}</b><small>{sub}</small></div><RemoveButton label={`Remove ${label}`} onClick={()=>removeFrom(key,id)}/></li>;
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
        {profile.members.length>0&&<ul className="hh-list">{profile.members.map(m=>listItem(m.id,m.name,<>{memberLabel(m)}{m.supportNeeds&&<span translate="no"> · {m.supportNeeds}</span>}</>,"members"))}</ul>}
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
        {profile.contacts.length>0&&<ul className="hh-list">{profile.contacts.map(c=>listItem(c.id,c.name,<>{c.kind}{c.detail&&<span translate="no"> · {c.detail}</span>}</>,"contacts"))}</ul>}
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


/** Shows its children only when online: map tiles and live layers can't load offline. */
function OnlineOnly({ what, children }: { what: string; children: ReactNode }) {
  const online = useOnline();
  const { t } = useI18n();
  if (online) return <>{children}</>;
  return <div className="map-offline"><Icon name="close" size={18}/><b>{t("{what} is unavailable offline.", { what: t(what) })}</b><span>{t("It loads again when you reconnect. Your saved routes and directions are on the Evacuation page.")}</span></div>;
}

function RiskMap({ go }: { go:(n:string)=>void }) {
  return <div><PageTitle kicker="LIVE SITUATIONAL AWARENESS" title="Wildfire Risk" copy="Monitor local incidents, evacuation zones, shelters, and road conditions."/>
    {/* Official incidents first: CAL FIRE confirms these; the satellite map below shows raw heat. */}
    <IncidentsCard/>
    <div className="map-layout"><section className="card map-panel"><OnlineOnly what="The live fire map"><FireMap/></OnlineOnly><div className="map-disclaimer"><Icon name="shield"/> Emergency information can change rapidly. Always follow official evacuation orders and instructions from local authorities.</div></section>
    <LiveFirePanel go={go}/></div>
    <div className="risk-extra"><FireWeatherCard/><EvacZoneCard go={go}/><AirQualityCard/><WindCard/></div>
    <FireHistoryPanel/>
  </div>;
}

// Wildfire Risk side panel. Everything in it comes from live NASA FIRMS satellite detections
// and the household's own home location and alert radius: it never names an incident, a
// containment figure, or a risk level that ReadyCA doesn't actually know.
const RADIUS_CHOICES = [15, 25, 50, 100];
const DISTANCE_BINS: [number, number, string][] = [[0, 15, "0–15"], [15, 50, "15–50"], [50, 100, "50–100"], [100, 200, "100–200"], [200, Infinity, "200+"]];
function LiveFirePanel({ go }: { go: (n: string) => void }) {
  const { update } = useHousehold();
  const s = useLocalFireStatus();
  const wind = useWindAtHome();
  const { zone } = useEvacZone();
  const { t, tn } = useI18n();
  const windFire = wind.state === "ok" ? wind.headline : null;
  const setRadius = (miles: number) => update((p) => ({ ...p, preferences: { ...p.preferences, fireRadiusMiles: miles } }));
  const ranked = "ranked" in s && s.ranked ? s.ranked : [];
  const at = "at" in s ? s.at : null;
  const head = s.state === "near" ? { tone: "orange", title: t("Fire detected {miles} mi {dir} of home", { miles: Math.round(s.nearest!.miles), dir: t(s.direction) }) }
    : s.state === "watch" ? { tone: "orange", title: tn(s.nearby!, "{n} fire detection within {radius} mi", "{n} fire detections within {radius} mi", { radius: s.radius }) }
    : s.state === "clear" ? { tone: "green", title: t("No fire detections within {radius} mi", { radius: s.radius }) }
    : s.state === "error" ? { tone: "gray", title: t(s.offline ? "Live fire detections: unavailable offline" : "Live fire data is unavailable right now") }
    : s.state === "no-location" ? { tone: "gray", title: t("Set your location to see fires near you") }
    : { tone: "gray", title: t("Checking live fire detections…") };
  const bars: Bar[] = DISTANCE_BINS.map(([lo, hi, label]) => {
    const n = ranked.filter((r) => r.miles >= lo && r.miles < hi).length;
    return { label, value: n, muted: lo >= s.radius, tooltip: tn(n, "{n} detection {range} mi from home", "{n} detections {range} mi from home", { range: label }) };
  });
  return <aside className="card risk-side live-fire">
    <span className="kicker">{t("NEAR YOUR HOME")}</span>
    <Badge tone={head.tone === "gray" ? "blue" : head.tone as "green" | "orange"}>{t(s.state === "error" && s.offline ? "Unavailable offline" : "Live · NASA satellites, last 24 hours")}</Badge>
    <h3 className={`live-fire-head ${head.tone}`}>{head.title}</h3>
    {windFire && (s.state === "near" || s.state === "watch") && <p className="live-note wind-line"><Icon name="wind" size={14}/> <span>{windHeadline(windFire, t)}. {t(WIND_CAUTION)}</span></p>}
    {s.state === "no-location" && <Button variant="secondary" icon="pin" onClick={() => go("Settings")}>{t("Set your location")}</Button>}
    {(s.state === "near" || s.state === "watch" || s.state === "clear") && <>
      <div className="radius-pick"><span id="radius-label">{t("Alert radius")}</span>
        <div className="segmented small" role="radiogroup" aria-labelledby="radius-label">{RADIUS_CHOICES.map((r) => <button key={r} type="button" role="radio" aria-checked={s.radius === r} className={s.radius === r ? "active" : ""} onClick={() => setRadius(r)}>{r} mi</button>)}</div>
        <small>{t("Also used for your fire notifications.")}</small></div>
      <BarChart title={t("Detections by distance from home")} caption={tn(ranked.length, "{n} detection in California · miles from home", "{n} detections in California · miles from home")} bars={bars} labelHeading={t("Miles from home")} unit={t("Detections")}/>
      {ranked.length > 0 && at && <div className="nearest-fires"><b>{t("Nearest detections")}</b><ol>{ranked.slice(0, 5).map((r) => <li key={r.f.id}>
        <span className={`nf-dist ${r.miles <= s.radius ? "in" : ""}`}>{Math.round(r.miles)} mi</span>
        <div><b>{t(directionTo(at, [r.f.latitude, r.f.longitude]))}{r.f.nearest ? t(" near {place}", { place: r.f.nearest.name }) : ""}</b>
          <small>{r.f.acquiredAt ? t("Seen {when}", { when: timeAgo(r.f.acquiredAt, t) }) : t("Time not reported")}{r.f.confidence != null ? ` · ${t("{n}% confidence", { n: r.f.confidence })}` : r.f.confidenceLevel ? ` · ${t(`${r.f.confidenceLevel[0].toUpperCase()}${r.f.confidenceLevel.slice(1)} confidence`)}` : ""}</small></div>
      </li>)}</ol></div>}
      {"approximate" in s && s.approximate && <p className="live-note"><Icon name="pin" size={14}/> {t("Distances are from the center of your city.")} <button type="button" className="text-button" onClick={() => go("Evacuation")}>{t("Pin your exact home")}</button></p>}
      {"retrievedAt" in s && s.retrievedAt && <p className="live-note"><Icon name="clock" size={14}/> {t("Updated {when}", { when: timeAgo(s.retrievedAt, t) })}</p>}
    </>}
    <hr/>
    <p className="live-note">{t("Satellites detect heat, not official incidents. For evacuation orders and containment, check official sources:")}</p>
    <div className="live-links">
      <a href={zoneUrl(zone?.id ?? null)} target="_blank" rel="noreferrer">{zone ? t("Live status for your zone, {zone}", { zone: zoneCode(zone.id) }) : t("Evacuation orders & zones")} <Icon name="arrow" size={14}/></a>
      <a href="https://www.fire.ca.gov/incidents" target="_blank" rel="noreferrer">{t("CAL FIRE active incidents")} <Icon name="arrow" size={14}/></a>
    </div>
    <Button onClick={() => go("Evacuation")}>{t("Plan evacuation route")} <Icon name="arrow"/></Button>
  </aside>;
}

// ---- check-ins ------------------------------------------------------------------

// Who a check-in reaches, as the server works it out: every caregiver with an email, then every
// contact whose detail is an email address. Shown so people know before they tap.
function checkinRecipients(profile: HouseholdProfile): { name: string; role: string }[] {
  const seen = new Set<string>();
  const out: { name: string; role: string }[] = [];
  const add = (email: string, name: string, role: string) => { const key = email.trim().toLowerCase(); if (!isEmail(email.trim()) || seen.has(key)) return; seen.add(key); out.push({ name: name.trim() || email.trim(), role }); };
  for (const id of [OWNER_ID, ...profile.members.map((m) => m.id)]) { const c = personAccess(profile.access, id).caregiver; add(c.email, c.name, "caregiver"); }
  for (const c of profile.contacts) add(c.detail, c.name, c.kind.toLowerCase());
  return out.slice(0, 8);
}

const CHECKIN_CHOICES: [CheckinStatus, IconName, string][] = [["leaving", "route", "We're leaving now"], ["safe", "check", "We're safe"], ["arrived", "home", "We've arrived"]];

// CHANGE 39: One-tap check-ins during an evacuation. A second tap confirms, so a stray touch
// doesn't email everyone.
function CheckInCard({ onSignIn }: { onSignIn: () => void }) {
  const user = useCurrentUser();
  const { profile, saveNow } = useHousehold();
  const { go } = useReadiness();
  const online = useOnline();
  const { readOnly } = useOffline();
  const { viewing, open } = useSharing();
  const [confirm, setConfirm] = useState<CheckinStatus | null>(null);
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  const [result, setResult] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const people = checkinRecipients(profile);
  const send = async (status: CheckinStatus) => {
    if (busy.current) return;
    busy.current = true; setSending(true); setResult(null);
    try {
      const saveError = await saveNow();
      if (saveError) throw new Error(`Your latest changes couldn't be saved, so nothing was sent. ${saveError}`);
      const r = await sendCheckin(status);
      setResult({ tone: "ok", text: r.message });
    } catch (e) {
      setResult({ tone: "error", text: e instanceof Error ? e.message : "The check-in couldn't be sent. Please call or text instead." });
    } finally { busy.current = false; setSending(false); setConfirm(null); }
  };
  const label = (s: CheckinStatus) => CHECKIN_CHOICES.find((c) => c[0] === s)![2];
  return <section className="card checkin-card no-print">
    <div className="card-heading"><div><span className="kicker">CHECK IN</span><h3>Let your people know you're OK</h3>
      <p>{people.length ? `One tap emails ${people.length === 1 ? "1 person" : `${people.length} people`}: ${people.map((p) => `${p.name} (${p.role})`).join(", ")}.` : "Emails go to your caregivers and to contacts with an email address."}</p></div></div>
    {viewing ? <div className="settings-inline"><div><b>Check-ins go out from your own household</b><small>They email the people in your household, not {viewing.ownerName}'s. Call or text them, or switch back to send one.</small></div><Button variant="secondary" onClick={() => open(null)}>My household</Button></div>
      : !online || readOnly ? <div className="settings-inline"><div><b>Check-ins need an internet connection</b><small>Call or text your people instead. You can send a check-in once you reconnect.</small></div></div>
      : !user.signedIn ? <div className="settings-inline"><div><b>Sign in to send check-ins</b><small>Check-ins go to the people in your saved household.</small></div><Button variant="secondary" onClick={onSignIn}>Sign in</Button></div>
      : !people.length ? <div className="settings-inline"><div><b>No one to email yet</b><small>Add a caregiver's email, or a contact with an email address.</small></div><div className="checkin-setup"><Button variant="secondary" onClick={() => go("Accessibility")}>Add a caregiver</Button><Button variant="ghost" onClick={() => go("My Household")}>Add a contact</Button></div></div>
      : confirm ? <div className="checkin-confirm" role="group" aria-label="Confirm check-in"><b>Send “{label(confirm)}” to {people.length === 1 ? "1 person" : `${people.length} people`}?</b>
        <div><Button icon="check" disabled={sending} onClick={() => send(confirm)}>{sending ? "Sending…" : "Send"}</Button><Button variant="ghost" disabled={sending} onClick={() => setConfirm(null)}>Cancel</Button></div></div>
      : <div className="checkin-choices">{CHECKIN_CHOICES.map(([status, icon, text]) => <button type="button" key={status} className={`checkin-choice ${status}`} onClick={() => { setResult(null); setConfirm(status); }}><Icon name={icon}/><span>{text}</span></button>)}</div>}
    <div role="status" aria-live="polite">{result && <p className={`settings-note ${result.tone === "error" ? "error" : ""}`}><Icon name={result.tone === "error" ? "close" : "check"} size={14}/> {result.text}</p>}</div>
    <p className="live-note">ReadyCA check-ins are not emergency alerts. Call 911 in an emergency.</p>
  </section>;
}

// ---- Leave now: one ordered checklist for when it's time to evacuate ----
// Built from the household's own data (people, pets, medications, equipment, where supplies are)
// so it works offline from the device copy too. Ticks are kept on this device for 12 hours, so a
// reload or a dropped connection mid-evacuation doesn't lose them. Home-protection steps follow
// CAL FIRE's "Ready, Set, Go!" guidance.
type LeaveTime = 5 | 15 | 30;
/** English with {placeholders}. `vars` are what the household entered (names, medications, places):
 *  shown as written, never translated. */
type LeaveText = { text: string; vars?: Record<string, string> };
type LeaveStep = LeaveText & { id: string; group: "people" | "grab" | "more" | "home"; detail?: LeaveText[]; min: LeaveTime };
const LEAVE_KEY = deviceKey("leaveNow");
const LEAVE_GROUPS: [LeaveStep["group"], string][] = [["people", "Everyone out"], ["grab", "Grab these"], ["more", "If you have a few more minutes"], ["home", "Protect your home, only if there's time"]];
const HOME_STEPS = [
  "Close all windows and doors, but leave them unlocked.",
  "Shut off gas at the meter and turn off pilot lights.",
  "Turn off air conditioning and fans so they don't pull in smoke and embers.",
  "Move furniture that can burn away from windows and doors, to the middle of rooms.",
  "Take down curtains and shades that can burn; close metal shutters.",
  "Bring patio furniture, doormats, and trash cans inside.",
  "Connect garden hoses to outside faucets. Don't leave sprinklers or water running.",
  "Leave lights on so firefighters can see your house in the smoke.",
  "Unplug the automatic garage door opener so the door can be opened by hand.",
];

function readLeave(): { time: LeaveTime | null; done: string[] } {
  try {
    const v = JSON.parse(localStorage.getItem(LEAVE_KEY) ?? "null");
    if (v && Date.now() - v.at < 12 * 3_600_000 && Array.isArray(v.done)) return { time: [5, 15, 30].includes(v.time) ? v.time : null, done: v.done.filter((x: unknown) => typeof x === "string") };
  } catch { /* unreadable: start fresh */ }
  return { time: null, done: [] };
}

function leaveSteps(p: HouseholdProfile, ownerName: string): LeaveStep[] {
  const out: LeaveStep[] = [];
  const res = (name: string) => p.resources[name];
  const kept = (place: string): LeaveText[] => (place.trim() ? [{ text: "Kept: {place}", vars: { place: place.trim() } }] : []);
  const where = (name: string) => { const r = res(name); return r && r.status !== "missing" ? kept(r.location) : []; };
  const people = [{ id: OWNER_ID, name: ownerName, type: p.owner.type, supportNeeds: p.owner.supportNeeds }, ...p.members];
  for (const m of people) {
    const a = personAccess(p.access, m.id);
    const helperPerson = people.find((x) => x.id === a.helper);
    const helper = helperPerson ? helperPerson.name : a.helper;
    const detail: LeaveText[] = [];
    if (m.supportNeeds.trim()) detail.push({ text: "{needs}", vars: { needs: m.supportNeeds.trim() } });
    if (a.helper) detail.push(helper ? { text: "{name} helps", vars: { name: helper } } : { text: "You help" });
    out.push({ id: `person-${m.id}`, group: "people", min: 5, detail,
      ...(m.id !== OWNER_ID ? { text: "{name}: ready to go", vars: { name: m.name } } : ownerName ? { text: "{name}: shoes on, ready to go", vars: { name: ownerName } } : { text: "You: shoes on, ready to go" }) });
  }
  for (const pet of p.pets) out.push({ id: `pet-${pet.id}`, group: "people", min: 5, text: `{name} (${pet.species.toLowerCase()})${pet.checks.carrier ? ", in the carrier" : ", on a leash or in a carrier"}`, vars: { name: pet.name } });
  const meds = [...p.access.medications].sort((a, b) => Number(b.critical) - Number(a.critical));
  if (meds.length) {
    out.push({ id: "meds", group: "grab", min: 5, text: "Medications: {names}", vars: { names: meds.map((m) => m.name || "unnamed").join(", ") }, detail: [...(meds.some((m) => m.refrigerate) ? [{ text: "Some need a cooler" }] : []), ...(meds.some((m) => m.critical) ? [{ text: "Critical ones first" }] : [])] });
  }
  out.push({ id: "basics", group: "grab", min: 5, text: "Phone, charger, keys, wallet, and glasses" });
  if (res("N95 masks")?.status !== "missing") out.push({ id: "n95", group: "grab", min: 5, text: "N95 masks for everyone", detail: where("N95 masks") });
  out.push({ id: "kit", group: "grab", min: 15, text: "Go-bag (72-hour emergency kit)", detail: where("72-hour emergency kit") });
  for (const d of p.access.devices) out.push({ id: `device-${d.id}`, group: "grab", min: 15, ...(d.name ? { text: d.portable ? "{device}" : "{device} (if it can come)", vars: { device: d.name } } : { text: d.portable ? d.kind : `${d.kind} (if it can come)` }), detail: [...kept(d.location), ...(d.powered ? [{ text: "Bring its charger or batteries" }] : [])] });
  out.push({ id: "water", group: "more", min: 15, text: "Water and snacks", detail: where("Water storage") });
  out.push({ id: "docs", group: "more", min: 15, text: "ID, insurance, and medical papers", detail: ["Identification copies", "Insurance documents", "Medical information"].map(where).find((d) => d.length) });
  out.push({ id: "power", group: "more", min: 15, text: "Power banks and car charger", detail: where("Power banks") });
  out.push({ id: "photos", group: "more", min: 30, text: "Irreplaceable photos, keepsakes, and a change of clothes" });
  HOME_STEPS.forEach((text, i) => out.push({ id: `home-${i}`, group: "home", min: 30, text }));
  return out;
}

/** Translates a step, leaving what the household entered as written. */
function LeavePhrase({ text, vars }: LeaveText) {
  const { t, rich } = useI18n();
  if (!vars) return <>{t(text)}</>;
  return <>{rich(text, Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, <span translate="no">{v}</span>])))}</>;
}

function LeaveNow() {
  const user = useCurrentUser();
  const { profile } = useHousehold();
  const { go } = useReadiness();
  const online = useOnline();
  const { t, tn } = useI18n();
  const [state, setState] = useState(readLeave);
  const save = (next: { time: LeaveTime | null; done: string[] }) => { setState(next); try { localStorage.setItem(LEAVE_KEY, JSON.stringify({ ...next, at: Date.now() })); } catch { /* storage unavailable: ticks last for this visit */ } };
  const { viewing } = useSharing();
  const all = useMemo(() => leaveSteps(profile, viewing ? viewing.ownerName : user.signedIn ? user.firstName : ""), [profile, user, viewing]);
  const steps = state.time ? all.filter((s) => s.min <= state.time!) : [];
  const done = steps.filter((s) => state.done.includes(s.id)).length;
  const toggle = (id: string) => save({ ...state, done: state.done.includes(id) ? state.done.filter((x) => x !== id) : [...state.done, id] });
  const plan = savedEvacPlans(profile.evacuation)[0] ?? null;
  const home = profile.evacuation.home;
  const contacts = profile.contacts.filter((c) => c.detail.trim());
  const phone = (s: string) => { const d = s.replace(/[^\d+]/g, ""); return d.replace(/\D/g, "").length >= 7 ? d : null; };

  return <div className="leave-page">
    <section className="leave-hero">
      <span className="kicker">{t("LEAVE NOW")}</span>
      <h1>{t("Time to go")}</h1>
      <p><b>{t("If you're told to evacuate, leave right away. Don't wait to finish this list.")}</b> {t("Call 911 if you're in danger.")}</p>
      <div className="leave-time" role="radiogroup" aria-label={t("How much time do you have?")}>
        <span>{t("How much time do you have?")}</span>
        {([5, 15, 30] as LeaveTime[]).map((m) => <button type="button" key={m} role="radio" aria-checked={state.time === m} className={state.time === m ? "active" : ""} onClick={() => save({ ...state, time: m })}>
          <b>{m === 30 ? t("30+ min") : t("{n} min", { n: m })}</b><small>{t(m === 5 ? "Go now" : m === 15 ? "Grab the essentials" : "Prepare the house too")}</small>
        </button>)}
      </div>
    </section>

    <div className="leave-grid">
      <section className="card leave-list" aria-labelledby="leave-list-title">
        <div className="card-heading"><div><h2 id="leave-list-title">{t("Your checklist")}</h2>{state.time && <p>{t("{done} of {total} done", { done, total: steps.length })}</p>}</div>
          {state.done.length > 0 && <button type="button" className="text-button" onClick={() => save({ time: state.time, done: [] })}>{t("Start over")}</button>}</div>
        {state.time && <div className="progress leave-progress" aria-hidden="true"><i style={{ width: `${steps.length ? (done / steps.length) * 100 : 0}%` }}/></div>}
        {!state.time ? <p className="leave-pick"><Icon name="clock" size={16}/> {t("Choose how much time you have. The list shows only what fits.")}</p>
          : LEAVE_GROUPS.map(([g, title]) => {
            const items = steps.filter((s) => s.group === g);
            if (!items.length) return null;
            return <fieldset key={g} className="leave-group"><legend>{t(title)}</legend>
              {items.map((s) => <label key={s.id} className={`leave-step ${state.done.includes(s.id) ? "done" : ""}`}>
                <input type="checkbox" checked={state.done.includes(s.id)} onChange={() => toggle(s.id)}/>
                <span className="leave-box" aria-hidden="true"><Icon name="check" size={14}/></span>
                <span><b><LeavePhrase text={s.text} vars={s.vars}/></b>{!!s.detail?.length && <small>{s.detail.map((d, i) => <Fragment key={i}>{i > 0 && " · "}<LeavePhrase {...d}/></Fragment>)}</small>}</span>
              </label>)}
            </fieldset>;
          })}
        {state.time && done === steps.length && steps.length > 0 && <p className="leave-ready" role="status"><Icon name="check" size={16}/> {t("Everything's done. Leave now and tell your people.")}</p>}
      </section>

      <aside className="leave-side">
        <section className="card leave-where">
          <h2>{t("Where you're going")}</h2>
          {plan?.destination ? <>
            <p className="leave-dest"><Icon name="pin" size={16}/><span><b translate="no">{plan.destination.label.split(",")[0]}</b>{plan.primary && <small>{t("{miles} mi", { miles: plan.primary.miles })}{plan.primary.roads.length ? ` · ${t("via {roads}", { roads: plan.primary.roads.slice(0, 3).join(", ") })}` : ""}</small>}</span></p>
            <div className="leave-buttons">
              <Button icon="route" variant="secondary" onClick={() => go("Evacuation")}>{t("Routes and directions")}</Button>
              {online && home && <a className="btn btn-ghost" href={directionsUrl(home, plan.destination, plan.primary?.via ?? null)} target="_blank" rel="noreferrer">{t("Open in Google Maps")} ↗</a>}
            </div>
          </> : <p className="live-note">{t("No destination saved yet.")} <button type="button" className="link-button" onClick={() => go("Evacuation")}>{t("Plan your route")}</button></p>}
          <p className="leave-meet"><Icon name="users" size={16}/><span><small>{t("Meeting point if you get separated")}</small><b>{profile.meetingPoint.trim() ? <span translate="no">{profile.meetingPoint.trim()}</span> : t("Not set yet")}</b></span></p>
        </section>
        <CheckInCard onSignIn={() => navigate("/signin")}/>
        {contacts.length > 0 && <section className="card leave-contacts"><h2>{t("Call your contacts")}</h2>
          <ul>{contacts.map((c) => { const tel = phone(c.detail); return <li key={c.id}><span><b translate="no">{c.name}</b><small>{t(c.kind)}</small></span>{tel ? <a className="btn btn-secondary" translate="no" href={`tel:${tel}`}><Icon name="phone" size={15}/> {c.detail}</a> : <span className="leave-detail" translate="no">{c.detail}</span>}</li>; })}</ul>
        </section>}
        <p className="leave-911"><a href="tel:911" className="btn btn-danger"><Icon name="phone" size={16}/> {t("Call 911")}</a> {t("Check official orders at protect.genasys.com.")}</p>
      </aside>
    </div>
  </div>;
}

// ---- evacuation planning -------------------------------------------------------

/** "24 min" or "1 hr 5 min". */
function formatDuration(seconds: number) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} hr${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
}

/** "just now", "12 min ago", "3 hrs ago". */
function timeAgo(iso: string, t: (text: string, vars?: Record<string, string | number>) => string = (text, vars) => text.replace("{n}", String(vars?.n ?? ""))) {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return t("just now");
  if (minutes < 60) return t("{n} min ago", { n: minutes });
  const hours = Math.floor(minutes / 60);
  return t(hours === 1 ? "{n} hr ago" : "{n} hrs ago", { n: hours });
}

/** "Oct 24, 3:05 PM". */
const formatSavedAt = (iso: string) => new Date(iso).toLocaleString(activeLocale, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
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
  const online = useOnline();
  useEffect(() => {
    if (exact || !query || !online) return;
    const controller = new AbortController();
    searchPlaces(query, controller.signal).then((results) => setFound({ query, place: results[0] ?? null }), () => { if (!controller.signal.aborted) setFound({ query, place: null }); });
    return () => controller.abort();
  }, [exact, query, online]);
  if (exact) return { place: exact, approximate: false, loading: false };
  if (!query) return { place: null, approximate: false, loading: false };
  if (!online && found?.query !== query) return { place: null, approximate: true, loading: false };
  const current = found?.query === query ? found : null;
  return { place: current?.place ?? null, approximate: true, loading: !current };
}

// CAL FIRE's named incidents, shared by the Wildfire Risk page and notifications.
function useIncidents() {
  // Tries whenever the browser has a connection, even if another request just failed; only the
  // wording of a failure depends on whether the app thinks it's offline.
  const appOnline = useOnline();
  const online = useBrowserOnline();
  const [state, setState] = useState<{ incidents: Incident[]; retrievedAt: string | null; error: string | null; loading: boolean }>({ incidents: [], retrievedAt: null, error: null, loading: true });
  useEffect(() => {
    if (!online) { setState({ incidents: [], retrievedAt: null, error: OFFLINE, loading: false }); return; }
    setState((s) => (s.error === OFFLINE ? { ...s, error: null, loading: true } : s));
    let cancelled = false;
    getIncidents().then(
      (r) => { if (!cancelled) setState({ incidents: r.incidents, retrievedAt: r.retrievedAt, error: null, loading: false }); },
      (e: unknown) => { if (!cancelled) setState({ incidents: [], retrievedAt: null, error: !isOnline() ? OFFLINE : e instanceof Error ? e.message : "CAL FIRE incidents are unavailable.", loading: false }); },
    );
    return () => { cancelled = true; };
  }, [online, appOnline]);
  return state;
}

// Air quality at home (city center when no exact pin), for the dashboard and Wildfire Risk page.
type AirAtHome = { state: "loading" | "no-location" } | { state: "error"; offline?: boolean } | { state: "ok"; data: AirQuality; aqi: number; level: ReturnType<typeof aqiLevel>; approximate: boolean };
function useAirQualityAtHome(): AirAtHome {
  const { profile } = useHousehold();
  const home = useHomePlace(profile);
  const lat = home.place?.lat, lng = home.place?.lng;
  const [state, setState] = useState<{ key: string; data: AirQuality | null; error: string | null } | null>(null);
  const online = useOnline();
  const key = lat != null && lng != null ? `${lat},${lng}` : "";
  useEffect(() => {
    if (lat == null || lng == null || !online) return;
    let cancelled = false;
    getAirQuality(lat, lng).then((data) => { if (!cancelled) setState({ key, data, error: null }); }, (e: unknown) => { if (!cancelled) setState({ key, data: null, error: e instanceof Error ? e.message : "Air quality is unavailable." }); });
    return () => { cancelled = true; };
  }, [key, online]);
  if (!online) return { state: "error", offline: true }; // never an earlier reading shown as current
  if (!home.place) return { state: home.loading ? "loading" : "no-location" };
  const current = state?.key === key ? state : null;
  if (!current) return { state: "loading" };
  if (current.error || !current.data || current.data.aqi == null) return { state: "error" };
  return { state: "ok", data: current.data, aqi: current.data.aqi, level: aqiLevel(current.data.aqi), approximate: home.approximate };
}

/** Who in the household is more sensitive to smoke, for the air quality advice. */
function smokeSensitive(profile: HouseholdProfile): string[] {
  const all = [profile.owner, ...profile.members];
  const out: string[] = [];
  if (all.some((m) => m.type === "Older adult")) out.push("older adults");
  if (all.some((m) => m.type === "Child")) out.push("children");
  if (Object.values(profile.access.people).some((p) => p?.needs?.includes("oxygen"))) out.push("someone who uses oxygen");
  return out;
}

const INCIDENTS_PAGE = "https://www.fire.ca.gov/incidents";
const acresFmt = new Intl.NumberFormat("en-US");

// CAL FIRE's named fires, nearest first, with acres and containment.
function IncidentsCard() {
  const { profile } = useHousehold();
  const home = useHomePlace(profile);
  const { incidents, retrievedAt, error, loading } = useIncidents();
  const { t, tn } = useI18n();
  const [all, setAll] = useState(false);
  const radius = profile.preferences.fireRadiusMiles;
  const at: [number, number] | null = home.place ? [home.place.lat, home.place.lng] : null;
  const list = incidents.map((i) => ({ i, miles: at ? milesBetween(at, [i.lat, i.lng]) : null }))
    .sort((a, b) => (a.miles ?? 0) - (b.miles ?? 0) || Date.parse(b.i.updated ?? "") - Date.parse(a.i.updated ?? ""));
  const inside = list.filter((x) => x.miles != null && x.miles <= radius).length;
  const shown = all ? list : list.slice(0, 5);
  return <section className="card incidents-card">
    <div className="card-heading"><div><span className="kicker">{t("CAL FIRE INCIDENTS")}</span><h2>{t("Named fires in California")}</h2></div>{retrievedAt && <span className="updated">{t("Updated {when}", { when: timeAgo(retrievedAt, t) })}</span>}</div>
    {loading ? <p className="live-note"><Icon name="clock" size={14}/> {t("Loading CAL FIRE incidents…")}</p>
      : error === OFFLINE ? <p className="live-note offline-note"><Icon name="close" size={14}/> <span><b>{t("Unavailable offline.")}</b> {t("CAL FIRE incidents load when you reconnect.")}</span></p>
      : error ? <p className="live-note"><Icon name="close" size={14}/> {t("CAL FIRE's incident list couldn't be loaded.")} <a href={INCIDENTS_PAGE} target="_blank" rel="noreferrer">{t("Open it on fire.ca.gov")}</a></p>
      : !list.length ? <p className="incidents-empty"><Icon name="check" size={16}/> <span><b>{t("No active CAL FIRE incidents right now.")}</b> {t("Smaller fires may still appear as satellite detections on the map.")}</span></p>
      : <>
        <p className="incidents-summary">{tn(list.length, "{n} active incident", "{n} active incidents")}{at ? ` · ${tn(inside, "{n} within {radius} mi of home", "{n} within {radius} mi of home", { radius })}` : ""}</p>
        <ul className="incident-list">{shown.map(({ i, miles }) => <li key={i.id} className={miles != null && miles <= radius ? "in" : ""}>
          <div className="incident-main">
            <a href={i.url} target="_blank" rel="noreferrer"><b>{i.name}</b><Icon name="external" size={13}/></a>
            <small>{[i.county && t("{county} County", { county: i.county }), i.location].filter(Boolean).join(" · ")}</small>
            {i.updated && <small>{t("Updated {when}", { when: timeAgo(i.updated, t) })}</small>}
          </div>
          <div className="incident-stats">
            <span>{i.acres != null ? t("{n} acres", { n: acresFmt.format(i.acres) }) : t("Acres not reported")}</span>
            {i.contained != null
              ? <span className="contain"><span className="contain-bar" aria-hidden="true"><i style={{ width: `${i.contained}%` }}/></span>{t("{n}% contained", { n: i.contained })}</span>
              : <span className="contain">{t("Containment not reported")}</span>}
          </div>
          {miles != null && at && <span className={`nf-dist ${miles <= radius ? "in" : ""}`}>{Math.round(miles)} mi {t(directionTo(at, [i.lat, i.lng]))}</span>}
        </li>)}</ul>
        {list.length > 5 && <button type="button" className="text-button" onClick={() => setAll(!all)} aria-expanded={all}>{all ? t("Show fewer") : t("Show all {n}", { n: list.length })}</button>}
      </>}
    <p className="live-note">{t("Source: CAL FIRE, which lists fires it and partner agencies are responding to.")} <a href={INCIDENTS_PAGE} target="_blank" rel="noreferrer">fire.ca.gov/incidents</a></p>
  </section>;
}

/** "Now", "3 PM", … for a local "2026-12-24T15:00" timestamp. */
const hourLabel = (time: string, first: boolean) => { if (first) return "Now"; const h = Number(time.slice(11, 13)); return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`; };

// Air quality near home, with a 24-hour outlook in 3-hour blocks.
function AirQualityCard() {
  const { profile } = useHousehold();
  const { go } = useReadiness();
  const aq = useAirQualityAtHome();
  const { t } = useI18n();
  const sensitive = smokeSensitive(profile);
  let body: ReactNode;
  if (aq.state !== "ok") body = aq.state === "no-location" ? <><p className="live-note">{t("Set your location to see air quality near home.")}</p><Button variant="secondary" icon="pin" onClick={() => go("Settings")}>{t("Set your location")}</Button></>
    : aq.state === "loading" ? <p className="live-note"><Icon name="clock" size={14}/> {t("Loading air quality…")}</p>
    : aq.state === "error" && aq.offline ? <p className="live-note offline-note"><Icon name="close" size={14}/> <span><b>{t("Unavailable offline.")}</b> {t("Air quality loads when you reconnect.")}</span></p>
    : <p className="live-note"><Icon name="close" size={14}/> {t("Air quality couldn't be loaded.")} <a href="https://fire.airnow.gov/" target="_blank" rel="noreferrer">{t("Check AirNow")}</a></p>;
  else {
    const blocks: Bar[] = [];
    for (let i = 0; i < aq.data.hourly.length; i += 3) {
      const slice = aq.data.hourly.slice(i, i + 3).filter((h) => h.aqi != null);
      if (!slice.length) continue;
      const peak = Math.max(...slice.map((h) => h.aqi!));
      const label = t(hourLabel(aq.data.hourly[i].time, i === 0));
      blocks.push({ label, value: peak, tooltip: t("{when}: AQI up to {n} ({level})", { when: label, n: peak, level: t(aqiLevel(peak).label) }) });
    }
    const worst = blocks.reduce((m, b) => Math.max(m, b.value), 0);
    body = <>
      <div className="aqi-now">
        <span className="aqi-swatch" style={{ background: aq.level.color }} aria-hidden="true"/>
        <div><b className="aqi-value">{aq.aqi}</b><span className="aqi-unit">{t("US AQI")}</span></div>
        <div><b>{t(aq.level.label)}</b><small>{aq.data.pm25 != null ? t("Fine particles (PM2.5): {n} µg/m³", { n: aq.data.pm25 }) : ""}</small></div>
      </div>
      <p className="aqi-advice">{t(aq.level.advice)}</p>
      {sensitive.length > 0 && aq.aqi > 50 && <p className="aqi-sensitive"><Icon name="access" size={15}/> <span>{t("Your household includes {who}, who are more sensitive to smoke.", { who: sensitive.map((s) => t(s)).join(", ") })} {t(aq.level.sensitiveAdvice)}</span></p>}
      {blocks.length > 1 && <BarChart title={t("Next 24 hours")} caption={t("Highest AQI in each 3-hour block · worst {n} ({level})", { n: worst, level: t(aqiLevel(worst).label) })} bars={blocks} labelHeading={t("Starting")} unit={t("US AQI")}/>}
    </>;
  }
  return <section className="card aqi-card">
    <div className="card-heading"><div><span className="kicker">{t("AIR QUALITY")}</span><h2>{t("Smoke and air near home")}</h2></div>{aq.state === "ok" && <span className="updated">{t("Updated {when}", { when: timeAgo(aq.data.retrievedAt, t) })}</span>}</div>
    {body}
    <p className="live-note">{t("Modeled estimate for your area (Copernicus CAMS, via Open-Meteo), not a monitor reading.")} <a href="https://fire.airnow.gov/" target="_blank" rel="noreferrer">{t("AirNow Fire and Smoke Map")}</a></p>
  </section>;
}

// ---- wind -------------------------------------------------------------------------

const WIND_CAUTION = "Wind can shift quickly, and embers can travel a mile or more. Follow official evacuation orders.";
type Translate = (text: string, vars?: Record<string, string | number>) => string;
type WindFire = FireGroup & { effect: WindEffect; wind: WindReading };
type WindAtHome = { state: "loading" | "no-location" | "error" }
  | { state: "ok"; home: WindReading; fires: WindFire[]; headline: WindFire | null; firesKnown: boolean; radius: number; approximate: boolean; retrievedAt: string };

// Wind at home and at the nearest fires inside the alert radius, in one shared request.
function useWindAtHome(): WindAtHome {
  const { profile } = useHousehold();
  const home = useHomePlace(profile);
  const fire = useLocalFireStatus();
  const [result, setResult] = useState<{ key: string; data: WindResult | null } | null>(null);
  const at: [number, number] | null = home.place ? [home.place.lat, home.place.lng] : null;
  const groups = at && "ranked" in fire && fire.ranked ? groupFires(at, fire.ranked.map((r) => ({ point: [r.f.latitude, r.f.longitude], miles: r.miles })), fire.radius) : [];
  // Wait for the fire check, so home and fires go in the same request.
  const points = at && fire.state !== "loading" ? [at, ...groups.map((g) => g.point)] : [];
  const key = points.join(";");
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    getWind(points).then((data) => { if (!cancelled) setResult({ key, data }); }, () => { if (!cancelled) setResult({ key, data: null }); });
    return () => { cancelled = true; };
  }, [key]);
  if (!home.place) return { state: home.loading ? "loading" : "no-location" };
  const current = key && result?.key === key ? result : null;
  if (!current) return { state: "loading" };
  if (!current.data) return { state: "error" };
  const [atHome, ...atFires] = current.data.readings;
  const fires = groups.map((g, i): WindFire => ({ ...g, wind: atFires[i], effect: windEffect({ fireBearing: g.bearing, miles: g.miles, approximate: home.approximate, speed: atFires[i].speed, from: atFires[i].from }) }));
  return { state: "ok", home: atHome, fires, headline: headlineFire(fires), firesKnown: fire.state !== "error", radius: fire.radius, approximate: home.approximate, retrievedAt: current.data.retrievedAt };
}

const WIND_HEADLINES: Record<WindEffect, string> = {
  toward: "Wind is blowing from a fire {miles} mi {dir} toward your home",
  across: "Wind at a fire {miles} mi {dir} is blowing across the direction of your home",
  away: "Wind at a fire {miles} mi {dir} is blowing away from your home right now",
  light: "Wind is light at a fire {miles} mi {dir}, so its direction can't be judged",
  "too-close": "A fire {miles} mi {dir} is too close to judge by wind direction",
  unknown: "Wind data is missing for a fire {miles} mi {dir}",
};
const WIND_ADVICE: Record<WindEffect, string> = {
  toward: "Check official evacuation orders, and be ready to leave early.",
  across: "This can change at any time. It doesn't mean your home is out of danger.",
  away: "This can change at any time. It doesn't mean your home is out of danger.",
  light: "Light wind can strengthen and change direction.",
  "too-close": "Check official evacuation orders now.",
  unknown: "Check official sources for this fire.",
};
const windHeadline = (f: WindFire, t: Translate) => t(WIND_HEADLINES[f.effect], { miles: f.miles < 1 ? "<1" : Math.round(f.miles), dir: t(compassPoint(f.bearing)) });
const mph = (v: number | null, t: Translate) => (v == null ? t("Not available") : t("{n} mph", { n: Math.round(v) }));
function windText(w: WindReading, t: Translate) {
  if (w.speed == null) return t("Not available");
  if (w.speed < LIGHT_WIND_MPH) return t("Light wind, {n} mph", { n: Math.round(w.speed) });
  if (w.from == null) return t("{n} mph, direction not available", { n: Math.round(w.speed) });
  return t("From the {dir} at {n} mph", { dir: t(compassPoint(w.from)), n: Math.round(w.speed) });
}

// Home is in the middle. The arrow points where the wind is going; the flame marks the fire.
function WindCompass({ wind, fire, atFire }: { wind: WindReading; fire: WindFire | null; atFire: boolean }) {
  const { t } = useI18n();
  const from = wind.speed != null && wind.speed >= LIGHT_WIND_MPH ? wind.from : null;
  const spot = (degrees: number, r: number) => [80 + r * Math.sin((degrees * Math.PI) / 180), 80 - r * Math.cos((degrees * Math.PI) / 180)];
  const parts = [
    from == null ? t("No wind direction to show.") : t(atFire ? "Arrow: wind at the fire is blowing toward the {dir}." : "Arrow: wind near home is blowing toward the {dir}.", { dir: t(compassPoint((from + 180) % 360)) }),
    fire ? t("Flame: the fire is {dir} of home.", { dir: t(compassPoint(fire.bearing)) }) : "",
  ].filter(Boolean).join(" ");
  const flame = fire && spot(fire.bearing, 45);
  return <figure className="wind-compass">
    <svg viewBox="0 0 160 160" role="img" aria-label={parts}>
      <circle className="wc-ring" cx="80" cy="80" r="60"/>
      {["N", "E", "S", "W"].map((d, i) => { const [x, y] = spot(i * 90, 71); return <text key={d} x={x} y={y} textAnchor="middle" dominantBaseline="central">{t(d)}</text>; })}
      {from != null && <g className="wc-arrow" transform={`rotate(${from} 80 80)`}><path d="M80 26V128"/><path d="m70 117 10 13 10-13"/></g>}
      <circle className="wc-home" cx="80" cy="80" r="13"/>
      <path className="wc-house" d="m73 80 7-6 7 6m-12-1v7h10v-7"/>
      {flame && <g className="wc-flame" transform={`translate(${flame[0]} ${flame[1]})`}><circle r="14"/><path transform="translate(-9 -9.5) scale(.75)" d="M12 22c4 0 7-3 7-7 0-5-4-8-6-12-1 4-5 6-5 10-1-1-2-2-2-3-2 2-2 4-2 6 0 3 3 6 8 6Z"/></g>}
    </svg>
    <figcaption aria-hidden="true">{parts}</figcaption>
  </figure>;
}

// Guests only: made-up inputs run through the same functions as the live card, to show what the
// two sources say together. It never reaches the live card, the map, notifications, or alerts.
const SAMPLE_FIRE = { miles: 12, bearing: 45 };
const SAMPLE_WIND: WindReading = { speed: 18, from: 40, gusts: 29, humidity: 11 };
function WindSample() {
  const { t } = useI18n();
  const id = useId();
  const effect = windEffect({ fireBearing: SAMPLE_FIRE.bearing, miles: SAMPLE_FIRE.miles, approximate: false, speed: SAMPLE_WIND.speed, from: SAMPLE_WIND.from });
  const fire: WindFire = { ...SAMPLE_FIRE, point: [0, 0], effect, wind: SAMPLE_WIND };
  return <section className="wind-sample" aria-labelledby={id}>
    <div className="wind-sample-tag"><span className="badge badge-blue">{t("SAMPLE")}</span><b id={id}>{t("Sample data, not a real fire")}</b></div>
    <p>{t("When a fire is detected within your alert radius, ReadyCA combines two sources:")}</p>
    <ul>
      <li><Icon name="flame" size={16}/><span><b>NASA FIRMS</b> {t("Fire detected {miles} mi {dir} of home", { miles: fire.miles, dir: t(compassPoint(fire.bearing)) })}</span></li>
      <li><Icon name="wind" size={16}/><span><b>Open-Meteo</b> {t("Wind at the fire")}: {windText(SAMPLE_WIND, t)}</span></li>
    </ul>
    <div className="wind-sample-out"><WindCompass wind={SAMPLE_WIND} fire={fire} atFire/><p><small>{t("Together (sample):")}</small><b>{windHeadline(fire, t)}</b></p></div>
  </section>;
}

function WindCard() {
  const user = useCurrentUser();
  const { go } = useReadiness();
  const w = useWindAtHome();
  const { t } = useI18n();
  let body: ReactNode;
  if (w.state === "no-location") body = <><p className="live-note">{t("Set your location to see wind near home.")}</p><Button variant="secondary" icon="pin" onClick={() => go("Settings")}>{t("Set your location")}</Button></>;
  else if (w.state === "loading") body = <p className="live-note" role="status"><Icon name="clock" size={14}/> {t("Loading wind…")}</p>;
  else if (w.state !== "ok") body = <p className="live-note" role="status"><Icon name="close" size={14}/> {t("Wind data couldn't be loaded.")} <a href="https://www.weather.gov/" target="_blank" rel="noreferrer">{t("Check the National Weather Service")}</a></p>;
  else {
    const f = w.headline;
    const urgent = f?.effect === "toward" || f?.effect === "too-close";
    // The headline is about the wind at the fire, so the arrow shows that wind when it's judged.
    const atFire = !!f && (f.effect === "toward" || f.effect === "across" || f.effect === "away");
    body = <>
      <div className={`wind-head ${urgent ? "urgent" : ""}`}><Icon name={urgent ? "flame" : "wind"} size={20}/><div>
        <b>{f ? windHeadline(f, t) : w.firesKnown ? t("No satellite fire detections within {radius} mi", { radius: w.radius }) : t("Fire data is unavailable right now")}</b>
        <small>{t(f ? WIND_ADVICE[f.effect] : w.firesKnown ? "Satellites can miss small or new fires." : "Wind can't be compared with nearby fires. Check official sources.")}</small>
      </div></div>
      <div className="wind-now">
        <WindCompass wind={atFire ? f.wind : w.home} fire={f} atFire={atFire}/>
        <dl>
          <div><dt>{t("Wind near home")}</dt><dd>{windText(w.home, t)}</dd></div>
          <div><dt>{t("Gusts")}</dt><dd>{mph(w.home.gusts, t)}</dd></div>
          <div><dt>{t("Humidity")}</dt><dd>{w.home.humidity == null ? t("Not available") : `${Math.round(w.home.humidity)}%`}</dd></div>
          {f && <div><dt>{t("Wind at the fire")}</dt><dd>{windText(f.wind, t)}</dd></div>}
        </dl>
      </div>
      {w.approximate && <p className="live-note"><Icon name="pin" size={14}/> {t("Distances are from the center of your city.")} <button type="button" className="text-button" onClick={() => go("Evacuation")}>{t("Pin your exact home")}</button></p>}
    </>;
  }
  return <section className="card wind-card">
    <div className="card-heading"><div><span className="kicker">{t("WIND")}</span><h2>{t("Wind near home")}</h2></div>{w.state === "ok" && <span className="updated">{t("Updated {when}", { when: timeAgo(w.retrievedAt, t) })}</span>}</div>
    {body}
    <p className="wind-caution"><Icon name="shield" size={15}/> <span>{t(WIND_CAUTION)}</span></p>
    {/* Only when it's certain there's no real fire to show, so a sample never sits beside one. */}
    {!user.signedIn && w.state === "ok" && w.firesKnown && !w.headline && <WindSample/>}
    <p className="live-note">{t("Weather model estimate from Open-Meteo, not a weather station reading.")} <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">open-meteo.com</a></p>
  </section>;
}

// ---- evacuation zone --------------------------------------------------------------

type EvacZone = {
  /** Home is known only to the city or county, too vague to say which zone it's in. */
  approximate: boolean;
  zone: (HomeZone & { typed: boolean }) | null;
  lookup: "idle" | "loading" | "error" | "done";
  status: ZoneStatus | null;
  /** The latest status check failed. `status` may still hold the one before it. */
  statusFailed: boolean;
  offline: boolean;
};

// The household's zone (typed in, or looked up from the exact home pin) and any warning or
// order listed for it. Checked again every few minutes while the app is open.
function useEvacZone(): EvacZone {
  // One failed request anywhere marks the app offline, so this never stops the checks below. It
  // reruns them when the connection changes, and explains a check that failed.
  const online = useOnline();
  const { profile } = useHousehold();
  const home = profile.evacuation.home;
  const saved = profile.evacuation.zone;
  const lat = home?.lat, lng = home?.lng;
  const place = zonePlaceKey(home, profile.location);
  const [found, setFound] = useState<{ place: string; zone: HomeZone | null; failed: boolean } | null>(null);
  const [check, setCheck] = useState<{ key: string; status: ZoneStatus | null; failed: boolean } | null>(null);
  useEffect(() => {
    if (lat == null || lng == null) return;
    let cancelled = false;
    getHomeZone([lat, lng]).then((zone) => { if (!cancelled) setFound({ place, zone, failed: false }); }, () => { if (!cancelled) setFound((f) => f?.place === place && f.zone ? f : { place, zone: null, failed: true }); });
    return () => { cancelled = true; };
  }, [lat, lng, place, online]);
  const looked = lat != null && found?.place === place ? found : null;
  const typedId = saved?.place === place ? saved.id : null;
  // Keep the looked-up full id when it's the same zone, because it links straight to its page.
  const zone = typedId && zoneCode(typedId) !== zoneCode(looked?.zone?.id ?? "") ? { id: typedId, publisher: "", typed: true } : looked?.zone ? { ...looked.zone, typed: false } : null;
  const id = zone?.id ?? null;
  const key = lat != null || id ? `${place}|${id}` : "";
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const run = () => getZoneStatus(lat != null && lng != null ? [lat, lng] : null, id).then(
      (status) => { if (!cancelled) setCheck({ key, status, failed: false }); },
      // Keep showing a known order if a later check fails.
      () => { if (!cancelled) setCheck((c) => ({ key, status: c?.key === key ? c.status : null, failed: true })); },
    );
    void run();
    const timer = window.setInterval(run, ZONE_CHECK_MS);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [key, online]);
  const now = key && check?.key === key ? check : null;
  return { approximate: !home, zone, lookup: lat == null ? "idle" : !looked ? "loading" : looked.failed ? "error" : "done", status: now?.status ?? null, statusFailed: now?.failed ?? false, offline: !online };
}

// Meanings are Cal OES's own definitions of each status, shortened.
const ZONE_LEVELS: Record<ActiveZone["level"], { title: string; copy: string }> = {
  order: { title: "Evacuation order for your zone, {zone}", copy: "Immediate threat to life. This is a lawful order to leave now." },
  warning: { title: "Evacuation warning for your zone, {zone}", copy: "Potential threat to life or property. Anyone who needs more time, or has pets or livestock, should leave now." },
  shelter: { title: "Shelter in place for your zone, {zone}", copy: "Go indoors, lock doors and windows, and wait for official instructions." },
  other: { title: "Official notice for your zone, {zone}: {status}", copy: "Read the official details for this zone." },
};
const zoneTitle = (z: ActiveZone, t: Translate) => t(ZONE_LEVELS[z.level].title, { zone: z.code, status: t(z.status) });
const zoneAlerts = (z: EvacZone) => (z.status?.active ?? []).filter((a) => a.level !== "other");
/** Old records stay in the statewide list for years; say so instead of hiding them. */
const isOldRecord = (z: ActiveZone) => !!z.updated && Date.now() - Date.parse(z.updated) > 30 * 86_400_000;

function EvacZoneCard({ go }: { go?: (n: string) => void }) {
  const { profile, update } = useHousehold();
  const z = useEvacZone();
  const { readOnly } = useOffline();
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState(false);
  const inputId = useId();
  const setZone = (zone: HouseholdProfile["evacuation"]["zone"]) => { update((p) => withEvacuation(p, (e) => ({ ...e, zone }))); setEditing(false); setText(""); setInvalid(false); };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const id = parseZone(text);
    if (id) setZone({ id, place: zonePlaceKey(profile.evacuation.home, profile.location) }); else setInvalid(true);
  };
  const active = z.status?.active ?? [];
  const code = z.zone ? zoneCode(z.zone.id) : "";
  const canCheck = !z.approximate || !!z.zone;
  const showForm = !readOnly && (editing || (!z.zone && z.lookup !== "loading"));
  return <section className="card zone-card no-print">
    <div className="card-heading"><div><span className="kicker">{t("YOUR EVACUATION ZONE")}</span><h2>{z.zone ? <>{t("Zone")} <span translate="no">{code}</span></> : t(z.lookup === "loading" ? "Finding your zone…" : "Find your evacuation zone")}</h2></div>{z.status && <span className="updated">{t("Checked {when}", { when: timeAgo(z.status.checkedAt, t) })}</span>}</div>
    {z.zone ? <p className="live-note"><Icon name="pin" size={14}/> {z.zone.typed ? t("You entered this zone.") : t("Matched to your home pin using boundaries published by {publisher}. Zones can be redrawn, so confirm it on Genasys Protect.", { publisher: z.zone.publisher })}</p>
      : z.offline && z.lookup === "error" ? <p className="zone-copy" role="status"><Icon name="close" size={15}/> <span><b>{t("Unavailable offline.")}</b> {t("ReadyCA looks for your zone when you reconnect.")}</span></p>
      : z.lookup === "loading" ? <p className="live-note" role="status"><Icon name="clock" size={14}/> {t("Checking published zone boundaries…")}</p>
      : <p className="zone-copy">{t(z.lookup === "error" ? "Zone boundaries couldn't be loaded. Look up your address on Genasys Protect, then enter your zone here."
        : z.lookup === "done" ? "We don't have published zone boundaries for your address. Look it up on Genasys Protect or your county's website, then enter your zone here."
        : "Officials order evacuations by zone. Pin your exact home so ReadyCA can look for your zone, or enter it if you know it.")}</p>}
    {active.map((a) => <div className={`zone-alert ${a.level}`} key={`${a.code}-${a.status}`}>
      <Icon name={a.level === "other" ? "help" : "bell"} size={20}/>
      <div><b>{zoneTitle(a, t)}</b><p>{t(ZONE_LEVELS[a.level].copy)}</p>
        <small>{a.reason && <>{t("Reason given:")} {a.reason.length > 240 ? `${a.reason.slice(0, 240)}…` : a.reason.replace(/\.?$/, ".")} </>}{a.county && `${t("{county} County", { county: a.county })}. `}{a.updated && t("Record dated {date}.", { date: new Date(a.updated).toLocaleDateString(activeLocale, { month: "long", day: "numeric", year: "numeric" }) })}{isOldRecord(a) && ` ${t("This is an old record. Confirm on the official page whether it still applies.")}`}</small></div>
    </div>)}
    {canCheck && (z.offline && z.statusFailed ? <p className="zone-copy" role="status"><Icon name="close" size={15}/> <span><b>{t("Warnings and orders can't be checked while you're offline.")}</b> {t("There may be one for your zone. Listen to local radio and officials. If you feel unsafe, leave without waiting for an order.")}</span></p>
      : z.statusFailed ? <p className="zone-copy" role="status"><Icon name="close" size={15}/> <span><b>{t(z.status ? "The latest check for warnings and orders failed." : "Warnings and orders couldn't be checked.")}</b> {t("There may be one for your zone. Check the official page.")}</span></p>
      : !z.status ? <p className="live-note" role="status"><Icon name="clock" size={14}/> {t("Checking for warnings and orders…")}</p>
      : !active.length && <p className="zone-copy"><Icon name="help" size={15}/> <span><b>{t("No warning or order is listed for your zone in the statewide feed.")}</b> {t("The feed can lag or miss a zone. If you feel unsafe, leave without waiting for an order.")}</span></p>)}
    <div className="zone-actions">
      <a className="btn btn-primary" href={zoneUrl(z.zone?.id ?? null)} target="_blank" rel="noreferrer"><Icon name="external" size={16}/><span>{t(z.zone && zoneUrl(z.zone.id) !== zoneUrl(null) ? "See your zone's live status" : "Search Genasys Protect")}</span></a>
      {z.approximate && go && <Button variant="secondary" icon="pin" onClick={() => go("Evacuation")}>{t("Pin your exact home")}</Button>}
      {z.zone && !editing && !readOnly && <button type="button" className="text-button" onClick={() => setEditing(true)}>{t("Change zone")}</button>}
      {z.zone?.typed && !readOnly && <button type="button" className="text-button" onClick={() => setZone(null)}>{t("Remove the zone I entered")}</button>}
    </div>
    {showForm && <form className="zone-form" onSubmit={save}>
      <label htmlFor={inputId}>{t("Zone code or Genasys link")}</label>
      <div className="place-search-form"><input id={inputId} value={text} maxLength={200} autoComplete="off" placeholder="SDC-0189" aria-invalid={invalid} aria-describedby={invalid ? `${inputId}-error` : undefined} onChange={(e) => { setText(e.target.value); setInvalid(false); }}/><button className="btn btn-secondary" disabled={!text.trim()}>{t("Save zone")}</button></div>
      {invalid && <p className="place-search-error" id={`${inputId}-error`} role="alert">{t("That doesn't look like a zone code. Codes look like SDC-0189.")}</p>}
    </form>}
    <p className="live-note">{t("Status comes from Cal OES's statewide list. Counties and Genasys Protect are the official word.")}{z.status?.feedChanged && ` ${t("The list last changed {when}.", { when: timeAgo(z.status.feedChanged, t) })}`} {t("ReadyCA can only alert you while it's open.")} <a href="https://calalerts.org/" target="_blank" rel="noreferrer">{t("Sign up for county alerts")}</a></p>
  </section>;
}

// Shown on every page while the household's zone has a warning or order.
function ZoneBanner({ go }: { go: (n: string) => void }) {
  const { profile } = useHousehold();
  const z = useEvacZone();
  const { t } = useI18n();
  const top = profile.preferences.zoneAlerts ? zoneAlerts(z)[0] : undefined;
  if (!top) return null;
  return <div className={`zone-alert zone-banner ${top.level} no-print`} role="alert"><Icon name="bell" size={20}/><div><b>{zoneTitle(top, t)}</b><p>{t(ZONE_LEVELS[top.level].copy)} {isOldRecord(top) && t("This is an old record. Confirm on the official page whether it still applies.")}</p></div>
    <div className="zone-actions"><a className="btn btn-primary" href={zoneUrl(z.zone?.id ?? null)} target="_blank" rel="noreferrer"><span>{t("Official status")}</span></a><button type="button" className="text-button" onClick={() => go("Evacuation")}>{t("Open my evacuation plan")}</button></div>
  </div>;
}

// Keeps profile.alertPoint in step with the home location while any caregiver wants fire
// alerts, and clears it when none do. The server's scheduled check measures from this point.
function AlertPointSync() {
  const { profile, update } = useHousehold();
  const user = useCurrentUser();
  const home = useHomePlace(profile);
  const wanted = Object.values(profile.access.people).some((p) => p?.caregiver?.fireAlerts);
  const lat = home.place ? +home.place.lat.toFixed(4) : null, lng = home.place ? +home.place.lng.toFixed(4) : null;
  const cur = profile.alertPoint;
  useEffect(() => {
    if (!wanted) { if (cur) update((p) => ({ ...p, alertPoint: null })); return; }
    if (!user.signedIn || lat == null || lng == null) return;
    if (cur && cur.lat === lat && cur.lng === lng && cur.approximate === home.approximate) return;
    update((p) => ({ ...p, alertPoint: { lat, lng, approximate: home.approximate } }));
  }, [wanted, user.signedIn, lat, lng, home.approximate, cur?.lat, cur?.lng, cur?.approximate]);
  return null;
}

// ---- fire weather: National Weather Service alerts in force at home ----
type FireWeather = { state: "loading" } | { state: "no-location" } | { state: "error"; offline: boolean } | { state: "ok"; alerts: WeatherAlert[]; other: number; retrievedAt: string; at: [number, number] };
function useFireWeather(): FireWeather {
  const { profile } = useHousehold();
  const home = useHomePlace(profile);
  const online = useBrowserOnline();
  const appOnline = useOnline();
  const [state, setState] = useState<FireWeather>({ state: "loading" });
  const [tick, setTick] = useState(0);
  const lat = home.place?.lat, lng = home.place?.lng;
  useEffect(() => { const timer = window.setInterval(() => setTick((n) => n + 1), 10 * 60_000); return () => window.clearInterval(timer); }, []);
  useEffect(() => {
    if (lat == null || lng == null) return;
    if (!online) { setState({ state: "error", offline: true }); return; }
    let cancelled = false;
    setState((s) => (s.state === "ok" && s.at[0] === lat && s.at[1] === lng ? s : { state: "loading" }));
    getWeatherAlerts(lat, lng).then(
      (r) => { if (!cancelled) setState({ state: "ok", ...r, at: [lat, lng] }); },
      () => { if (!cancelled) setState({ state: "error", offline: !isOnline() }); },
    );
    return () => { cancelled = true; };
  }, [lat, lng, online, appOnline, tick]);
  if (lat == null || lng == null) return home.loading ? { state: "loading" } : { state: "no-location" };
  return state;
}

const alertWhen = (a: WeatherAlert, t: (s: string, v?: Record<string, string | number>) => string) => {
  const fmt = (iso: string) => new Date(iso).toLocaleString(activeLocale, { weekday: "short", hour: "numeric", minute: "2-digit" });
  const now = Date.now();
  if (a.starts && Date.parse(a.starts) > now) return a.ends ? t("From {start} until {end}", { start: fmt(a.starts), end: fmt(a.ends) }) : t("From {start}", { start: fmt(a.starts) });
  return a.ends ? t("Until {end}", { end: fmt(a.ends) }) : t("In effect now");
};
const LEVEL_LABEL = { warning: "Warning", watch: "Watch", advisory: "Advisory" } as const;

/** Dashboard: shown only while a fire weather, wind, or emergency alert is in force at home. */
function FireWeatherBanner() {
  const w = useFireWeather();
  const { go } = useReadiness();
  const { t } = useI18n();
  const [more, setMore] = useState(false);
  if (w.state !== "ok") return null;
  const top = w.alerts.find((a) => a.group === "emergency" || a.group === "fire" || (a.group === "wind" && a.level !== "advisory"));
  if (!top) return null;
  const actions = ALERT_ACTIONS[top.group];
  const others = w.alerts.length - 1;
  return <section className={`card wx-banner wx-${top.level} wx-${top.group}`} role="alert" aria-labelledby="wx-banner-title">
    <span className="wx-icon"><Icon name={top.group === "wind" ? "wind" : top.group === "emergency" ? "bell" : "flame"}/></span>
    <div className="wx-body">
      <small className="kicker">{t("NATIONAL WEATHER SERVICE")} · {t(LEVEL_LABEL[top.level]).toUpperCase()}</small>
      <h2 id="wx-banner-title">{t(top.event)} <span>{alertWhen(top, t)}</span></h2>
      <p>{t(top.group === "fire" ? "Weather that lets fires start easily and spread fast is expected near your home." : top.group === "wind" ? "Strong winds are expected near your home. Fires spread fast in wind, and power may be shut off." : "An emergency message was issued for your area.")}</p>
      <ul className="wx-actions">{(more ? actions : actions.slice(0, 3)).map((a) => <li key={a}><Icon name="check" size={14}/>{t(a)}</li>)}</ul>
      {actions.length > 3 && <button type="button" className="text-button" aria-expanded={more} onClick={() => setMore(!more)}>{more ? t("Show fewer") : t("Show all {n} steps", { n: actions.length })}</button>}
      <div className="wx-buttons">
        <Button icon="route" onClick={() => go("Leave Now")}>Open Leave now checklist</Button>
        <Button variant="secondary" onClick={() => go("Wildfire Risk#weather")}>{others > 0 ? t("All alerts ({n})", { n: others + 1 }) : t("Alert details")}</Button>
      </div>
    </div>
  </section>;
}

/** Wildfire Risk page: every fire-related alert at home, or that there are none. */
function FireWeatherCard() {
  const w = useFireWeather();
  const { go } = useReadiness();
  const { t, tn } = useI18n();
  let body: ReactNode;
  if (w.state === "no-location") body = <><p className="live-note">{t("Set your location to see weather alerts for your home.")}</p><Button variant="secondary" icon="pin" onClick={() => go("Settings")}>{t("Set your location")}</Button></>;
  else if (w.state === "loading") body = <p className="live-note" role="status"><Icon name="clock" size={14}/> {t("Loading weather alerts…")}</p>;
  else if (w.state === "error") body = <p className="live-note" role="status"><Icon name="close" size={14}/> {w.offline ? <><b>{t("Unavailable offline.")}</b> {t("Weather alerts load when you reconnect.")}</> : <>{t("Weather alerts couldn't be loaded.")} <a href="https://www.weather.gov/" target="_blank" rel="noreferrer">{t("Check the National Weather Service")}</a></>}</p>;
  else body = <>
    {w.alerts.length ? <ul className="wx-list">{w.alerts.map((a) => <li key={a.id} className={`wx-item wx-${a.level}`}>
      <div className="wx-item-head"><span className={`wx-chip wx-${a.level}`}>{t(LEVEL_LABEL[a.level])}</span><b>{t(a.event)}</b></div>
      <small>{alertWhen(a, t)}{a.sender ? ` · ${a.sender}` : ""}</small>
      <details><summary>{t("What to do")}</summary>
        <ul className="wx-actions">{ALERT_ACTIONS[a.group].map((x) => <li key={x}><Icon name="check" size={13}/>{t(x)}</li>)}</ul>
        {a.instruction && <p className="wx-official"><b>{t("From the National Weather Service:")}</b> {a.instruction}</p>}
        {a.description && <p className="wx-desc">{a.description}</p>}
      </details>
    </li>)}</ul>
    : <p className="live-note safe-note"><Icon name="check" size={14}/> {t("No fire weather, wind, smoke, or heat alerts for your home right now.")}</p>}
    {w.other > 0 && <p className="live-note">{tn(w.other, "{n} other weather alert (not fire-related) is in effect.", "{n} other weather alerts (not fire-related) are in effect.")}</p>}
    <a className="live-link" href={forecastPage(w.at[0], w.at[1])} target="_blank" rel="noreferrer">{t("Forecast and all alerts at weather.gov")} ↗</a>
  </>;
  return <section className="card live-card wx-card" id="weather">
    <div className="card-heading"><div><span className="kicker">{t("NATIONAL WEATHER SERVICE")}</span><h2>{t("Fire weather alerts")}</h2></div>{w.state === "ok" && <span className="updated">{t("Updated {ago}", { ago: timeAgo(w.retrievedAt, t) })}</span>}</div>
    {body}
  </section>;
}

// Live NASA FIRMS detections for California, shared between the dashboard, planner, and report.
// Offline, nothing loads and error is OFFLINE: earlier results are never shown as current.
function useFires() {
  // Tries whenever the browser has a connection, even if another request just failed; only the
  // wording of a failure depends on whether the app thinks it's offline.
  const appOnline = useOnline();
  const online = useBrowserOnline();
  // `fires` holds only detections that could be a threat (see isThreat), so every badge, count, and
  // alert built on it ignores planned burns, contained fires, and steady industrial heat. Those
  // are in `heat`, for maps that show them in a quieter style.
  const [state, setState] = useState<{ fires: FireDetection[]; heat: FireDetection[]; retrievedAt: string | null; error: string | null; loading: boolean }>({ fires: [], heat: [], retrievedAt: null, error: null, loading: true });
  useEffect(() => {
    if (!online) { setState({ fires: [], heat: [], retrievedAt: null, error: OFFLINE, loading: false }); return; }
    setState((s) => (s.error === OFFLINE ? { ...s, error: null, loading: true } : s));
    let cancelled = false;
    getCaliforniaFires().then(
      (r) => { if (!cancelled) setState({ fires: r.detections.filter(isThreat), heat: r.detections.filter((d) => !isThreat(d)), retrievedAt: r.retrievedAt, error: null, loading: false }); },
      (e: unknown) => { if (!cancelled) setState({ fires: [], heat: [], retrievedAt: null, error: !isOnline() ? OFFLINE : e instanceof Error ? e.message : "Fire data is unavailable.", loading: false }); },
    );
    return () => { cancelled = true; };
  }, [online, appOnline]);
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
  const online = useOnline();
  const choose = (p: MapPlace) => { onChange(p); setResults(null); setQuery(""); };
  return <div className="place-search">
    <div className="place-search-head"><label htmlFor={id}>{label}</label><span className={place ? "place-current" : "place-current unset"} title={place?.label} translate={place ? "no" : undefined}>{place ? place.label : "Not set"}</span></div>
    <form onSubmit={submit} className="place-search-form">
      <input id={id} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={hint} autoComplete="off"/>
      <button className="btn btn-secondary" disabled={busy || !query.trim() || !online}>{busy ? "Searching…" : "Search"}</button>
    </form>
    {!online && <p className="offline-hint">Address search needs an internet connection.</p>}
    <div className="place-search-actions">
      <button type="button" className={`text-button ${picking ? "is-active" : ""}`} onClick={onPickOnMap} aria-pressed={picking}><Icon name="pin" size={14}/> {picking ? "Cancel map pick" : "Pick on map"}</button>
      {children}
    </div>
    {error && <p className="place-search-error" role="alert">{error}</p>}
    {results && <ul className="place-results" aria-label={`${label} matches`}>{results.map((r) => <li key={`${r.lat},${r.lng}`}><button type="button" translate="no" onClick={() => choose(r)}><Icon name="pin" size={14}/>{r.label}</button></li>)}</ul>}
  </div>;
}

// How close a route comes to a satellite fire detection. MODIS pixels are about 1 km across
// and detections are up to 24 hours old, so this is a reason to check official sources,
// not a statement that a road is open or closed.
function RouteFireCheck({ route, fires, firesError }: { route: Route; fires: FireDetection[]; firesError: string | null }) {
  if (firesError) return <div className="route-check unknown"><Icon name="help"/><span>{firesError === OFFLINE ? "Fire detections are unavailable offline, so this route couldn't be checked against them." : "Fire detections are unavailable, so this route couldn't be checked."}</span></div>;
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
  rememberPersonal(`roads-${tone}`, [...route.roads, ...roadsIn(route.steps)]); // also for routes not saved yet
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
function RouteDiagram({ routes, home, destination, screen = false }: { routes: RoutePlan; home: MapPlace; destination: MapPlace; screen?: boolean }) {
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
  // `screen`: shown in place of the map when offline (the print copy stays separate).
  return <figure className={`route-diagram ${screen ? "on-screen no-print" : "print-only"}`}>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Route diagram from ${home.label} to ${destination.label}: primary route${routes.backup ? " solid, backup route dashed" : ""}. Turn-by-turn directions are below.`}>
      <rect x="0" y="0" width={W} height={H} rx="10" className="rd-bg"/>
      {routes.backup && <polyline points={path(routes.backup.coords)} className="rd-backup"/>}
      <polyline points={path(routes.primary.coords)} className="rd-primary"/>
      <g className="rd-pin rd-home"><circle cx={hx} cy={hy} r="11"/><text x={hx} y={hy + 4}>H</text></g>
      <g className="rd-pin rd-dest"><circle cx={dx} cy={dy} r="11"/><text x={dx} y={dy + 4}>D</text></g>
      <g className="rd-scale"><line x1={pad} x2={pad + barMiles / milesPerPx} y1={H - 14} y2={H - 14}/><text x={pad} y={H - 20}>{barMiles} mi</text></g>
      <text x={W - pad} y={22} className="rd-north">N ↑</text>
    </svg>
    <figcaption><span><i className="evac-legend-line primary"/>Primary route</span>{routes.backup && <span><i className="evac-legend-line backup"/>Backup route</span>}<span translate="no"><b>H</b> {home.label}</span><span translate="no"><b>D</b> {destination.label}</span></figcaption>
  </figure>;
}

function Evacuation({ onSignIn }: { onSignIn: () => void }) {
  const { profile, update, saveState } = useHousehold();
  const { readOnly } = useOffline();
  const online = useOnline();
  const { home, plans } = profile.evacuation;
  // Read-only (the offline device copy), choosing a plan to view doesn't change the plan itself.
  const [viewPlanId, setViewPlanId] = useState<string | null>(null);
  const plan = (readOnly && plans.find((p) => p.id === viewPlanId)) || activeEvacPlan(profile.evacuation);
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
    if (!online) { setPlanning(false); setRefresh(0); setPlanError("Route planning needs an internet connection. Saved routes and directions still work offline."); return; }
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
  }, [tripKey, refresh, !!savedRoutes, online]);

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
  const selectPlan = (id: string) => { if (readOnly) { setViewPlanId(id); setActive("primary"); return; } update((p) => ({ ...p, evacuation: { ...p.evacuation, activePlanId: id } })); setActive("primary"); setPickMode(null); };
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

    {saveState === "local" && <div className="save-status local no-print"><Icon name="help" size={15}/><span>You're exploring a sample household. Plans you save here last until you close this tab.</span><Button variant="secondary" onClick={onSignIn}>Sign in to keep your plans</Button></div>}

    <CheckInCard onSignIn={onSignIn}/>

    <EvacZoneCard/>

    {readOnly ? <section className="card evac-setup evac-readonly">
      <div><span className="setting-label">{"Home (start)"}</span><b translate={home ? "no" : undefined}>{home?.label ?? "Not set"}</b></div>
      <div><span className="setting-label">{"Household meeting point"}</span><b translate={profile.meetingPoint ? "no" : undefined}>{profile.meetingPoint || "Not set"}</b></div>
    </section>
    : <section className="card evac-setup no-print">
      <PlaceSearch label="Home (start)" hint="Street address, city, or ZIP" place={home} onChange={(p) => setPlace("home", p)} picking={pickMode === "home"} onPickOnMap={() => setPickMode(pickMode === "home" ? null : "home")}>
        <button type="button" className="text-button" onClick={useMyLocation} disabled={locating}><Icon name="route" size={14}/> {locating ? "Locating…" : "Use my location"}</button>
      </PlaceSearch>
      <form className="meeting-edit" onSubmit={saveMeeting}>
        <div className="place-search-head"><label htmlFor="meeting-point">Household meeting point</label>{!profile.meetingPoint && <span className="place-current unset">Not set</span>}</div>
        <div className="place-search-form"><input id="meeting-point" value={meeting} onChange={(e) => setMeeting(e.target.value)} placeholder="Where everyone meets if separated"/><button className="btn btn-secondary" disabled={!meetingDirty}>{meetingDirty ? "Save" : "Saved"}</button></div>
        <small>Somewhere nearby and easy to reach on foot, in case you get separated before leaving.</small>
      </form>
      {locateError && <p className="place-search-error" role="alert">{locateError}</p>}
    </section>}

    <div className="plan-bar no-print" role="tablist" aria-label="Evacuation plans">
      {plans.map((x) => <button key={x.id} role="tab" aria-selected={x.id === plan?.id} className={`plan-chip ${x.id === plan?.id ? "active" : ""}`} onClick={() => selectPlan(x.id)}>
        <span className={`plan-dot ${x.savedAt ? "saved" : ""}`} aria-hidden="true"/>
        <span className="plan-chip-text"><b translate="no">{x.name}</b><small>{x.destination ? <span translate="no">{shortPlace(x.destination)}</span> : "No destination"} · {x.savedAt ? "Saved" : "Not saved"}</small></span>
      </button>)}
      {!readOnly && plans.length < MAX_EVAC_PLANS && <button className="plan-chip plan-add" onClick={addPlan}><Icon name="pin" size={15}/><span className="plan-chip-text"><b>Add destination</b><small>{plans.length ? "Plan for another direction" : "Start your first plan"}</small></span></button>}
    </div>

    {plan && !readOnly && <section className="card plan-editor no-print">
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

    <div className="print-only print-head"><b>ReadyCA evacuation route sheet</b><span translate="no">{plan?.name} · {home?.label} → {destination?.label}</span>{profile.meetingPoint && <span>Meeting point: <span translate="no">{profile.meetingPoint}</span></span>}<span>Printed {new Date().toLocaleDateString(activeLocale, { month: "long", day: "numeric", year: "numeric" })}. Routes don't know about closures; follow official orders.</span></div>

    {routes && home && destination && <RouteDiagram routes={routes} home={home} destination={destination}/>}

    <div className="map-layout">
      <section className="card route-map">
        {online ? <MapBoundary className="evac-map-frame"><EvacuationMap home={home} destination={destination} plan={routes} active={active} fires={fires} pickMode={pickMode} onPick={placePoint} fallbackCenter={fallbackCenter}/></MapBoundary>
          // Offline the map tiles can't load: draw the saved routes instead.
          : routes && home && destination ? <RouteDiagram routes={routes} home={home} destination={destination} screen/>
          : <div className="evac-map-offline"><b>The map is unavailable offline.</b><span>{plan?.savedAt ? "" : "This plan has no saved routes on this device."}</span></div>}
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
          <h2>Home → <span translate="no">{shortPlace(destination)}</span></h2>
          <div className="route-metrics"><div><b>{formatDuration(route.seconds)}</b><span>Estimated time (no traffic)</span></div><div><b>{toMiles(route.meters).toFixed(1)} mi</b><span>Distance</span></div></div>
          <RouteFireCheck route={route} fires={fires} firesError={firesError}/>
          <Info label="Main roads" value={route.roads.join(", ") || "Local streets"} personal={route.roads.length > 0}/>
          {active === "backup" && routes?.backupOverlap != null && <Info label="Shared with primary route" value={`${Math.round(routes.backupOverlap * 100)}% of roads`}/>}
          {active === "primary" && !routes?.backup && <Info label="Backup route" value="None found that avoids this road"/>}
          <Info label="Meeting point" value={profile.meetingPoint || "Not set"} personal={!!profile.meetingPoint}/>
          <Info label="Evacuating" value={`${plural(1+profile.members.length,"person")} · ${plural(profile.pets.length,"pet")}`}/>
          <div className="button-stack no-print">
            {plan.savedAt
              ? <div className="saved-row"><span><Icon name="check" size={15}/> Saved {formatSavedAt(plan.savedAt)}{showingSaved ? "" : " · updated"}</span>{!readOnly && <button type="button" className="text-button" onClick={unsavePlan}>Unsave</button>}</div>
              : readOnly ? <div className="saved-row"><span>Not saved</span></div> : <Button onClick={savePlan}>Save this plan</Button>}
            {online ? <a className="btn btn-secondary" href={directionsUrl(home, destination, route.via)} target="_blank" rel="noreferrer"><Icon name="external" size={16}/><span>Practice in Google Maps</span></a>
              : <p className="offline-hint"><Icon name="external" size={14}/> Google Maps needs an internet connection. Use the directions below.</p>}
            {plan.savedAt && !readOnly && online && <button type="button" className="text-button recalc" onClick={() => setRefresh((n) => n + 1)} disabled={planning}>{planning ? "Recalculating…" : "Recalculate saved routes"}</button>}
          </div>
          {planError && <p className="place-search-error" role="alert">{planError}</p>}
          <p className="evac-fires-time">{savedCount ? `${plural(savedCount, "plan")} saved. ` : ""}{retrievedAt ? `Fire detections from NASA FIRMS, retrieved ${timeAgo(retrievedAt)}.` : ""}</p>
        </>}
      </aside>
    </div>

    {routes && <section className="card directions-card">
      <div className="card-heading"><div><span className="kicker">TURN-BY-TURN</span><h2>Directions to <span translate="no">{shortPlace(destination)}</span></h2><p>Saved with your plan and printed on the route sheet, so you have them if phones or maps aren't working.</p></div></div>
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
  const { fires, heat, retrievedAt, error, loading } = useFires();
  const savedPlans = savedEvacPlans(profile.evacuation);
  const savedPlan = savedPlans[0] ?? null;
  const at: [number, number] | null = home.place ? [home.place.lat, home.place.lng] : null;
  // Distance from home to each detection, nearest first.
  const ranked = at ? fires.map((f) => ({ f, miles: milesBetween(at, [f.latitude, f.longitude]) })).sort((a, b) => a.miles - b.miles) : [];
  const nearest = ranked[0];
  const nearby = ranked.filter((r) => r.miles <= NEARBY_MILES).length;
  const nearbyHeat = at ? heat.filter((f) => milesBetween(at, [f.latitude, f.longitude]) <= NEARBY_MILES).length : 0;
  const pending = loading || (!at && home.loading);
  const { t, tn } = useI18n();
  const durationMin = savedPlan?.primary ? Math.max(1, savedPlan.primary.minutes) : 0;
  return <section className="card local-card">
    <div className="card-heading"><div><span className="kicker">{t("AROUND YOUR LOCATION")}</span><h2>{t("Local wildfire overview")}</h2></div><span className="updated">{retrievedAt ? t("Updated {ago}", { ago: timeAgo(retrievedAt, t) }) : t(error === OFFLINE ? "Unavailable offline" : loading ? "Loading…" : "Not available")}</span></div>
    {error === OFFLINE ? <div className="local-map local-map-empty"><b>{t("Map and live fire detections are unavailable offline.")}</b>{savedPlan && <Button variant="secondary" icon="route" onClick={() => go("Evacuation")}>Open saved routes</Button>}</div>
    : home.place
      ? <MapBoundary className="local-map"><LocalFireMap home={home.place} approximate={home.approximate} destination={savedPlan?.destination ?? null} route={savedPlan?.primary ?? null} fires={fires} heat={heat} radiusMiles={NEARBY_MILES}/></MapBoundary>
      : <div className="local-map local-map-empty">{home.loading ? t("Finding your location…") : <><b>{t("Set your location to see nearby fires")}</b><Button variant="secondary" icon="pin" onClick={() => go("Settings")}>Set location</Button></>}</div>}
    <div className="map-stats">
      <div><span>{t("Nearest fire detection")}</span><b className={nearest && nearest.miles <= NEARBY_MILES ? "warn-text" : ""}>{error ? t(error === OFFLINE ? "Unavailable offline" : "Unavailable") : pending || !at ? "—" : nearest ? t("{miles} mi {dir}", { miles: Math.round(nearest.miles), dir: t(directionTo(at, [nearest.f.latitude, nearest.f.longitude])) }) : t("None in CA")}</b>{nearest?.f.nearest && <small>{t("near {place}", { place: nearest.f.nearest.name })}</small>}</div>
      <div><span>{t("Within {n} miles", { n: NEARBY_MILES })}</span><b className={!at || error || pending ? "" : nearby ? "warn-text" : "safe-text"}>{error || pending || !at ? "—" : nearby ? tn(nearby, "{n} detection", "{n} detections") : t("None")}</b><small>{t("last 24 hours")}</small></div>
      <div><span>{t("Evacuation route")}</span>{savedPlan?.primary ? <><b>{savedPlan.primary.miles} {t("mi")} · {durationMin < 60 ? t("{n} min", { n: durationMin }) : durationMin % 60 ? t("{h} hr {m} min", { h: Math.floor(durationMin / 60), m: durationMin % 60 }) : t("{n} hr", { n: durationMin / 60 })}</b><small>{t("to {place}", { place: shortPlace(savedPlan.destination) })}{savedPlans.length > 1 ? ` · ${t("+{n} more", { n: savedPlans.length - 1 })}` : ""}</small></> : <><b>{t("Not saved")}</b><small><button className="link-button" onClick={() => go("Evacuation")}>{t("Plan your route")}</button></small></>}</div>
    </div>
    {nearbyHeat > 0 && !error && <p className="local-note heat-note"><i className="heat-dot" aria-hidden="true"/>{tn(nearbyHeat, "{n} other heat source nearby is most likely a planned burn, a contained fire, or industrial heat, so it isn't counted as a fire. It's shown in gray.", "{n} other heat sources nearby are most likely planned burns, contained fires, or industrial heat, so they aren't counted as fires. They're shown in gray.")}</p>}
    {home.approximate && home.place && <p className="local-note">{t("Centered on {place}.", { place: profile.location.city || t("{county} County", { county: profile.location.county }) })} <button className="link-button" onClick={() => go("Evacuation")}>{t("Set your home address")}</button> {t("for exact distances.")}</p>}
    <Button variant="secondary" onClick={() => go("Wildfire Risk")}>Open interactive risk map</Button>
  </section>;
}

// ---- household forms (used by the Household pages and by first-time setup) ----

const parseAge=(value:string)=>{const n=Number.parseInt(value,10);return Number.isFinite(n)&&n>=0&&n<=120?n:null};
const tidy=(value:string)=>value.trim().replace(/\s+/g," ");

function FormActions({onCancel,submitLabel}:{onCancel?:()=>void;submitLabel:string}) {
  const { t } = useI18n();
  return <div className="hh-form-actions">{onCancel&&<button type="button" className="btn btn-secondary" onClick={onCancel}><span>{t("Cancel")}</span></button>}<button type="submit" className="btn btn-primary"><span>{t(submitLabel)}</span></button></div>;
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
  // Asked, not assumed: a new vehicle used to count as full, which checked off "Keep vehicles at
  // least half full" for every new account.
  const [level,setLevel]=useState(initial?String(initial.level):"");
  const levels=[[100,"Full"],[75,"About ¾"],[50,"About half"],[25,"About ¼"],[10,"Nearly empty"]] as const;
  const submit=()=>{
    if(!tidy(name)||level==="")return;
    onSave({id:initial?.id??newId(),name:tidy(name),seats:Math.min(Math.max(Number(seats)||1,1),15),power,level:Number(level)});
    if(!initial){setName("");setSeats("5");setPower("Fuel");setLevel("")}
  };
  return <form className="hh-form" onSubmit={e=>{e.preventDefault();submit()}}>
    <label>Vehicle<input value={name} required maxLength={40} placeholder="e.g. Toyota Sienna" onChange={e=>setName(e.target.value)}/></label>
    <label>Seats<select value={seats} onChange={e=>setSeats(e.target.value)}>{[2,4,5,6,7,8,9,12,15].map(n=><option key={n}>{n}</option>)}</select></label>
    <label>Power<select value={power} onChange={e=>setPower(e.target.value as Vehicle["power"])}>{VEHICLE_POWER.map(p=><option key={p}>{p}</option>)}</select></label>
    <label>{power==="Electric"?"Charge right now":"Fuel right now"}<select value={level} required onChange={e=>setLevel(e.target.value)}><option value="" disabled>Choose…</option>{initial&&!levels.some(([v])=>v===initial.level)&&<option value={initial.level}>{initial.level}%</option>}{levels.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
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
  const { t } = useI18n();
  const [county,setCounty]=useState(profile.location.county);
  const [city,setCity]=useState(profile.location.city);
  useEffect(()=>{setCounty(profile.location.county);setCity(profile.location.city)},[profile.location.county,profile.location.city]);
  const save=(next:{county:string;city:string})=>update(p=>({...p,location:{county:next.county,city:tidy(next.city)}}));
  const dirty=county!==profile.location.county||tidy(city)!==profile.location.city;
  return <form className="hh-form" onSubmit={e=>{e.preventDefault();save({county,city});onSaved?.()}}>
    <label>{t("County")}<select value={county} required onChange={e=>{setCounty(e.target.value);if(autoSave)save({county:e.target.value,city})}}><option value="">{t("Choose your county")}</option>{CA_COUNTIES.map(c=><option key={c} value={c}>{t("{county} County",{county:c})}</option>)}</select></label>
    <label>{t("City or community")}<input value={city} maxLength={60} placeholder={t("Optional, e.g. Paradise")} onChange={e=>{setCity(e.target.value);if(autoSave)save({county,city:e.target.value})}}/></label>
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

function HouseholdOverview({ onOpen }: { onOpen: (section: string) => void }) {
  const { profile } = useHousehold();
  const { go } = useReadiness();
  const [focus, setFocus] = useState<number | null>(null);
  const a = analyzeHousehold(profile);
  const [simulation,setSimulation]=useState(false);
  const readiness=[["People",a.people,"users"],["Pets",a.pets,"pet"],["Transportation",a.transportation,"car"],["Communication",a.communication,"phone"],["Resources",a.resources,"box"]] as [string,number,IconName][];
  const ranked=[...readiness,["Evacuation",a.evacuation,"route"] as [string,number,IconName]].sort((x,y)=>y[1]-x[1]);
  const [strongest,weakest]=[ranked[0],ranked[ranked.length-1]];
  // Radar vertices (outer ring) in label order: people, pets, transport, resources, communication, evacuation.
  const axes:[number,number,number][]=[[110,18,a.people],[190,60,a.pets],[190,138,a.transportation],[110,178,a.resources],[30,138,a.communication],[30,60,a.evacuation]];
  const at=([x,y,v]:[number,number,number])=>{const r=Math.max(v,4)/100;return [Math.round(110+(x-110)*r),Math.round(98+(y-98)*r)]};
  const radar=axes.map((p)=>at(p).join(",")).join(" ");
  // Each radar point: its label, the household section it opens, and its label position class.
  const axisInfo:[string,string,string][]=[["People","People","r-people"],["Pets","Pets","r-pets"],["Transport","Transportation","r-transport"],["Supplies","Resources","r-resources"],["Communication","Communication","r-communication"],["Evacuation","Evacuation","r-evacuation"]];
  const openAxis=(target:string)=>target==="Evacuation"?go("Evacuation"):onOpen(target);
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
    <div className="household-scoreboard">{readiness.map(([label,value,icon])=><button type="button" className="hs-tile" key={label} onClick={()=>onOpen(label)} aria-label={`${label}: ${value}%. Open ${label}`}><span><Icon name={icon}/></span><div><small>{label.toUpperCase()}</small><b>{value}%</b></div><div className="progress"><i style={{width:`${value}%`}}/></div></button>)}</div>
    <div className="twin-grid">
      <section className="twin-radar"><div><span className="kicker">DYNAMIC HOUSEHOLD MODEL</span><h3>Readiness balance</h3><p>{strongest[0]} is your strongest area ({strongest[1]}%). {weakest[1]<100?`${weakest[0]} creates the most exposure (${weakest[1]}%).`:"Every area is fully covered."}</p></div><div className="household-radar"><svg viewBox="0 0 220 190"><g className="radar-grid"><polygon points="110,18 190,60 190,138 110,178 30,138 30,60"/><polygon points="110,46 163,74 163,124 110,150 57,124 57,74"/><line x1="110" y1="18" x2="110" y2="98"/><line x1="190" y1="60" x2="110" y2="98"/><line x1="190" y1="138" x2="110" y2="98"/><line x1="110" y1="178" x2="110" y2="98"/><line x1="30" y1="138" x2="110" y2="98"/><line x1="30" y1="60" x2="110" y2="98"/></g><polygon className="radar-value" points={radar}/>{axes.map((p,i)=>{const [x,y]=at(p);return <g key={i} className={focus===i?"radar-pt on":"radar-pt"}><line x1="110" y1="98" x2={p[0]} y2={p[1]}/><circle cx={x} cy={y} r={focus===i?5.5:3.5}/></g>})}</svg>{axisInfo.map(([label,target,cls],i)=><button type="button" key={label} className={`radar-l ${cls} ${focus===i?"on":""}`} onMouseEnter={()=>setFocus(i)} onMouseLeave={()=>setFocus(null)} onFocus={()=>setFocus(i)} onBlur={()=>setFocus(null)} onClick={()=>openAxis(target)} aria-label={`${label}: ${axes[i][2]}%. Open ${target}`}>{label}{focus===i&&<b>{axes[i][2]}%</b>}</button>)}</div></section>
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
      if(editing===member.id)return <article className="person-card editing" key={member.id}><h4>Edit {isOwner?"your details":<span translate="no">{member.name}</span>}</h4><MemberForm initial={member} isOwner={isOwner} onSave={m=>{saveMember(m);setEditing(null)}} onCancel={()=>setEditing(null)}/></article>;
      const status=member.planReady?"READY":member.supportNeeds?"NEEDS SUPPORT":"PLAN NEEDED";
      return <article className="person-card" key={member.id} onDragOver={event=>event.preventDefault()} onDrop={()=>{if(draggedRole)assign(draggedRole,member.id);setDraggedRole("")}}>
        <div className={`person-avatar avatar-${member.planReady?"green":member.supportNeeds?"orange":"blue"}`}>{isOwner?user.initials:initials(member.name)}</div>
        <div className="person-title"><div><h4><span translate="no">{member.name}</span>{isOwner&&<small className="you-tag">You</small>}</h4><span>{memberLabel(member)}</span></div><Badge tone={member.planReady?"green":"orange"}>{status}</Badge></div>
        <div className="person-need"><Icon name={member.supportNeeds?"help":"shield"} size={15}/><span translate={member.supportNeeds?"no":undefined}>{member.supportNeeds||"No support needs noted"}</span></div>
        <div className="person-actions"><button onClick={()=>saveMember({...member,planReady:!member.planReady})}>{member.planReady?"✓ Go-bag & plan ready":"Mark go-bag & plan ready"}</button><button onClick={()=>setEditing(member.id)}>Edit profile</button>{!isOwner&&<button className="danger-link" onClick={()=>removeMember(member.id)}>Remove</button>}</div>
      </article>;
    })}
    {editing==="new"&&<article className="person-card editing"><h4>Add a household member</h4><MemberForm submitLabel="Add person" onSave={m=>{saveMember(m);setEditing(null)}} onCancel={()=>setEditing(null)}/></article>}</div>
    <section className="role-board"><div className="role-board-head"><div><span className="kicker">EMERGENCY RESPONSIBILITIES</span><h3>Role coverage</h3><p>Drag a responsibility onto a household member card, or select an unassigned role to assign it to <span translate="no">{owner.name}</span>. Select an assigned role to clear it.</p></div><div className="coverage-score"><b>{assignedCount}/{ROLES.length}</b><span>complete</span></div></div><div className="role-list">{ROLES.map(role=>{
      const assigned=profile.roles[role];
      return <button draggable onDragStart={()=>setDraggedRole(role)} onClick={()=>assigned?unassign(role):assign(role,OWNER_ID)} className={assigned?"assigned":""} key={role}><span className="drag-handle">••</span><div><b>{role}</b><small>{assigned?<>Assigned to <span translate="no">{nameOf(assigned)}</span></>:"Unassigned · drag to a person"}</small></div>{assigned?<Icon name="check"/>:<Icon name="chevron"/>}</button>;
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
      if(editing===pet.id)return <article className="pet-card editing" key={pet.id}><h4>Edit <span translate="no">{pet.name}</span></h4><PetForm initial={pet} onSave={p=>{savePet(p);setEditing(null)}} onCancel={()=>setEditing(null)}/></article>;
      const score=petScore(pet);
      return <article className="pet-card" key={pet.id}><RemoveButton label={`Remove ${pet.name}`} onClick={()=>removePet(pet.id)}/><div className={`pet-portrait ${pet.species==="Cat"?"pet-cat":"pet-dog"}`}><Icon name="pet" size={32}/></div><div className="pet-card-head"><div><h4 translate="no">{pet.name}</h4><span>{pet.species}{pet.age!=null?` · ${plural(pet.age,"year")}`:""}</span></div><strong>{score}%</strong></div><div className="progress"><i style={{width:`${score}%`}}/></div>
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
      if(editing===v.id)return <article className="vehicle-card editing" key={v.id}><h4>Edit <span translate="no">{v.name}</span></h4><VehicleForm initial={v} onSave={x=>{saveVehicle(x);setEditing(null)}} onCancel={()=>setEditing(null)}/></article>;
      const off=unavailable&&i===0, low=v.level<50;
      const levelLabel=v.power==="Electric"?"BATTERY LEVEL":v.power==="Hybrid"?"FUEL / CHARGE":"FUEL LEVEL";
      return <article className={`vehicle-card ${off?"unavailable":low?"warning":""}`} key={v.id}><RemoveButton label={`Remove ${v.name}`} onClick={()=>removeVehicle(v.id)}/><div className="vehicle-art"><Icon name="car" size={34}/><Badge tone={off?"gray":low?"orange":"green"}>{off?"UNAVAILABLE":low?(v.power==="Electric"?"CHARGE RECOMMENDED":"REFUEL RECOMMENDED"):"EVACUATION READY"}</Badge></div><h4 translate="no">{v.name}</h4><span>{i===0?"Primary":"Backup"} vehicle · {plural(v.seats,"seat")} · {v.power}</span>
        <div className="energy-row"><div><span>{levelLabel}</span><b>{off?"—":`${v.level}%`}</b></div><input className="level-input" type="range" min={0} max={100} step={5} value={v.level} aria-label={`${v.name} ${levelLabel.toLowerCase()}`} onChange={e=>saveVehicle({...v,level:Number(e.target.value)})}/></div>
        <div className="person-actions">{i>0&&<button onClick={()=>makePrimary(v.id)}>Make primary</button>}<button onClick={()=>setEditing(v.id)}>Edit vehicle</button></div></article>;
    })}
    {editing==="new"&&<article className="vehicle-card editing"><h4>Add a vehicle</h4><VehicleForm submitLabel="Add vehicle" onSave={x=>{saveVehicle(x);setEditing(null)}} onCancel={()=>setEditing(null)}/></article>}</div>
    {profile.vehicles.length>0&&<section className="what-if"><div><span className="kicker">WHAT-IF SIMULATION</span><h3>What if the primary vehicle is unavailable?</h3><p>ReadyCA recalculates capacity and household readiness using only your backup vehicles.</p></div><button className={`simulation-toggle ${primaryUnavailable?"on":""}`} onClick={()=>setPrimaryUnavailable(!primaryUnavailable)}><i/><span>{primaryUnavailable?"Primary unavailable":"Primary available"}</span></button>{unavailable&&<div className="recalculation"><span><b>{plural(a.seatsWithoutPrimary,"seat")}</b> available capacity</span><span><b>{backupOnly.transportation-a.transportation} pts</b> vehicle readiness</span><strong>{a.seatsWithoutPrimary>=a.seatsNeeded?"Backup vehicles can carry everyone":"Not enough seats without the primary vehicle"}</strong></div>}</section>}
  </div>;
}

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
    <section className="network-builder"><div className="network-head"><div><span className="kicker">COMMUNICATION TREE</span><h3>Your emergency contact network</h3></div><Button variant="secondary" onClick={()=>setAdding("Emergency contact")}>Add Contact</Button></div><ContactGraph profile={profile} ownerName={user.firstName} outage={stress} onAdd={setAdding}/>
      {adding&&<div className="hh-inline"><h4>Add a contact</h4><ContactForm key={adding} kind={adding} submitLabel="Add contact" onSave={addContact} onCancel={()=>setAdding(null)}/></div>}
      {profile.contacts.length>0&&<ul className="hh-list">{profile.contacts.map(c=><li key={c.id}><span className="hh-list-initials">{initials(c.name)}</span><div><b translate="no">{c.name}</b><small>{c.kind}{c.detail&&<span translate="no"> · {c.detail}</span>}</small></div><RemoveButton label={`Remove ${c.name}`} onClick={()=>removeContact(c.id)}/></li>)}</ul>}
      <form className="hh-form hh-meeting" onSubmit={e=>{e.preventDefault();update(p=>({...p,meetingPoint:tidy(meetingPoint)}))}}><label className="hh-wide">Emergency meeting point<input value={meetingPoint} maxLength={80} placeholder="e.g. Library parking lot on Main St" onChange={e=>setMeetingPoint(e.target.value)}/></label><FormActions submitLabel={profile.meetingPoint&&tidy(meetingPoint)===profile.meetingPoint?"Saved":"Save meeting point"}/></form>
    </section>
    {!hasOutOfArea&&<div className="comm-gap"><span><Icon name="help"/></span><div><b>No out-of-area emergency contact</b><p>Local networks may be congested or unavailable during a regional emergency.</p></div><strong>+4 pts</strong><Button onClick={()=>setAdding("Out-of-area contact")}>Quick fix</Button></div>}
    <section className="stress-test"><div><span className="kicker">COMMUNICATION STRESS TEST</span><h3>Cell service unavailable</h3><p>See which contact methods remain reliable when normal voice service fails.</p></div><button className={`simulation-toggle ${stress?"on":""}`} onClick={()=>setStress(!stress)}><i/><span>{stress?"Outage active":"Run stress test"}</span></button>{stress&&<div className="method-results">{[["Text message",true],["WhatsApp",true],["Emergency radio",true],["Voice call",false]].map(([method,works])=><span className={works?"works":"fails"} key={method as string}><Icon name={works?"check":"close"}/><b>{method as string}</b><small>{works?"Available":"Unavailable"}</small></span>)}</div>}</section>
  </div>;
}

function SaveStatus({onSignIn}:{onSignIn:()=>void}) {
  const { saveState, saveError } = useHousehold();
  if(saveState==="readonly")return <div className="save-status offline" role="status"><Icon name="shield" size={15}/><span>You're offline. Reconnect to make changes.</span></div>;
  if(saveState==="offline")return <div className="save-status offline" role="status"><Icon name="clock" size={15}/><span>Not saved yet: you're offline. ReadyCA saves your changes when you reconnect.</span></div>;
  if(saveState==="local")return <div className="save-status local"><Icon name="help" size={15}/><span>You're exploring a sample household. Changes last until you close this tab.</span><Button variant="secondary" onClick={onSignIn}>Sign in to save</Button></div>;
  if(saveState==="error")return <div className="save-status error" role="alert"><Icon name="close" size={15}/><span>{saveError?.startsWith("Couldn't")?saveError:`Couldn't save your household${saveError?` (${saveError})`:""}. Your latest changes may be lost.`}</span></div>;
  return <div className={`save-status ${saveState}`} aria-live="polite"><Icon name={saveState==="saving"?"clock":"check"} size={15}/><span>{saveState==="saving"?"Saving…":"All changes saved to your account"}</span></div>;
}

function formatDay(iso:string){return new Date(`${iso}T12:00:00`).toLocaleDateString(activeLocale,{month:"short",day:"numeric",year:"numeric"})}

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
              const left=status!=="missing"&&state?.expires?daysUntil(state.expires):null;
              if(editingItem===item.name)return <ResourceEditor key={item.name} name={item.name} state={state} onSave={change=>{setResource(item.name,change);setEditingItem(null)}} onCancel={()=>setEditingItem(null)}/>;
              return <article className={`inventory-item status-${status}`} key={item.name}>
                <span className="inventory-status">{status==="ready"?<Icon name="check" size={14}/>:status==="attention"?<Icon name="clock" size={14}/>:<Icon name="close" size={14}/>}</span>
                <div className="inventory-item-main"><div><b>{item.name}</b><span className={`status-label ${left!=null&&left<0?"attention":status}`}>{left!=null&&left<0?"Expired":status==="ready"?"Ready":status==="attention"?"Needs attention":"Missing"}</span>{left!=null&&left>=0&&<span className={`expiry-chip ${left<=SOON_DAYS?"soon":""}`}><Icon name="clock" size={11}/>{left===0?"Expires today":left<=SOON_DAYS?`Expires in ${plural(left,"day")}`:`Expires ${formatDay(state!.expires!)}`}</span>}</div><p><Icon name="pin" size={13}/>{state?.location?<span translate="no">{state.location}</span>:status==="missing"?"Not in inventory":"Storage location not set"}</p><small><Icon name="clock" size={12}/>{state?.updatedAt?`Updated ${formatDay(state.updatedAt)}`:item.why}</small>
                  {/* Missing or low supplies link to matching Home Depot products. */}
                  {status!=="ready"&&<ShopForNeeds needs={needsForResource(item.name)} label="Find it"/>}
                </div>
                <div className="inventory-quantity"><span>QUANTITY</span><b translate="no">{status==="missing"||!state?.quantity?"—":state.quantity}</b></div>
                {left!=null&&left<0?<button className="inventory-fix" onClick={()=>setEditingItem(item.name)}>Replace</button>:status==="ready"?<button className="inventory-more" onClick={()=>setEditingItem(item.name)}>{PERISHABLE.includes(item.name)&&!state?.expires?"Add expiry date":"Update"}</button>:<button className="inventory-fix" onClick={()=>setResource(item.name,{status:"ready"})}>Mark ready</button>}
              </article>;
            })}</div>}
          </section>;
        })}</div>

        <section className="gap-analysis"><div className="gap-heading"><div><span className="kicker">AUTOMATED GAP ANALYSIS</span><h3>{plural(gaps.length,"resource gap")} need{gaps.length===1?"s":""} your attention</h3><p>Prioritized by readiness impact for your household.</p></div><span className="ai-grounded"><Icon name="spark" size={15}/> Profile-informed</span></div>
          <div className="gap-grid">{[...gaps].sort((x,y)=>y.impact-x.impact).slice(0,3).map(item=><article className={`gap-card ${statusOf(item.name)}`} key={item.name}><div><span className="gap-icon"><Icon name={statusOf(item.name)==="attention"?"clock":"box"}/></span><Badge tone="orange">{statusOf(item.name)==="attention"?"CHECK QUANTITY":"MISSING ITEM"}</Badge></div><h4>{item.name}</h4><p>{item.why}</p><div className="gap-impact"><span>Readiness impact</span><b>+{item.impact} pts</b></div><Button variant="secondary" onClick={()=>setResource(item.name,{status:"ready"})}>{statusOf(item.name)==="attention"?"Update supply":"Add to inventory"} <Icon name="arrow" size={14}/></Button><ShopForNeeds needs={needsForResource(item.name)} label="Find it"/></article>)}</div>
          {gaps.length===0&&<div className="all-ready"><Icon name="check"/><div><b>Your tracked resources are ready</b><span>Continue checking expiration dates and inspecting supplies every six months.</span></div></div>}
        </section>
      </div>:section==="Overview"?<HouseholdOverview onOpen={setSection}/>:section==="People"?<PeopleModule/>:section==="Pets"?<PetsModule/>:section==="Transportation"?<TransportationModule/>:<CommunicationModule/>}
      {section==="Resources"&&<div className="insight"><Icon name="spark"/><div><b>Inventory insights improve your plan</b><span>ReadyCA uses your resource status to surface missing supplies, expiration risks, and score opportunities.</span></div></div>}
      <SaveStatus onSignIn={onSignIn}/>
    </section></div>
  </div>;
}

function ResourceEditor({name,state,onSave,onCancel}:{name:string;state?:HouseholdProfile["resources"][string];onSave:(change:{status:ResourceStatus;quantity:string;location:string;expires:string|null})=>void;onCancel:()=>void}) {
  const [status,setStatus]=useState<ResourceStatus>(state?.status??"ready");
  const [quantity,setQuantity]=useState(state?.quantity??"");
  const [location,setLocation]=useState(state?.location??"");
  const [expires,setExpires]=useState(state?.expires??"");
  const perishable=PERISHABLE.includes(name);
  return <article className="inventory-item editing"><form className="hh-form" onSubmit={e=>{e.preventDefault();onSave({status,quantity:tidy(quantity),location:tidy(location),expires:normalizeExpiry(expires)})}}>
    <label className="hh-wide"><b>{name}</b></label>
    <label>Status<select value={status} onChange={e=>setStatus(e.target.value as ResourceStatus)}><option value="ready">Ready</option><option value="attention">Needs attention</option><option value="missing">Missing</option></select></label>
    <label>Quantity<input value={quantity} maxLength={20} placeholder="e.g. 6 gal" onChange={e=>setQuantity(e.target.value)}/></label>
    <label>Stored at<input value={location} maxLength={60} placeholder="e.g. Garage shelf" onChange={e=>setLocation(e.target.value)}/></label>
    <label>{perishable?"Expires":"Expires (optional)"}<input type="date" value={expires} onChange={e=>setExpires(e.target.value)}/><small className="field-hint">{perishable?"The earliest date on anything in it. You'll get a reminder a month before.":"Leave blank if it doesn't expire."}</small></label>
    <FormActions onCancel={onCancel} submitLabel="Save"/>
  </form></article>;
}

// ---- Preparedness products (Home Depot scrape) ----------------------------------
// Product suggestions shown in the Advisor, on Preparedness Plan tasks and on
// Household resources. Data: src/data/preparedness_products.json, built from the
// Home Depot scrape by src/preprocess_products.py; needs and wording: lib/products.ts.

/** Load the product catalogue once (lazily, it's a separate chunk). `null` while loading or after an error. */
function useProductCatalog(enabled = true): { catalog: ProductCatalog | null; error: boolean } {
  const [catalog, setCatalog] = useState<ProductCatalog | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    loadProducts().then((c) => live && setCatalog(c), () => live && setError(true));
    return () => { live = false; };
  }, [enabled]);
  return { catalog, error };
}

/** One product: image, name, brand, price (CAD), rating, store stock with aisle/bay, and a link to homedepot.ca. */
function ProductCard({ product, catalog }: { product: Product; catalog: ProductCatalog }) {
  // homedepot.ca's image CDN doesn't always serve images to other sites; fall back to an icon.
  const [imageFailed, setImageFailed] = useState(false);
  return <a className="product-card" href={product.link} target="_blank" rel="noreferrer" aria-label={`${product.name}, ${formatPrice(catalog, product.price)}, opens homedepot.ca`}>
    {product.image && !imageFailed ? <img src={product.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setImageFailed(true)}/> : <span className="product-img-placeholder"><Icon name="box"/></span>}
    <span className="product-info">
      <b>{product.name}</b>
      <small>{product.brand}{product.rating ? ` · ★ ${product.rating.toFixed(1)} (${product.reviews.toLocaleString(activeLocale)})` : ""}</small>
      <span className="product-meta">
        <span className="product-price">{formatPrice(catalog, product.price)}{product.wasPrice && product.wasPrice > (product.price ?? 0) ? <s> ${product.wasPrice.toFixed(2)}</s> : null}</span>
        <span className={`product-stock ${product.inStock ? "in" : "out"}`}>{stockLabel(product)}</span>
      </span>
    </span>
    <Icon name="external" size={13}/>
  </a>;
}

/** A titled group of products with an optional "Before you buy" caution. */
function ProductGroupView({ title, caution, products, catalog, limit }: { title: string; caution?: string; products: Product[]; catalog: ProductCatalog; limit?: number }) {
  return <section className="product-group">
    <h4>{title}</h4>
    {caution && <p className="product-caution"><Icon name="shield" size={13}/> <span><b>Before you buy:</b> {caution}</span></p>}
    <div className="product-list">{products.slice(0, limit).map((p) => <ProductCard key={p.id} product={p} catalog={catalog}/>)}</div>
  </section>;
}

/**
 * A collapsible "Shop for this" panel for a plan task or household resource.
 * The catalogue is only downloaded the first time someone opens a panel.
 */
function ShopForNeeds({ needs, label = "Shop for this" }: { needs: Need[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const { catalog, error } = useProductCatalog(open);
  if (!needs.length) return null;
  return <div className={`shop-panel ${open ? "open" : ""}`}>
    <button type="button" className="text-button shop-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
      <Icon name="box" size={14}/> {open ? "Hide products" : `${label} at The Home Depot`}
    </button>
    {open && (error ? <p className="shop-empty">Product suggestions couldn't be loaded. Please try again.</p>
      : !catalog ? <p className="shop-empty">Loading products...</p>
      : <div className="shop-body">
          {needs.map((need) => {
            const products = productsFor(catalog, need.id);
            return products.length
              ? <ProductGroupView key={need.id} title={need.label} caution={need.caution} products={products} catalog={catalog} limit={3}/>
              : <p className="shop-empty" key={need.id}><b>{need.label}:</b> not found in this store's product data. Check a local hardware or emergency-supply store.</p>;
          })}
          <p className="product-source">{sourceNote(catalog)}</p>
        </div>)}
  </div>;
}

// ---- Readiness Advisor --------------------------------------------------------
// A rule-based guided chat. All of the answering logic lives in lib/advisorEngine.ts:
//   * ReadyCA FAQ + personalized plan answers come from lib/advisor.ts,
//   * wildfire guidance, incidents and statistics are quoted from CAL FIRE's
//     fire.ca.gov content (src/cleaned_output.md, parsed by lib/calfireKnowledge.ts
//     and organised into topics by lib/calfireTopics.ts).
// This component only keeps the conversation, draws replies, and wires up buttons.

// `typed` user messages are the person's own words, shown exactly as written (never translated).
type ChatMessage = { id: number; role: "user"; text: string; typed: boolean } | { id: number; role: "ai"; reply: Reply };

/** Draw answer blocks: paragraphs, sub-headings, bulleted/numbered lists and label/value tables. */
function AnswerBlocks({ blocks }: { blocks: Block[] }) {
  return <>{blocks.map((b, i) => {
    if (b.kind === "p") return <p key={i}>{b.text}</p>;
    if (b.kind === "heading") return <h4 key={i}>{b.text}</h4>;
    if (b.kind === "list") return b.ordered
      ? <ol key={i}>{b.items.map((t, j) => <li key={j}>{t}</li>)}</ol>
      : <ul key={i}>{b.items.map((t, j) => <li key={j}>{t}</li>)}</ul>;
    return <dl className="facts" key={i}>{b.rows.map(([label, value], j) => <div key={j}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
  })}</>;
}

/** Long answers (e.g. the full home hardening checklist) show this many blocks until expanded. */
const COLLAPSE_AFTER = 10;

/**
 * One advisor message. Quoted fire.ca.gov content is shown in a quote box with its
 * attribution and source links; Home Depot product suggestions are shown as cards
 * with their own source note. `catalog` is needed to format product prices.
 */
function AdvisorReply({ reply, onAction, disabled, catalog }: { reply: Reply; onAction: (s: Suggestion) => void; disabled: boolean; catalog: ProductCatalog | null }) {
  const { t, lang, machine } = useI18n();
  const [expanded, setExpanded] = useState(false);
  // Answers are written in English and translated on the page; people can check the original.
  const [original, setOriginal] = useState(false);
  const translated = lang !== "en" && (machine === "device" || machine === "server");
  const long = reply.blocks.length > COLLAPSE_AFTER + 2;
  // Cut the collapsed view before any trailing sub-headings so none is left dangling without
  // its content. Only long replies are cut (short ones have fewer blocks than COLLAPSE_AFTER).
  let cut = Math.min(COLLAPSE_AFTER, reply.blocks.length);
  while (long && cut > 1 && reply.blocks[cut - 1]?.kind === "heading") cut--;
  const shown = long && !expanded ? reply.blocks.slice(0, cut) : reply.blocks;
  return <div className={`message ai-message advisor-reply${reply.kind === "urgent" ? " urgent" : ""}`} translate={original ? "no" : undefined} lang={original ? "en" : undefined}>
    {reply.lead.map(p => <p key={p}>{p}</p>)}
    {reply.blocks.length > 0 && (reply.quoted
      ? <blockquote className="quoted" cite={reply.sources[0]?.url}>
          <AnswerBlocks blocks={shown}/>
          {long && <button type="button" className="text-button show-more" onClick={() => setExpanded(e => !e)}>{expanded ? "Show less" : "Show the full answer"}</button>}
        </blockquote>
      : <AnswerBlocks blocks={reply.blocks}/>)}
    {reply.personal.length > 0 && <div className="personal"><Icon name="home" size={14}/><div>{reply.personal.map(p => <p key={p}>{p}</p>)}</div></div>}
    {catalog && reply.products.length > 0 && <div className="advisor-products">
      {reply.products.map(g => <ProductGroupView key={g.title} title={g.title} caution={g.caution} products={g.products} catalog={catalog}/>)}
    </div>}
    {reply.after.map(p => <p key={p}>{p}</p>)}
    {reply.productNote && <p className="product-source">{reply.productNote}</p>}
    {reply.attribution && <div className="citation">
      <Icon name="shield" size={14}/>
      <span>Source: “{reply.attribution}”{reply.sources.map(s => <span key={s.url}> · <a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></span>)}</span>
    </div>}
    {reply.note && <div className="citation"><Icon name="shield" size={14}/> {reply.note}</div>}
    {reply.suggestions.length > 0 && <div className="follow-ups">
      {reply.suggestionsLabel && <span>{reply.suggestionsLabel}</span>}
      {reply.suggestions.map(s => <button type="button" key={actionKey(s.action)} disabled={disabled} onClick={() => onAction(s)}>{s.label}</button>)}
    </div>}
    {translated && <div className="mt-note"><Icon name="globe" size={12}/><span>{t("Translated automatically")}</span><button type="button" className="text-button" onClick={() => setOriginal(o => !o)}>{t(original ? "Show translation" : "Show original (English)")}</button></div>}
  </div>;
}

/** Tabs of quick questions under the chat. "Wildfire topics" opens CAL FIRE topic groups. */
type SuggestionTab = "Your plan" | "Wildfire topics" | "About ReadyCA";

function Advisor({score}:{score:number}) {
  const { readiness, go } = useReadiness();
  const user = useCurrentUser();
  const { profile } = useHousehold();
  const { t, lang, toEnglish } = useI18n();
  // The same improvement paths as the Preparedness Plan's To do.
  const paths = useMemo(() => improvementPaths(profile, readiness), [profile, readiness]);
  const topPath = paths.find((p) => p.recommended) ?? null;
  const otherPaths = paths.filter((p) => p !== topPath);
  const [messages,setMessages]=useState<ChatMessage[]>([]);
  const [typing,setTyping]=useState(false);
  const [draft,setDraft]=useState("");
  const [tab,setTab]=useState<SuggestionTab>("Your plan");
  const [kbError,setKbError]=useState(false);
  const nextId=useRef(1);
  const replyTimer=useRef<number|undefined>(undefined);
  const convo=useRef<ConversationState>(newConversation()); // misses, last fire discussed, etc.
  const generation=useRef(0); // bumped by "Clear chat" so a pending reply is dropped
  const log=useRef<HTMLDivElement>(null);
  const asked=convo.current.asked;

  // Start downloading/parsing the CAL FIRE content as soon as the Advisor opens.
  useEffect(()=>{loadKnowledge().catch(()=>setKbError(true))},[]);
  // Home Depot product suggestions (loaded in parallel; the chat still works without them).
  const { catalog } = useProductCatalog();
  useEffect(()=>{log.current?.scrollTo({top:log.current.scrollHeight,behavior:"smooth"})},[messages,typing]);
  useEffect(()=>()=>window.clearTimeout(replyTimer.current),[]);

  /**
   * Show the user's message, then the advisor's reply after a short "typing"
   * pause. `answer` runs against the knowledge base and the household profile
   * as they are at the moment the question is asked.
   */
  const send=(userText:string,answer:(kb:KnowledgeBase,ctx:AdvisorContext,english:string)=>Reply,typed=false)=>{
    if(typing||!userText.trim())return;
    const id=nextId.current; nextId.current+=2;
    const gen=generation.current;
    const text=userText.trim();
    setMessages(m=>[...m,{id,role:"user",text,typed}]);
    setTyping(true);
    const pause=new Promise(resolve=>{replyTimer.current=window.setTimeout(resolve,650)});
    // Products are optional: if they fail to load, the engine says so for shopping questions only.
    const products=loadProducts().catch(()=>null);
    // The engine understands English, so a question typed in another language is translated
    // first (left as typed when no translation is available; fire and place names still match).
    const english=typed&&lang!=="en"?toEnglish(text).catch(()=>text):Promise.resolve(text);
    Promise.all([loadKnowledge(),products,english,pause]).then(([kb,catalog,englishText])=>{
      const ctx={profile,score,firstName:user.firstName,signedIn:user.signedIn,catalog};
      if(gen!==generation.current)return;
      // Compute the reply once, outside the state updater: React StrictMode calls
      // updaters twice, and the engine updates conversation memory (e.g. the
      // reprompt counter), so it must run exactly once per message.
      const reply=answer(kb,ctx,englishText);
      setTyping(false);
      setMessages(m=>[...m,{id:id+1,role:"ai",reply}]);
    }).catch(()=>{
      if(gen!==generation.current)return;
      setTyping(false); setKbError(true);
    });
  };
  /** A suggestion button: run its action directly (no text matching needed). */
  const act=(s:Suggestion)=>send(s.label,(kb,ctx)=>respondToAction(s.action,kb,ctx,convo.current));
  /** Free text from the input box. */
  const submit=()=>{send(draft,(kb,ctx,english)=>respondToText(english,kb,ctx,convo.current),true);setDraft("")};
  const clear=()=>{generation.current+=1;window.clearTimeout(replyTimer.current);convo.current=newConversation();setTyping(false);setMessages([])};

  // Quick questions for the selected tab.
  const quick: Suggestion[] = tab==="Wildfire topics"
    ? MENU_SUGGESTIONS.filter(s=>s.action.type==="group")
    : [
        ...ADVISOR_QUESTIONS.filter(q=>q.category===(tab==="Your plan"?"Your plan":"About ReadyCA")).map(q=>({label:q.question,action:{type:"faq",id:q.id} as Action})),
        // Personalized shopping list from the Home Depot data (missing household supplies).
        ...(tab==="Your plan"?[{label:"Build my shopping list",action:{type:"shopping-list"} as Action}]:[]),
      ];

  return <div><PageTitle kicker="EVIDENCE-GROUNDED GUIDANCE" title="AI Readiness Advisor" copy="Ask about your household plan, or about wildfire preparedness, past fires and statistics from CAL FIRE (fire.ca.gov)."/>
    <div className="grounded"><Icon name="shield"/> Grounded in your household profile + California Department of Forestry and Fire Protection - fire.ca.gov</div>
    <div className="advisor-layout"><section className="card chat">
      <div className="advisor-intro"><div className="ai-mark"><Icon name="spark"/></div><div><b>ReadyCA Advisor</b><span>Guided answers · CAL FIRE guidance · personalized to your household</span></div>{messages.length>0&&<button className="text-button chat-clear" onClick={clear}>Clear chat</button>}</div>
      <div className="chat-log" ref={log} role="log" aria-live="polite" aria-label="Advisor conversation">
        <div className="message ai-message"><p>{t("Hi {name}!", { name: user.firstName })} I can help with your household's wildfire plan and answer questions using CAL FIRE's guidance from fire.ca.gov: defensible space, home hardening, evacuation, burn permits, past fires, statistics and more.</p><p>I also know your Preparedness Plan: ask “Which area should I improve first?” or “What's in our evacuation plan?” Or try “How far should my shed be from my house?” Type “menu” anytime to browse topics.</p></div>
        {messages.map(m=>m.role==="user"?<div className="message user-message" key={m.id} translate={m.typed?"no":undefined} dir="auto">{m.text}</div>:<AdvisorReply key={m.id} reply={m.reply} onAction={act} disabled={typing} catalog={catalog}/>)}
        {typing&&<div className="message ai-message typing" aria-label="Advisor is typing"><i/><i/><i/></div>}
        {kbError&&<div className="message ai-message"><p>Sorry, CAL FIRE's information couldn't be loaded right now. Please try again in a moment.</p></div>}
      </div>
      <div className="suggestions">
        <div className="suggestion-tabs" role="tablist">{(["Your plan","Wildfire topics","About ReadyCA"] as const).map(c=><button role="tab" aria-selected={tab===c} className={tab===c?"active":""} onClick={()=>setTab(c)} key={c}>{c==="About ReadyCA"?"Frequently asked":c}</button>)}</div>
        {quick.map(s=>{const done=asked.has(actionKey(s.action));return <button className={done?"asked":""} disabled={typing} onClick={()=>act(s)} key={actionKey(s.action)}>{done&&<Icon name="check" size={11}/>}{s.label}</button>})}
      </div>
      <form className="chat-input" onSubmit={e=>{e.preventDefault();submit()}}><input value={draft} maxLength={200} dir="auto" placeholder="Ask about your plan, defensible space, a past fire..." aria-label="Ask the advisor a question" onChange={e=>setDraft(e.target.value)}/><button type="submit" aria-label="Send" disabled={typing||!draft.trim()}><Icon name="arrow"/></button></form>
    </section><aside className="advisor-recs"><span className="kicker">RECOMMENDED FOR YOU</span><h2>From your To do</h2>
      {!topPath?<p className="next-empty"><Icon name="check"/> Every improvement path is complete.</p>:<article className="card advisor-card advisor-path">
        <div className="advisor-path-head"><span className="path-icon"><Icon name={topPath.icon}/></span><div><Badge tone="orange">START HERE</Badge><h3>{topPath.title}</h3></div></div>
        <div className="progress"><i style={{width:`${topPath.pct}%`}}/></div><small className="advisor-path-meta">{topPath.done} of {topPath.total} done · {topPath.pct}%</small>
        <div><span>Why this path</span><p>{phrase(topPath.reasons[0])}</p></div>
        <ul className="advisor-path-tasks">{topPath.tasks.filter(t=>!t.done).slice(0,2).map(t=><li key={t.id}><div><b>{t.title}</b><small>{t.time} · +{scoreGain(readiness,t)} pts · {t.source}</small></div><TaskAction task={t} compact/></li>)}</ul>
        <div className="advisor-path-actions"><Button variant="secondary" onClick={()=>act({label:"Which area should I improve first?",action:{type:"faq",id:"paths"}})} disabled={typing}>Ask why</Button><Button variant="ghost" onClick={()=>go("Preparedness Plan")}>Open my To do <Icon name="arrow"/></Button></div>
      </article>}
      {otherPaths.length>0&&<ul className="advisor-other-paths">{otherPaths.map(p=><li key={p.id}><Icon name={p.icon} size={14}/><span>{p.title}</span><b>{p.status==="done"?"Done":`${p.pct}%`}</b></li>)}</ul>}
    </aside></div>
    <div className="ai-disclaimer"><b>Advisor answers are not emergency alerts.</b> They explain preparedness guidance and never replace evacuation orders. Follow local authorities during an emergency.</div>
  </div>;
}

// ---- Emergency Decision Game: six practice modes (content in lib/games.ts) ----
// Replayability: every round draws a fresh random set from larger pools, answers are
// shuffled, scenarios have difficulty levels, missed questions can be retried, and a daily
// challenge (the same for everyone each day) keeps a day streak.

const GAME_MODES:{id:string;title:string;copy:string;icon:IconName}[]=[
  {id:"daily",title:"Daily Challenge",copy:"Five new questions every day. Keep your streak going.",icon:"clock"},
  {id:"scenarios",title:"Scenario Decisions",copy:"Make the right call as a fire approaches.",icon:"flame"},
  {id:"bag",title:"Go-Bag Challenge",copy:"Pack the essentials with limited space.",icon:"box"},
  {id:"steps",title:"Evacuation Steps",copy:"Put the evacuation steps in order.",icon:"route"},
  {id:"myths",title:"Myth or Fact",copy:"Separate wildfire myths from facts.",icon:"help"},
  {id:"alerts",title:"Alert Match",copy:"Match each alert to what it means.",icon:"bell"},
];

// Game progress is a per-browser convenience only, so storage failures are ignored.
type GameStats={best:Record<string,number>;plays:Record<string,number>;daily:{last:string|null;streak:number;bestStreak:number;scores:Record<string,number>}};
const GAME_STATS_DEFAULT:GameStats={best:{},plays:{},daily:{last:null,streak:0,bestStreak:0,scores:{}}};
function loadGameStats():GameStats{
  try{
    const saved=JSON.parse(localStorage.getItem(deviceKey("gameStats"))??"null");
    if(saved)return{...GAME_STATS_DEFAULT,...saved,daily:{...GAME_STATS_DEFAULT.daily,...saved.daily}};
    return{...GAME_STATS_DEFAULT,best:JSON.parse(localStorage.getItem(deviceKey("gameBest"))??"{}")}; // older best-score format
  }catch{return GAME_STATS_DEFAULT}
}
function saveGameStats(s:GameStats){try{localStorage.setItem(deviceKey("gameStats"),JSON.stringify(s))}catch{/* optional */}}

function GameResult({score,total,onReplay,replayLabel="New round",children,extra}:{score:number;total:number;onReplay:()=>void;replayLabel?:string;children?:ReactNode;extra?:ReactNode}) {
  const pct=Math.round(score/total*100);
  return <div className="game-result"><div className="game-result-score"><b>{score}</b><span>/ {total}</span></div><h2>{pct===100?"Perfect score!":pct>=70?"Strong preparedness":"Keep practicing"}</h2><p>{pct===100?"You know exactly what to do.":pct>=70?"You got most of these right. Review the ones you missed.":"Each round builds the instincts you'll need. Review the explanations and try again."}</p>{children}<div className="game-result-actions">{extra}<Button onClick={onReplay}>{replayLabel} <Icon name="arrow"/></Button></div></div>;
}

/** One multiple-choice question; myths become Myth / Fact choices. */
type QuizQuestion={key:string;kind:"scenario"|"myth";prompt:string;options:string[];correct:number;why:string;level?:Scenario["level"]};
const fromScenario=(s:Scenario):QuizQuestion=>({key:s.q,kind:"scenario",prompt:s.q,options:s.opts,correct:s.correct,why:s.why,level:s.level});
const fromMyth=(m:typeof MYTHS[number]):QuizQuestion=>({key:m.statement,kind:"myth",prompt:`“${m.statement}”`,options:["Myth","Fact"],correct:m.fact?1:0,why:m.why});

/** Plays a list of questions: answer, explanation, score, streak, optional timer, results. */
function QuizRound({questions,label,timer=false,onFinish,onNewRound,newRoundLabel,resultExtra}:{questions:QuizQuestion[];label:string;timer?:boolean;onFinish:(score:number,total:number)=>void;onNewRound:()=>void;newRoundLabel?:string;resultExtra?:ReactNode}) {
  const [list,setList]=useState(questions);
  const [step,setStep]=useState(0),[selected,setSelected]=useState<number|null>(null),[points,setPoints]=useState(0),[streak,setStreak]=useState(0),[missed,setMissed]=useState<QuizQuestion[]>([]),[done,setDone]=useState(false);
  const [timed,setTimed]=useState(false),[seconds,setSeconds]=useState(30);
  const [retrying,setRetrying]=useState(false);
  useEffect(()=>{setList(questions);setStep(0);setSelected(null);setPoints(0);setStreak(0);setMissed([]);setDone(false);setRetrying(false);setSeconds(30)},[questions]);
  useEffect(()=>{if(!timer||!timed||selected!==null||done)return;const id=window.setInterval(()=>setSeconds(s=>{if(s<=1){window.clearInterval(id);setSelected(-1);setStreak(0);setMissed(m=>[...m,list[step]]);return 0}return s-1}),1000);return()=>window.clearInterval(id)},[timer,timed,selected,step,done,list]);
  const q=list[step];
  const pick=(i:number)=>{if(selected!==null)return;setSelected(i);if(i===q.correct){setPoints(p=>p+1);setStreak(s=>s+1)}else{setStreak(0);setMissed(m=>[...m,q])}};
  const next=()=>{setSeconds(30);if(step<list.length-1){setStep(x=>x+1);setSelected(null)}else{setDone(true);if(!retrying)onFinish(points,list.length)}};
  const retryMissed=()=>{setRetrying(true);setList(missed.map(m=>({...m,key:`${m.key}#retry`})));setStep(0);setSelected(null);setPoints(0);setStreak(0);setMissed([]);setDone(false);setSeconds(30)};
  if(done)return <section className="card game-card"><GameResult score={points} total={list.length} onReplay={onNewRound} replayLabel={newRoundLabel} extra={missed.length>0&&<Button variant="secondary" onClick={retryMissed}>{`Retry ${missed.length} missed`}</Button>}>
    {retrying&&<p className="game-hint">Practice round: retries don't change your best score.</p>}{resultExtra}
  </GameResult></section>;
  const scenario=q.kind==="scenario";
  return <section className={`card game-card ${scenario&&timed?`pressure-${Math.ceil(seconds/10)}`:""}`}>
    <div className="game-top"><div><Badge tone="orange">{`${label} ${String(step+1).padStart(2,"0")}`}</Badge>{q.level&&<Badge tone="gray">{q.level.toUpperCase()}</Badge>}{retrying&&<Badge tone="blue">RETRY</Badge>}</div>
      <div className="timer-control">{timer&&<button className={timed?"on":""} onClick={()=>{setTimed(!timed);setSeconds(30)}}><Icon name="clock" size={14}/> Time pressure {timed?"on":"off"}</button>}{timer&&timed&&<span className={seconds<=10?"urgent":""}>{seconds}s</span>}<span>Score: <b>{points} / {step+(selected!==null?1:0)}</b>{streak>=2&&<> · Streak <b>{streak}</b></>}</span></div></div>
    {scenario&&<GameScene key={q.key} outcome={selected===null?"pending":selected===q.correct?"safe":"danger"} pressure={timed?1-seconds/30:0}/>}
    <div className="scenario-progress">{list.map((_,i)=><i className={i<=step?"active":""} key={i}/>)}</div>
    <h2>{q.prompt}</h2>
    <div className={`answers ${scenario?"":"myth-answers"}`}>{q.options.map((o,i)=><button className={selected===null?"":i===q.correct?"correct":i===selected?"wrong":"dim"} onClick={()=>pick(i)} key={o}><span>{scenario?String.fromCharCode(65+i):o[0]}</span><b>{o}</b>{selected!==null&&i===q.correct&&<Icon name="check"/>}</button>)}</div>
    {selected!==null&&<div role="status" className={`explanation ${selected===q.correct?"correct":"review"}`}><div><Icon name={selected===q.correct?"check":"help"}/></div><div><b>{selected===q.correct?"Correct":selected===-1?"Time's up. Review the safest action":scenario?"Not quite. Review this choice":`Not quite. It's a ${q.correct===1?"fact":"myth"}`}</b><p>{q.why}</p><div className="source"><Icon name="shield" size={14}/> CAL FIRE Ready for Wildfire · Ready.gov</div></div></div>}
    <div className="game-actions"><span>{scenario?"Pick the safest action.":"Answer quickly to build a streak."}</span><Button onClick={next} disabled={selected===null}>{step===list.length-1?"See final score":"Next question"} <Icon name="arrow"/></Button></div>
  </section>;
}

function ScenarioGame({onFinish}:{onFinish:(score:number,total:number)=>void}) {
  const [level,setLevel]=useState<Scenario["level"]|"Mixed">("Mixed");
  const [round,setRound]=useState(0);
  const questions=useMemo(()=>drawScenarios(6,level).map(fromScenario),[level,round]);
  const pool=level==="Mixed"?SCENARIOS.length:SCENARIOS.filter(s=>s.level===level).length;
  return <>
    <div className="game-options"><span id="scenario-level">Difficulty</span><div className="segmented small" role="radiogroup" aria-labelledby="scenario-level">{(["Mixed","Foundation","Intermediate","Advanced"] as const).map(l=><button key={l} role="radio" aria-checked={level===l} className={level===l?"active":""} onClick={()=>{setLevel(l);setRound(r=>r+1)}}>{l}</button>)}</div><small>{`${Math.min(6,pool)} of ${pool} scenarios each round, in a new order every time.`}</small></div>
    <QuizRound questions={questions} label="SCENARIO" timer onFinish={onFinish} onNewRound={()=>setRound(r=>r+1)}/>
  </>;
}

function MythGame({onFinish}:{onFinish:(score:number,total:number)=>void}) {
  const [round,setRound]=useState(0);
  const questions=useMemo(()=>shuffle(MYTHS).slice(0,8).map(fromMyth),[round]);
  return <QuizRound questions={questions} label="STATEMENT" onFinish={onFinish} onNewRound={()=>setRound(r=>r+1)}/>;
}

/** Same five questions for everyone today; finishing it extends the day streak. */
function DailyGame({stats,onComplete}:{stats:GameStats;onComplete:(score:number,total:number)=>void}) {
  const today=todayISO();
  const [practice,setPractice]=useState(0);
  const questions=useMemo(()=>{const d=dailyChallenge(today);return[...d.scenarios.map(fromScenario),...d.myths.map(fromMyth)]},[today,practice]);
  const playedToday=stats.daily.last===today;
  const streakNote=<div className="daily-streak"><Icon name="flame" size={16}/><span>{stats.daily.streak>0?<><b>{`${stats.daily.streak}-day streak`}</b>{` · best ${stats.daily.bestStreak}`}</>:<b>Start a streak today</b>}</span></div>;
  return <>
    <div className="game-options"><span>{new Date().toLocaleDateString(activeLocale,{weekday:"long",month:"long",day:"numeric"})}</span>{streakNote}<small>{playedToday?`Done today: ${stats.daily.scores[today]} of ${questions.length}. Play again for practice, or come back tomorrow for new questions.`:"A new mix of scenarios and myths every day."}</small></div>
    <QuizRound questions={questions} label="DAILY" onFinish={(s,total)=>{if(!playedToday)onComplete(s,total)}} onNewRound={()=>setPractice(p=>p+1)} newRoundLabel="Play again (practice)" resultExtra={<div className="daily-result">{streakNote}<p className="game-hint">New questions tomorrow.</p></div>}/>
  </>;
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

function AlertMatchGame({onFinish}:{onFinish:(score:number,total:number)=>void}) {
  const [round,setRound]=useState(0);
  // Five of the alerts each round, so rounds differ.
  const set=useMemo(()=>shuffle(ALERTS).slice(0,5),[round]);
  const meanings=useMemo(()=>shuffle(set.map(a=>a.meaning)),[set]);
  const terms=useMemo(()=>shuffle(set.map(a=>a.term)),[set]);
  const [selected,setSelected]=useState<string|null>(null);
  const [matched,setMatched]=useState<string[]>([]);
  const [missed,setMissed]=useState<string[]>([]); // terms matched wrong at least once
  const [wrongFlash,setWrongFlash]=useState<string|null>(null);
  const done=matched.length===set.length;
  const score=set.length-missed.length;
  const choose=(meaning:string)=>{
    if(!selected||done)return;
    if(set.find(a=>a.term===selected)?.meaning===meaning){
      const next=[...matched,selected];setMatched(next);setSelected(null);
      if(next.length===set.length)onFinish(set.length-missed.length,set.length);
    }else{
      if(!missed.includes(selected))setMissed(m=>[...m,selected]);
      setWrongFlash(meaning);window.setTimeout(()=>setWrongFlash(null),600);
    }
  };
  const replay=()=>{setRound(r=>r+1);setSelected(null);setMatched([]);setMissed([]);setWrongFlash(null)};
  const termFor=(meaning:string)=>set.find(a=>a.meaning===meaning)!.term;
  return <section className="card game-card">
    <div className="game-top"><div><Badge tone="orange">ALERT MATCH</Badge><Badge tone="gray">{`${set.length} OF ${ALERTS.length} ALERTS`}</Badge></div><span>Matched: <b>{matched.length} / {set.length}</b></span></div>
    <h2>Select an alert, then select what it means.</h2>
    <div className="match-grid">
      <div className="match-col">{terms.map(t=><button key={t} className={matched.includes(t)?"correct":selected===t?"selected":""} disabled={matched.includes(t)||done} onClick={()=>setSelected(t)} aria-pressed={selected===t}>{matched.includes(t)&&<Icon name="check" size={14}/>}{t}</button>)}</div>
      <div className="match-col meanings">{meanings.map(m=>{const isMatched=matched.includes(termFor(m));return <button key={m} className={isMatched?"correct":wrongFlash===m?"wrong":""} disabled={isMatched||!selected||done} onClick={()=>choose(m)}>{isMatched&&<b>{termFor(m)}: </b>}{m}</button>})}</div>
    </div>
    {done?<GameResult score={score} total={set.length} onReplay={replay}><p className="game-hint">Score counts alerts matched correctly on the first try. Each round uses a different set of alerts.</p></GameResult>
      :<div className="game-actions"><span>{selected?`Now select what “${selected}” means.`:"Select an alert to start."}</span></div>}
  </section>;
}

function DecisionGame() {
  const [mode,setMode]=useState("daily");
  const [stats,setStats]=useState<GameStats>(loadGameStats);
  const update=(change:(s:GameStats)=>GameStats)=>setStats(s=>{const next=change(s);saveGameStats(next);return next});
  const finish=(id:string)=>(score:number,total:number)=>{
    const pct=Math.round(score/total*100);
    update(s=>({...s,best:{...s.best,[id]:Math.max(s.best[id]??-1,pct)},plays:{...s.plays,[id]:(s.plays[id]??0)+1}}));
  };
  const finishDaily=(score:number,total:number)=>{
    const today=todayISO(),yesterday=isoDay(new Date(Date.now()-86_400_000));
    finish("daily")(score,total);
    update(s=>{const streak=s.daily.last===today?s.daily.streak:s.daily.last===yesterday?s.daily.streak+1:1;return{...s,daily:{last:today,streak,bestStreak:Math.max(s.daily.bestStreak,streak),scores:{...Object.fromEntries(Object.entries(s.daily.scores).slice(-30)),[today]:score}}}});
  };
  const totalPlays=Object.values(stats.plays).reduce((a,b)=>a+b,0);
  return <div className="game-page"><PageTitle kicker="PRACTICE UNDER PRESSURE" title="Wildfire Ready: Emergency Decision Game" copy="Build the instincts you'll need when a wildfire approaches. Every round is different."/>
    {totalPlays>0&&<div className="game-stats"><span><b>{totalPlays}</b> rounds played</span><span><b>{stats.daily.streak}</b> day streak</span><span><b>{Object.values(stats.best).filter(v=>v===100).length}</b> perfect modes</span></div>}
    <div className="game-modes" role="tablist">{GAME_MODES.map(m=><button role="tab" aria-selected={mode===m.id} className={mode===m.id?"active":""} onClick={()=>setMode(m.id)} key={m.id}><span className="game-mode-icon"><Icon name={m.icon}/></span><b>{m.title}</b><small>{m.copy}</small>{m.id==="daily"?(stats.daily.last===todayISO()?<em>Done today ✓</em>:stats.daily.streak>0?<em>{stats.daily.streak}-day streak</em>:null):stats.best[m.id]!=null&&<em>Best: {stats.best[m.id]}% · {stats.plays[m.id]??1} played</em>}</button>)}</div>
    {mode==="daily"&&<DailyGame stats={stats} onComplete={finishDaily}/>}
    {mode==="scenarios"&&<ScenarioGame onFinish={finish("scenarios")}/>}
    {mode==="bag"&&<GoBagGame onFinish={finish("bag")}/>}
    {mode==="steps"&&<StepsGame onFinish={finish("steps")}/>}
    {mode==="myths"&&<MythGame onFinish={finish("myths")}/>}
    {mode==="alerts"&&<AlertMatchGame onFinish={finish("alerts")}/>}
  </div>;
}

// Settings → Sources & evidence: the public guidance behind the plan and the live data feeds.
const SOURCE_MARK: Record<SourceOrg, string> = { "CAL FIRE": "CF", "Cal OES": "OES", FEMA: "FEMA", "Ready.gov": "RG", CDPH: "PH", Data: "DATA" };

function SourcesSection() {
  const { t, tn } = useI18n();
  const [org, setOrg] = useState<SourceOrg | "All">("All");
  const shown = SOURCES.filter((s) => org === "All" || s.org === org);
  const taskCount = org === "All" || org === "Data" ? 0 : PLAN_TASKS.filter((task) => task.source === org).length;
  return <SettingsSection id="sources" icon="book" title="Sources & evidence" copy="Where ReadyCA's guidance and data come from. Every task in your plan names its source.">
    <div className="chip-row" role="group" aria-label={t("Filter sources")}>{(["All", ...SOURCE_ORGS] as (SourceOrg | "All")[]).map((o) => <button key={o} type="button" className={`chip ${org === o ? "active" : ""}`} aria-pressed={org === o} onClick={() => setOrg(o)}>{o === "All" ? t("All sources") : o === "Data" ? t("Live data") : o}</button>)}</div>
    {taskCount > 0 && <p className="source-count"><Icon name="check" size={14}/>{tn(taskCount, "{n} task in your plan follows {org} guidance.", "{n} tasks in your plan follow {org} guidance.", { org })}</p>}
    <ul className="source-list">{shown.map((s) => <li className="source-row" key={s.url + s.title}>
      <span className={`source-mark ${s.org === "Data" ? "data" : ""}`} aria-hidden="true">{SOURCE_MARK[s.org]}</span>
      <div className="source-text"><span className="source-topic">{t(s.topic)}</span><b>{t(s.title)}</b><small>{s.publisher}</small><p>{t(s.use)}</p></div>
      <a className="btn btn-secondary" href={s.url} target="_blank" rel="noreferrer" aria-label={`${t("Open")}: ${t(s.title)}`}><span>{t("Open")}</span><Icon name="external" size={14}/></a>
    </li>)}</ul>
    <p className="settings-note"><Icon name="shield" size={14}/> {t("ReadyCA follows these public sources but isn't affiliated with them, and it never replaces official instructions.")}</p>
  </SettingsSection>;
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

function Report({ score, embedded = false }: { score: number; embedded?: boolean }) {
  const { t } = useI18n();
  const { go } = useReadiness();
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
  const NO_LOCATION = "Location not recorded";
  const byLocation = new Map<string, string[]>();
  for (const item of ALL_RESOURCES) {
    const r = profile.resources[item.name];
    if (!r || r.status === "missing") continue;
    const where = r.location.trim() || NO_LOCATION;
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

  const subtitle = t("Personalized for {household} · {place} · Generated {date}", { household, place: countyLabel(profile) || t("Location not set"), date: generated.toLocaleDateString(activeLocale, { month: "long", day: "numeric", year: "numeric" }) });
  return <div className={`report-page ${embedded ? "embedded" : ""}`}>
    {embedded ? <div className="report-intro no-print"><h2>{t("Your household's emergency plan")}</h2><p>{subtitle}</p></div>
      : <PageTitle kicker="PERSONALIZED SUMMARY" title="Your Family Preparedness Report" copy={subtitle}/>}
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
                <b translate="no">{p.name}</b>
                <span translate="no">{p.destination!.label}</span>
                <small>Primary: {p.primary!.miles} mi · {formatDuration(p.primary!.minutes * 60)}{p.primary!.roads.length ? ` via ${p.primary!.roads.join(", ")}` : ""}</small>
                {p.backup ? <small>Backup: {p.backup.miles} mi · {formatDuration(p.backup.minutes * 60)}{p.backup.roads.length ? ` via ${p.backup.roads.join(", ")}` : ""}</small> : <small>No separate backup route found</small>}
              </div>) : <p className="report-missing">No saved evacuation plan. <button className="link-button no-print" onClick={() => go("Evacuation")}>Plan your routes</button></p>}
              <div className="report-kv"><span>Meeting point</span><b>{profile.meetingPoint ? <span translate="no">{profile.meetingPoint}</span> : <em>Not set</em>}</b></div>
            </div>
            <div className="report-box">
              <h3><Icon name="phone" size={16}/> Who to contact</h3>
              {profile.contacts.length ? <ul className="report-list">{profile.contacts.map((c) => <li key={c.id}><b translate="no">{c.name}</b><span>{c.kind}{c.detail && <span translate="no"> · {c.detail}</span>}</span></li>)}</ul> : <p className="report-missing">No contacts saved.</p>}
              {!profile.contacts.some((c) => c.kind === "Out-of-area contact") && <p className="report-missing">Add an out-of-area contact: local phone lines often jam during a regional emergency.</p>}
            </div>
            <div className="report-box">
              <h3><Icon name="users" size={16}/> Who's evacuating</h3>
              <ul className="report-list">{people.map((m) => <li key={m.id}><b translate="no">{m.name}</b><span>{memberLabel(m)}{m.supportNeeds && <> · Needs: <span translate="no">{m.supportNeeds}</span></>}</span><i className={m.planReady ? "ok" : "todo"}>{m.planReady ? "Ready" : "Not confirmed"}</i></li>)}
                {profile.pets.map((pet) => { const todo = PET_CHECKS.filter(([k]) => !pet.checks[k]).map(([, l]) => l.toLowerCase()); return <li key={pet.id}><b translate="no">{pet.name}</b><span>{pet.species}{todo.length ? ` · Still needs: ${todo.join(", ")}` : ""}</span><i className={todo.length ? "todo" : "ok"}>{todo.length ? "Not ready" : "Ready"}</i></li>; })}</ul>
            </div>
            <div className="report-box">
              <h3><Icon name="shield" size={16}/> Who does what</h3>
              <ul className="report-list">{ROLES.map((role) => <li key={role}><b>{role}</b><span>{profile.roles[role] ? <span translate="no">{nameFor(profile.roles[role])}</span> : <em>Unassigned</em>}</span></li>)}</ul>
            </div>
            <div className="report-box">
              <h3><Icon name="car" size={16}/> Vehicles</h3>
              {profile.vehicles.length ? <ul className="report-list">{profile.vehicles.map((v) => <li key={v.id}><b translate="no">{v.name}</b><span>{v.seats} seats · {v.power === "Electric" ? "Charge" : "Fuel"} {v.level}%</span><i className={v.level >= 50 ? "ok" : "todo"}>{v.level >= 50 ? "OK" : v.power === "Electric" ? "Charge" : "Refuel"}</i></li>)}</ul> : <p className="report-missing">No vehicle added.</p>}
              <div className="report-kv"><span>Seats for everyone</span><b className={a.seats >= a.seatsNeeded ? "safe-text" : "warn-text"}>{a.seats} seats for {a.seatsNeeded} people and pets</b></div>
            </div>
            <div className="report-box">
              <h3><Icon name="check" size={16}/> Before you leave</h3>
              <ul className="report-checklist">{beforeYouLeave.map((t) => <li key={t}>{t}</li>)}</ul>
            </div>
            <div className="report-box report-box-wide" id="where-supplies">
              <h3><Icon name="box" size={16}/> Where supplies are</h3>
              {byLocation.size ? <ul className="report-list">{[...byLocation].map(([where, items]) => <li key={where}><b translate={where === NO_LOCATION ? undefined : "no"}>{where}</b><span>{items.join(", ")}</span></li>)}</ul> : <p className="report-missing">No supplies recorded yet.</p>}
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
              {firesError ? <p className="report-missing">{firesError === OFFLINE ? "Live fire detections: unavailable offline." : "Live fire detections are unavailable."}</p>
                : !retrievedAt || !at ? <p className="report-note">Loading live detections…</p>
                : <>
                  <p className="report-big">{nearbyCount ? `${plural(nearbyCount, "fire detection")} within ${NEARBY_MILES} miles` : `No fire detections within ${NEARBY_MILES} miles`}</p>
                  <p className="report-note">{nearest ? `Nearest: ${Math.round(nearest.miles)} mi ${directionTo(at, [nearest.f.latitude, nearest.f.longitude])}${nearest.f.nearest ? ` near ${nearest.f.nearest.name}` : ""}. ` : "No detections in California. "}NASA FIRMS satellite data from the last 24 hours, retrieved {timeAgo(retrievedAt)}{home.approximate ? `, measured from the center of ${profile.location.city || countyLabel(profile)}` : ""}. Conditions change quickly; check official sources.</p>
                </>}
            </div>
          </div>
        </ReportSection>

        {firstPlan && <ReportSection kicker="TURN-BY-TURN" title={`Directions: ${firstPlan.name}`} className="report-directions">
          <p className="report-note">From <span translate="no">{profile.evacuation.home?.label}</span> to <span translate="no">{firstPlan.destination!.label}</span>. Saved {formatSavedAt(firstPlan.savedAt!)}. Routes don't know about closures; follow officials' directions.</p>
          <div className="directions-grid"><DirectionsList title="Primary route" route={fromSavedRoute(firstPlan.primary!)} tone="primary"/><DirectionsList title="Backup route" route={firstPlan.backup ? fromSavedRoute(firstPlan.backup) : null} tone="backup"/></div>
        </ReportSection>}

        <ReportSection kicker="OFFICIAL SOURCES" title="Alerts, orders, and shelters">
          <ul className="report-links">
            <li><b>Emergency alerts:</b> sign up for your county's alerts at <a href="https://calalerts.org/" target="_blank" rel="noreferrer">calalerts.org</a></li>
            {OFFICIAL_LINKS.map(([title, copy, href]) => <li key={href}><b>{title}:</b> {copy} <a href={href} target="_blank" rel="noreferrer">{href.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "")}</a></li>)}
          </ul>
        </ReportSection>

        <footer className="report-footer">Generated by ReadyCA on {generated.toLocaleString(activeLocale, { dateStyle: "long", timeStyle: "short" })} from your household profile. Fire history: CAL FIRE incident records{fireHistory?.period ? ` ${fireHistory.period}` : ""}. Live detections: NASA FIRMS. Routes: OpenStreetMap contributors via OSRM. This plan supports, and never replaces, instructions from emergency officials.</footer>
      </div>
    </article>
  </div>;
}

// ---- shared readiness UI ------------------------------------------------------

/** "Oct 24" (adds the year when it isn't this year). */
function formatDate(iso: string) {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return d.toLocaleDateString(activeLocale, { month: "short", day: "numeric", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
}

const CATEGORY_ICON: Record<TaskCategory, IconName> = { Evacuation: "route", Communication: "phone", Household: "users", Supplies: "box", Transportation: "car", Pets: "pet", "Home protection": "shield" };

// What a task's button does: go where the task is done, open the official site that does
// it, or check it off. Automatic tasks can't be checked off by hand; they complete when the
// household profile shows the work is done.
function TaskAction({ task, compact = false, onDone }: { task: TaskState; compact?: boolean; onDone?: (id: string) => void }) {
  const { setTaskDone, go } = useReadiness();
  const { t } = useI18n();
  if (task.done) {
    if (task.auto) return <span className="task-auto-done"><Icon name="check" size={14}/> {t(compact ? "Done" : "Done automatically")}</span>;
    return <button type="button" className="text-button task-undo" onClick={() => setTaskDone(task.id, false)}>{t("Undo")}</button>;
  }
  const label = task.page === "Preparedness Report" ? t("Open report") : task.page ? t(`Go to ${task.page === "My Household" ? "household" : task.page.toLowerCase()}`) : "";
  return <div className="task-actions">
    {task.link && <a className="btn btn-secondary" href={task.link.href} target="_blank" rel="noreferrer"><span>{t(task.link.label)}</span><Icon name="external" size={14}/></a>}
    {task.auto
      ? task.page && <Button variant="secondary" onClick={() => go(task.page!)}>{label} <Icon name="arrow"/></Button>
      : <>{task.page && !compact && <Button variant="ghost" onClick={() => go(task.page!)}>{label}</Button>}<Button onClick={() => { setTaskDone(task.id, true); onDone?.(task.id); }}><Icon name="check" size={15}/> Mark done</Button></>}
  </div>;
}

/** Progress bar toward the next score band, with the band thresholds marked. */
function BandMeter({ score }: { score: number }) {
  const { t } = useI18n();
  return <div className="band-meter" role="img" aria-label={t("Score {n} of 100", { n: score })}>
    <div className="band-track"><i style={{ width: `${score}%` }}/>{BANDS.slice(1).map((b) => <span key={b.min} style={{ left: `${b.min}%` }} className={score >= b.min ? "reached" : ""}/>)}</div>
    <div className="band-labels">{BANDS.map((b, i) => <small key={b.min} style={{ left: `${b.min}%` }} className={i === 0 ? "first" : ""}><span className="band-full">{t(b.label)}</span><span className="band-short">{t(["Start", "Building", "Good", "Strong"][i])}</span></small>)}</div>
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
  }, [profile.location.county, history, season, activeLocale]);
}

function countdown(season: FireSeason, now = new Date()) {
  const month = (m: number) => new Date(2000, m, 1).toLocaleDateString(activeLocale, { month: "short" });
  const range = `${month(season.start)}–${month(season.end)}`;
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
  if (error) return { state: "error" as const, radius, offline: error === OFFLINE };
  if (loading || !home.place) return { state: home.place || home.loading || loading ? "loading" as const : "no-location" as const, radius };
  const at: [number, number] = [home.place.lat, home.place.lng];
  const ranked = fires.map((f) => ({ f, miles: milesBetween(at, [f.latitude, f.longitude]) })).sort((a, b) => a.miles - b.miles);
  const nearby = ranked.filter((r) => r.miles <= radius);
  const nearest = ranked[0] ?? null;
  return { state: nearby.length ? (nearby[0].miles <= 15 ? "near" as const : "watch" as const) : "clear" as const, radius, nearby: nearby.length, nearest, direction: nearest ? directionTo(at, [nearest.f.latitude, nearest.f.longitude]) : "", retrievedAt, approximate: home.approximate, ranked, at };
}

// Header badge: the live local fire status (it used to always say "MODERATE RISK").
function LocalStatusBadge({ onClick }: { onClick: () => void }) {
  const s = useLocalFireStatus();
  const { t, tn } = useI18n();
  const [tone, label, title] =
    s.state === "near" ? ["orange", t("FIRE NEARBY"), t("Fire detected {miles} mi {dir} of home", { miles: Math.round(s.nearest!.miles), dir: t(s.direction) })]
    : s.state === "watch" ? ["orange", t("FIRE ACTIVITY"), tn(s.nearby!, "{n} fire detection within {radius} mi", "{n} fire detections within {radius} mi", { radius: s.radius })]
    : s.state === "clear" ? ["green", t("NO NEARBY FIRES"), t("No satellite fire detections within {radius} mi in the last 24 hours", { radius: s.radius })]
    : s.state === "error" ? ["gray", t("FIRE DATA OFFLINE"), t("Live fire detections are unavailable right now")]
    : s.state === "no-location" ? ["gray", t("SET LOCATION"), t("Set your location to see nearby fires")]
    : ["gray", t("CHECKING…"), t("Checking live fire detections")];
  return <button type="button" className={`status-badge badge badge-${tone}`} onClick={onClick} title={title} aria-label={t("Local fire status: {status}. Open the wildfire risk map.", { status: title })}><span className="status-dot"/>{label}</button>;
}

// ---- notifications ------------------------------------------------------------

type Notice = { id: string; tone: "critical" | "action" | "info"; icon: IconName; title: string; copy: string; page?: string; /** Replaces the tone's usual heading. */ label?: string };

// Read state is kept per account on this device, so the bell only shows what's new.
const readStore = {
  key: (user: string) => deviceKey("readNotices", user),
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
  const { incidents } = useIncidents();
  const wind = useWindAtHome();
  const zone = useEvacZone();
  const weather = useFireWeather();
  const { t, tn } = useI18n();
  const prefs = profile.preferences;
  const out: Notice[] = [];
  // Fire weather warnings and watches (the dashboard banner has the steps to take).
  if (prefs.fireAlerts && weather.state === "ok") for (const a of weather.alerts.filter((x) => x.level !== "advisory" && (x.group === "fire" || x.group === "wind" || x.group === "emergency")).slice(0, 2))
    out.push({ id: `wx-${a.id}`, tone: a.level === "warning" ? "critical" : "action", icon: a.group === "wind" ? "wind" : "flame", page: "Wildfire Risk#weather", label: "WEATHER ALERT", title: t(a.event), copy: `${alertWhen(a, t)}. ${t(ALERT_ACTIONS[a.group][0])}` });
  // One per zone, status, and county update, so a new order is unread even after a warning was read.
  if (prefs.zoneAlerts) for (const z of zoneAlerts(zone)) out.push({ id: `zone-${z.code}-${z.level}-${z.updated ?? ""}`, tone: "critical", icon: "bell", page: "Evacuation", label: "EVACUATION ZONE", title: zoneTitle(z, t), copy: `${t(ZONE_LEVELS[z.level].copy)} ${t(isOldRecord(z) ? "This is an old record. Confirm on the official page whether it still applies." : "Check the official page for details.")}` });
  const home = "at" in fire ? fire.at : null;
  if (prefs.fireAlerts && home) {
    const close = incidents.map((i) => ({ i, miles: milesBetween(home, [i.lat, i.lng]) })).filter((x) => x.miles <= fire.radius).sort((a, b) => a.miles - b.miles)[0];
    if (close) out.push({ id: `incident-${close.i.id}`, tone: "critical", icon: "flame", page: "Wildfire Risk", title: t("{name}: {miles} mi {dir} of home", { name: close.i.name, miles: Math.round(close.miles), dir: t(directionTo(home, [close.i.lat, close.i.lng])) }), copy: [close.i.acres != null ? t("{n} acres", { n: acresFmt.format(close.i.acres) }) : "", close.i.contained != null ? t("{n}% contained", { n: close.i.contained }) : "", t("Check official evacuation orders.")].filter(Boolean).join(" · ") });
  }
  if (prefs.fireAlerts && (fire.state === "near" || fire.state === "watch")) {
    const near = fire.nearest!.f.nearest ? t(" near {place}", { place: fire.nearest!.f.nearest.name }) : "";
    // The first group is built around the nearest detection, the one this notice is about.
    const windNote = wind.state === "ok" && wind.fires[0]?.effect === "toward" ? ` ${t("Wind is blowing from this fire toward your home.")} ${t(WIND_CAUTION)}` : "";
    out.push({ id: `fire-${todayISO()}-${fire.nearby}`, tone: "critical", icon: "flame", page: "Wildfire Risk", title: t(fire.state === "near" ? "Fire detected near your home" : "Fire activity in your area"), copy: tn(fire.nearby!, "{n} satellite fire detection within {radius} mi; nearest {miles} mi {dir}{near}. Check official orders.", "{n} satellite fire detections within {radius} mi; nearest {miles} mi {dir}{near}. Check official orders.", { radius: fire.radius, miles: Math.round(fire.nearest!.miles), dir: t(fire.direction), near }) + windNote });
  }
  if (prefs.seasonReminders && season.state === "ok") {
    if (season.inSeason) out.push({ id: `season-on-${new Date().getFullYear()}-${season.season.start}`, tone: "action", icon: "clock", page: "Preparedness Plan", title: t("Fire season is under way"), copy: t("Most fires in your county start {range}. Keep go-bags packed and vehicles fueled.", { range: season.range }) });
    else if (season.days <= 60) out.push({ id: `season-${season.readyBy!.getFullYear()}`, tone: "action", icon: "clock", page: "Preparedness Plan", title: tn(season.days, "{n} day until fire season", "{n} days until fire season"), copy: t("Aim to finish your top tasks by {date}.", { date: season.readyBy!.toLocaleDateString(activeLocale, { month: "long", day: "numeric" }) }) });
  }
  const expiring = expiringItems(profile);
  if (prefs.planReminders && expiring.length) {
    const expired = expiring.filter((i) => i.days < 0);
    // New id whenever the list changes, so a newly expiring item shows as unread.
    out.push({ id: `expiry-${expiring.map((i) => `${i.key}:${i.expires}`).join(",")}`, tone: expired.length ? "action" : "info", icon: "clock", page: expiring[0].page, title: expired.length ? tn(expired.length, "{n} item has expired", "{n} items have expired") : tn(expiring.length, "{n} item expires this month", "{n} items expire this month"), copy: expiring.slice(0, 3).map((i) => (i.kind === "medication" ? i.name : t(i.name))).join(", ") + (expiring.length > 3 ? "…" : "") });
  }
  if (prefs.planReminders) for (const task of readiness.next.slice(0, 2)) out.push({ id: `task-${task.id}`, tone: "action", icon: CATEGORY_ICON[task.category], page: "Preparedness Plan", title: t(task.title), copy: `${t(task.why)} ${t("Worth +{n} points.", { n: scoreGain(readiness, task) })}` });
  const h = profile.plan.history;
  const weekAgo = h.filter((x) => Date.parse(x.date) <= Date.now() - 7 * 86_400_000).pop();
  if (weekAgo && readiness.score > weekAgo.score) out.push({ id: `progress-${readiness.score}`, tone: "info", icon: "chart", page: "Progress", title: t("Your readiness is improving"), copy: t("Your score rose from {from} to {to} this week.", { from: weekAgo.score, to: readiness.score }) });
  return out;
}

function NotificationBell({ open, onToggle, userKey }: { open: boolean; onToggle: () => void; userKey: string }) {
  const notices = useNotices();
  const read = useReadIds(userKey);
  const unread = notices.filter((n) => !read.includes(n.id)).length;
  const { t } = useI18n();
  return <button type="button" className={`icon-button notify ${open ? "is-open" : ""}`} aria-expanded={open} aria-label={unread ? t("Notifications, {n} unread", { n: unread }) : t("Notifications")} onClick={onToggle}><Icon name="bell"/>{unread > 0 && <i className="notify-count">{unread > 9 ? "9+" : unread}</i>}</button>;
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
  const { t } = useI18n();
  return <div className="notification-panel" ref={ref} role="dialog" aria-label={t("Notifications")}>
    <div className="panel-head"><div><b>{t("Notifications")}</b><span>{unread.length ? t("{n} new", { n: unread.length }) : t("You're all caught up")}</span></div><div className="panel-head-actions">{unread.length > 0 && <button type="button" className="text-button" onClick={markAll}>{t("Mark all read")}</button>}<button type="button" onClick={onClose} aria-label={t("Close notifications")}><Icon name="close"/></button></div></div>
    {notices.length === 0 ? <div className="panel-empty"><Icon name="check"/><b>{t("Nothing needs your attention")}</b><span>{t("Turn on reminders in Settings to get plan and fire-season nudges.")}</span></div>
      : notices.map((n) => <button type="button" className={`notification ${read.includes(n.id) ? "is-read" : ""}`} key={n.id} onClick={() => open(n)}>
        <span className={`notification-icon ${n.tone}`}><Icon name={n.icon}/></span>
        <div><small>{t(n.label ? n.label : n.tone === "critical" ? "FIRE ACTIVITY" : n.tone === "action" ? "ACTION" : "UPDATE")}</small><b>{n.title}</b><p>{n.copy}</p></div>
        {!read.includes(n.id) && <i className="unread-dot" aria-label={t("Unread")}/>}
      </button>)}
    <button type="button" className="panel-foot text-button" onClick={() => go("Settings")}>{t("Notification settings")}</button>
  </div>;
}

function HelpPanel({ onClose }: { onClose: () => void }) {
  const { go } = useReadiness();
  const ref = useDismiss(onClose);
  const steps: [string, string, string][] = [
    ["My Household", "Add your household", "People, pets, vehicles, contacts, and supplies."],
    ["Evacuation", "Plan two ways out", "Save destinations and routes; print a route sheet."],
    ["Preparedness Plan", "Work through your To do", "Five improvement paths, ranked for your household."],
    ["Preparedness Report", "Print your plan", "The Plan tab is a one-page sheet for your go-bag and fridge."],
  ];
  const { t } = useI18n();
  return <div className="notification-panel help-panel" ref={ref} role="dialog" aria-label={t("Help")}>
    <div className="panel-head"><div><b>{t("Help")}</b><span>{t("Getting the most from ReadyCA")}</span></div><button type="button" onClick={onClose} aria-label={t("Close help")}><Icon name="close"/></button></div>
    <ol className="help-steps">{steps.map(([page, title, copy], i) => <li key={page}><button type="button" onClick={() => go(page)}><span className="help-num">{i + 1}</span><div><b>{t(title)}</b><small>{t(copy)}</small></div><Icon name="chevron" size={14}/></button></li>)}</ol>
    <div className="help-links">
      <button type="button" className="text-button" onClick={() => go("AI Readiness Advisor")}><Icon name="spark" size={14}/> {t("Ask the Readiness Advisor")}</button>
      <button type="button" className="text-button" onClick={() => go("Settings#sources")}><Icon name="book" size={14}/> {t("Where our guidance comes from")}</button>
      <button type="button" className="text-button" onClick={() => go("Settings")}><Icon name="settings" size={14}/> {t("Language, text size, and accessibility")}</button>
    </div>
    <div className="help-emergency"><Icon name="shield" size={16}/><span><b>{t("In an emergency, call 911.")}</b> {t("ReadyCA isn't an alert system.")} <a href="https://calalerts.org/" target="_blank" rel="noreferrer">{t("Sign up for county alerts")}</a>.</span></div>
  </div>;
}

// ---- dashboard ------------------------------------------------------------------

/** Dashboard: supplies and medications that have expired or expire within a month. */
function ExpiryCard() {
  const { profile } = useHousehold();
  const { go } = useReadiness();
  const { t, tn } = useI18n();
  const items = expiringItems(profile);
  if (!items.length) return null;
  const expired = items.filter((i) => i.days < 0).length;
  return <section className={`card expiry-card ${expired ? "has-expired" : ""}`} aria-labelledby="expiry-title">
    <div className="card-heading"><div><span className="kicker">{t("CHECK YOUR SUPPLIES")}</span><h2 id="expiry-title">{expired ? tn(expired, "{n} item has expired", "{n} items have expired") : tn(items.length, "{n} item expires this month", "{n} items expire this month")}</h2></div></div>
    <ul className="expiry-list">{items.slice(0, 5).map((i) => <li key={i.key}>
      <span className={`expiry-chip ${i.days < 0 ? "expired" : "soon"}`}><Icon name="clock" size={11}/>{i.days < 0 ? t("Expired") : i.days === 0 ? t("Today") : tn(i.days, "{n} day", "{n} days")}</span>
      <b translate={i.kind === "medication" ? "no" : undefined}>{i.kind === "medication" ? i.name : t(i.name)}</b><small>{t(i.kind === "medication" ? "Medication" : "Supplies")}</small>
      <button type="button" className="link-button" onClick={() => go(i.page === "Accessibility" ? "Accessibility" : "My Household")}>{t(i.days < 0 ? "Replace" : "Update")}</button>
    </li>)}</ul>
    {items.length > 5 && <p className="live-note">{tn(items.length - 5, "And {n} more.", "And {n} more.")}</p>}
  </section>;
}

function Dashboard({ openScore, guide }: { openScore: () => void; guide?: ReactNode }) {
  const user = useCurrentUser();
  const { profile } = useHousehold();
  const { readiness, score, go } = useReadiness();
  const { t, tn, time, rich } = useI18n();
  const fire = useLocalFireStatus();
  const season = useSeasonCountdown();
  const air = useAirQualityAtHome();
  const plans = savedEvacPlans(profile.evacuation);
  const a = analyzeHousehold(profile);
  const now = new Date();
  // Change over the last 30 days, from the dated score history.
  const monthAgo = profile.plan.history.filter((h) => Date.parse(h.date) <= Date.now() - 30 * 86_400_000).pop();
  const delta = monthAgo ? readiness.score - monthAgo.score : null;
  const top = readiness.next.slice(0, 4);
  const topGain = readiness.next.slice(0, 3).reduce((s, task) => s + scoreGain(readiness, task), 0);
  // "What if": tick tasks to preview the score they'd bring, before doing them.
  const [preview, setPreview] = useState<string[]>([]);
  const picked = top.filter((task) => preview.includes(task.id));
  const projected = Math.min(100, readiness.score + picked.reduce((s, task) => s + scoreGain(readiness, task), 0));
  const togglePreview = (id: string) => setPreview((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const supplies = ALL_RESOURCES.filter((r) => profile.resources[r.name]?.status === "ready").length;
  const longDate = (d: Date) => d.toLocaleDateString(activeLocale, { month: "long", day: "numeric" });

  const fireTile = fire.state === "near" || fire.state === "watch"
    ? { tone: "alert", title: fire.state === "near" ? t("Fire {miles} mi {dir}", { miles: Math.round(fire.nearest!.miles), dir: t(fire.direction) }) : tn(fire.nearby!, "{n} fire detection nearby", "{n} fire detections nearby"), copy: t("Within {radius} mi of home in the last 24 hours. Check official orders.", { radius: fire.radius }) }
    : fire.state === "clear" ? { tone: "ok", title: t("No fires within {radius} mi", { radius: fire.radius }), copy: fire.nearest ? t("Nearest detection {miles} mi {dir}. Updated {ago}.", { miles: Math.round(fire.nearest.miles), dir: t(fire.direction), ago: timeAgo(fire.retrievedAt!, t) }) : t("No satellite detections in California today.") }
    : fire.state === "error" ? { tone: "muted", title: t("Fire data unavailable"), copy: t("Live detections couldn't be loaded. Check official sources.") }
    : fire.state === "no-location" ? { tone: "muted", title: t("Set your location"), copy: t("See live fire detections near your home.") }
    : { tone: "muted", title: t("Checking for fires…"), copy: t("Loading live NASA satellite detections.") };
  const seasonTile = season.state !== "ok"
    ? { tone: "muted", title: t(season.state === "loading" ? "Loading fire season…" : season.state === "no-location" ? "Fire season" : "Fires can start any month"), copy: t(season.state === "no-location" ? "Set your county to see when fires usually start." : season.state === "loading" ? "Reading your county's fire history." : "Too few recorded fires to show a season. Stay ready year-round.") }
    : season.inSeason ? { tone: "alert", title: t("Fire season is under way"), copy: tn(season.days, "Most fires here start {range}. About {n} day remains.", "Most fires here start {range}. About {n} days remain.", { range: season.range }) }
    : { tone: season.days <= 60 ? "alert" : "ok", title: tn(season.days, "{n} day until fire season", "{n} days until fire season"), copy: t("Be ready by {date}. Most fires here start {range}.", { date: longDate(season.readyBy!), range: season.range }) };
  const planTile = plans.length
    ? { tone: "ok", title: tn(plans.length, "{n} evacuation plan saved", "{n} evacuation plans saved"), copy: t(plans[0].backup ? "{miles} mi to {place}, with a backup route." : "{miles} mi to {place}.", { miles: plans[0].primary!.miles, place: plans[0].destination!.label.split(",")[0] }) }
    : { tone: "alert", title: t("No evacuation plan saved"), copy: t("Plan two ways out before you need them.") };
  const airTile = air.state === "ok"
    ? { tone: air.aqi > 100 ? "alert" : "ok", title: t("AQI {n} · {level}", { n: air.aqi, level: t(air.level.label) }), copy: t(air.level.advice) }
    : air.state === "no-location" ? { tone: "muted", title: t("Set your location"), copy: t("See smoke and air quality near home.") }
    : air.state === "error" ? { tone: "muted", title: t("Air quality unavailable"), copy: t("Check AirNow for official readings.") }
    : { tone: "muted", title: t("Checking air quality…"), copy: t("Loading the estimate for your area.") };

  return <div className="dashboard dash-v2">
    <section className="welcome">
      <div><div className="eyebrow">{now.toLocaleDateString(activeLocale, { weekday: "long", month: "long", day: "numeric" }).toUpperCase()}</div>
        <h1>{t("{greeting}, {name}.", { greeting: t(greetingFor(now)), name: user.signedIn ? user.firstName : t("Guest") })}</h1>
        <p>{readiness.next.length ? <>{rich("Your household is {ready}.", { ready: <b>{t("{n}% ready", { n: readiness.score })}</b> })} {top.length >= 3 ? t("Your next three tasks would add about {n} points.", { n: topGain }) : tn(readiness.next.length, "{n} task left.", "{n} tasks left.")}</> : t("Every task in your plan is done. Review it before each fire season.")}</p></div>
      <div className="welcome-actions">{!countyLabel(profile) && <Button variant="secondary" icon="pin" onClick={() => go("Settings")}>{t("Set your location")}</Button>}<Button icon="check" onClick={() => go("Preparedness Plan")}>Open my plan</Button></div>
    </section>
    {guide}
    <FireWeatherBanner/>
    <ExpiryCard/>

    <div className="status-tiles">
      {([["flame", "LOCAL FIRE ACTIVITY", fireTile, "Wildfire Risk"], ["clock", "FIRE SEASON", seasonTile, "Progress"], ["route", "EVACUATION", planTile, "Evacuation"], ["wind", "AIR QUALITY", airTile, "Wildfire Risk"]] as [IconName, string, { tone: string; title: string; copy: string }, string][]).map(([icon, kicker, tile, page]) =>
        <button type="button" key={kicker} className={`card status-tile tone-${tile.tone}`} onClick={() => go(page)}>
          <span className="status-tile-icon"><Icon name={icon}/></span>
          <div><small>{t(kicker)}</small><b>{tile.title}</b><span>{tile.copy}</span></div><Icon name="chevron" size={14}/>
        </button>)}
    </div>

    <section className="card readiness-card focal">
      <ReadinessRing readiness={readiness} score={score} icons={CATEGORY_ICON} action={(task) => <TaskAction task={task} compact/>}/>
      <div className="readiness-foot"><p>{t(readiness.band.meaning)} {readiness.nextLevel?.tasks.length
        ? tn(readiness.nextLevel.tasks.length, "{done} of {total} tasks done; {n} more task to reach {level}.", "{done} of {total} tasks done; {n} more tasks to reach {level}.", { done: readiness.doneCount, total: readiness.applicable.length, level: t(readiness.nextLevel.label).toLowerCase() })
        : t("{done} of {total} tasks done.", { done: readiness.doneCount, total: readiness.applicable.length })}
        {delta != null && <span className={`score-delta ${delta > 0 ? "up" : delta < 0 ? "down" : ""}`}><Icon name="chart" size={14}/> {t("{delta} in the last 30 days", { delta: delta > 0 ? `+${delta}` : delta })}</span>}</p>
        <div className="readiness-actions"><Button variant="secondary" onClick={openScore}>How is this calculated?</Button><Button variant="ghost" onClick={() => go("Progress")}>Track progress <Icon name="arrow"/></Button></div></div>
    </section>

    <div className="lower-grid">
      <section className="card next-card">
        <div className="card-heading"><div><span className="kicker">{t("YOUR NEXT STEPS")}</span><h2>{t(top.length ? "Highest-impact tasks" : "You're all set")}</h2></div>{top.length > 0 && <span className="number-chip">{t("{n} to do", { n: readiness.next.length })}</span>}</div>
        {top.length > 0 && <div className={`what-if-bar ${picked.length ? "on" : ""}`}>
          <div className="wib-track" aria-hidden="true"><i className="now" style={{ width: `${readiness.score}%` }}/><i className="gain" style={{ left: `${readiness.score}%`, width: `${projected - readiness.score}%` }}/></div>
          <p aria-live="polite">{picked.length
            ? rich("Finish {these} and you'd be {score}.", { these: <b>{tn(picked.length, "this task", "these {n} tasks")}</b>, score: <b className="wib-score">{t("{n}% ready", { n: projected })}</b> })
            : t("Tick tasks to see what they'd do for your score.")}</p>
        </div>}
        {top.length ? <ul className="next-list">{top.map((task) => <li key={task.id} className={preview.includes(task.id) ? "previewing" : ""}>
          <button type="button" className="next-icon wib-toggle" aria-pressed={preview.includes(task.id)} aria-label={t("Preview: {task}", { task: t(task.title) })} title={t("Preview what this task adds")} onClick={() => togglePreview(task.id)}><Icon name={preview.includes(task.id) ? "check" : CATEGORY_ICON[task.category]}/></button>
          <div className="next-text"><b>{t(task.title)}</b><small>{t(task.category)} · {time(task.time)} · {t(task.auto ? "Updates automatically" : "You confirm")}</small></div>
          <strong>+{scoreGain(readiness, task)}</strong>
          <TaskAction task={task} compact/>
        </li>)}</ul> : <p className="next-empty"><Icon name="check"/> {t("Every task in your plan is complete. Review your plan before fire season and after any household change.")}</p>}
        <Button variant="ghost" onClick={() => go("Preparedness Plan")}>{t("See full plan ({n} to do)", { n: readiness.next.length })} <Icon name="arrow"/></Button>
      </section>
      <LocalOverview go={go}/>
    </div>
    <section className="card household-card">
        <div className="card-heading"><div><span className="kicker">{t("HOUSEHOLD SNAPSHOT")}</span><h2>{t("Who and what's ready")}</h2></div><span className="updated">{t("Profile {n}% complete", { n: a.completeness })}</span></div>
        {([
          ["users", "People ready", t("{done} of {total}", { done: [profile.owner, ...profile.members].filter((m) => m.planReady).length, total: a.peopleCount }), a.people === 100],
          ["pet", "Pets ready", profile.pets.length ? t("{done} of {total}", { done: profile.pets.filter((p) => petScore(p) === 100).length, total: profile.pets.length }) : t("No pets"), a.pets === 100],
          ["car", "Seats for everyone", profile.vehicles.length ? t("{seats} for {needed}", { seats: a.seats, needed: a.seatsNeeded }) : t("No vehicle"), profile.vehicles.length > 0 && a.seats >= a.seatsNeeded],
          ["phone", "Out-of-area contact", t(profile.contacts.some((c) => c.kind === "Out-of-area contact") ? "Added" : "Missing"), profile.contacts.some((c) => c.kind === "Out-of-area contact")],
          ["box", "Supplies ready", t("{done} of {total}", { done: supplies, total: ALL_RESOURCES.length }), supplies >= ALL_RESOURCES.length * 0.75],
        ] as [IconName, string, string, boolean][]).map(([icon, label, value, ok]) => <button type="button" className="snapshot-row" key={label} onClick={() => go("My Household")}>
          <span className={`snapshot-icon ${ok ? "ok" : "todo"}`}><Icon name={icon} size={16}/></span><span>{t(label)}</span><b className={ok ? "" : "warn-text"}>{value}</b><Icon name="chevron" size={13}/>
        </button>)}
        <Button variant="ghost" onClick={() => go("My Household")}>Manage household <Icon name="arrow"/></Button>
    </section>
  </div>;
}

function ScoreModal({ close }: { close: () => void }) {
  const modal = useModalFocus<HTMLDivElement>();
  const { readiness, score } = useReadiness();
  const { t, tn, time } = useI18n();
  const [weights, setWeights] = useState(false);
  const earned = readiness.applicable.filter((task) => task.done).reduce((s, task) => s + task.points, 0);
  const total = readiness.applicable.reduce((s, task) => s + task.points, 0);
  const skipped = readiness.tasks.length - readiness.applicable.length;
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); }; document.addEventListener("keydown", key); return () => document.removeEventListener("keydown", key); }, [close]);
  const strongest = [...readiness.categories].sort((a, b) => b.pct - a.pct)[0];
  const opportunity = [...readiness.categories].sort((a, b) => (b.points - b.earned) - (a.points - a.earned))[0];
  return <div className="modal-wrap"><div className="scrim" onClick={close}/><div ref={modal} className="modal" role="dialog" aria-modal="true" aria-label={t("How your readiness score is calculated")}>
    <div className="modal-head"><div><span className="kicker">{t("TRANSPARENT SCORING")}</span><h2>{t("How your readiness score is calculated")}</h2><p>{t("Your score is the share of preparedness points you've earned:")} <b>{t("{done} of {total}", { done: earned, total })}</b>.</p></div><button className="icon-button" onClick={close} aria-label={t("Close")}><Icon name="close"/></button></div>
    <div className="score-summary"><ScoreRing score={score} compact/><div><Badge tone={readiness.band.tone}>{t(readiness.band.label).toUpperCase()}</Badge><b>{t("{done} of {total} tasks done", { done: readiness.doneCount, total: readiness.applicable.length })}</b><p>{strongest ? t("Strongest: {a}. Biggest opportunity: {b}.", { a: t(strongest.category).toLowerCase(), b: t(opportunity.category).toLowerCase() }) : ""}</p></div></div>
    <div className="rule-note"><Icon name="shield"/><div><b>{t("Rules-based, not a black box")}</b><span>{t("Each task has a fixed weight. Most update automatically from your household profile; the rest you confirm in your plan.")}{skipped ? ` ${tn(skipped, "{n} task that doesn't apply to your household isn't counted.", "{n} tasks that don't apply to your household aren't counted.")}` : ""}</span></div></div>
    <div className="score-breakdown">{readiness.categories.map((c) => <div className="score-row" key={c.category}><div><b>{t(c.category)}</b><span>{t("{earned} / {points} pts", { earned: c.earned, points: c.points })}</span></div><div className="progress"><i style={{ width: `${c.pct}%` }}/></div></div>)}</div>
    <button className="accordion" onClick={() => setWeights(!weights)} aria-expanded={weights}><span>{t("How are these weights determined?")}</span><Icon name="chevron"/></button>
    {weights && <div className="accordion-copy">{t("Weights follow CAL FIRE \"Ready, Set, Go!\", Cal OES, FEMA, and Ready.gov guidance. Actions that most directly speed a safe evacuation (a saved plan with two routes, alerts, contacts) weigh more than helpful extras. The score is never adjusted by hand.")}</div>}
    {readiness.next.length > 0 && <div className="modal-recs"><h3>{t("The fastest ways to improve your score")}</h3>{readiness.next.slice(0, 3).map((task) => <div className="modal-rec" key={task.id}><div><b>{t(task.title)}</b><span>{time(task.time)} · {t(task.category)} · {task.source}</span></div><strong>+{scoreGain(readiness, task)}</strong><TaskAction task={task} compact/></div>)}</div>}
  </div></div>;
}

// The Preparedness Plan has two parts:
//   To do — five improvement paths ranked for this household (lib/paths.ts), each with
//           personalized reasons and its tasks.
//   Plan  — the household's emergency plan itself (formerly the Preparedness Report).
function PreparednessPlan({ score: shownScore }: { score: number }) {
  const { readiness, score, planTab, setPlanTab } = useReadiness();
  const { profile } = useHousehold();
  const { t, tn, effort, rich } = useI18n();
  const paths = useMemo(() => improvementPaths(profile, readiness), [profile, readiness]);
  const [open, setOpen] = useState<Set<string>>(() => new Set(paths.filter((p) => p.recommended).map((p) => p.id)));
  const [showDone, setShowDone] = useState(false);
  const [quick, setQuick] = useState(false); // only tasks of 10 minutes or less
  const [more, setMore] = useState<Set<string>>(() => new Set()); // paths showing every task, not just the next 3
  // Tasks just checked off stay in view for a moment, marked done, before they tuck away.
  const [recent, setRecent] = useState<Record<string, true>>({});
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((x) => window.clearTimeout(x)), []);
  const celebrate = (id: string) => {
    setRecent((r) => ({ ...r, [id]: true }));
    timers.current.push(window.setTimeout(() => setRecent((r) => { const n = { ...r }; delete n[id]; return n; }), 2600));
  };
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleMore = (id: string) => setMore((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const PREVIEW = 3;
  const notApplicable = readiness.tasks.filter((task) => !task.applicable);
  const nextLevel = readiness.nextLevel;
  const level = nextLevel ? t(nextLevel.label).toLowerCase() : "";
  const levelIds = new Set(nextLevel?.tasks.map((x) => x.id) ?? []);
  const tabs: [PlanTab, string, IconName, string][] = [
    ["todo", t("To do"), "check", readiness.next.length ? t("{n} open", { n: readiness.next.length }) : t("All done")],
    ["plan", t("Plan"), "file", t("Your household's emergency plan")],
  ];

  return <div className="plan-page">
    <PageTitle kicker="YOUR ACTION PLAN" title="Preparedness Plan" copy="What to improve next, and the plan your household will follow in a wildfire."/>
    <div className="plan-tabs" role="tablist" aria-label={t("Preparedness Plan")}>
      {tabs.map(([id, label, icon, sub]) => <button key={id} type="button" role="tab" id={`plan-tab-${id}`} aria-selected={planTab === id} aria-controls={`plan-panel-${id}`} className={planTab === id ? "active" : ""} onClick={() => setPlanTab(id)}>
        <span className="plan-tab-icon"><Icon name={icon} size={17}/></span><span><b>{label}</b><small>{sub}</small></span>
      </button>)}
    </div>

    {planTab === "plan" ? <div role="tabpanel" id="plan-panel-plan" aria-labelledby="plan-tab-plan"><Report score={shownScore} embedded/></div> : <div role="tabpanel" id="plan-panel-todo" aria-labelledby="plan-tab-todo">
      <section className="card plan-summary">
        <ScoreRing score={score} compact/>
        <div className="plan-summary-text">
          <div className="plan-summary-head"><b>{t(readiness.band.label)}</b><span className="level-chip">{t("Level {n} of {total}", { n: readiness.band.level, total: BANDS.length })}</span></div>
          <p className="plan-summary-meaning">{t(readiness.band.meaning)}</p>
          <ul className="plan-summary-facts">
            <li><Icon name="check" size={14}/><span><b>{t("{done} of {total} tasks done", { done: readiness.doneCount, total: readiness.applicable.length })}</b>{readiness.next.length ? t(", {n} to go", { n: readiness.next.length }) : ""}</span></li>
            {nextLevel && nextLevel.tasks.length > 0 && <li><Icon name="arrow" size={14}/><span>{rich("Finish {count} ({effort}) to reach {level}.", { count: <b>{tn(nextLevel.tasks.length, "{n} more task", "{n} more tasks")}</b>, effort: effort(nextLevel.minutes), level: <b>{level}</b> })} {t("They're tagged below.")}</span></li>}
          </ul>
          <BandMeter score={readiness.score}/>
        </div>
        <ul className="plan-legend"><li><span className="task-kind auto"><Icon name="spark" size={12}/></span>{t("Updates from your profile")}</li><li><span className="task-kind manual"><Icon name="check" size={12}/></span>{t("You confirm when done")}</li></ul>
      </section>

      <div className="section-bar">
        <div><h2>{t("Your improvement paths")}</h2><p>{t("Five ways to get safer, ranked for your household. Start with the first.")}</p></div>
        <div className="plan-filters">
          <label className="inline-switch"><input type="checkbox" checked={quick} onChange={(e) => setQuick(e.target.checked)}/><span aria-hidden="true"/>{t("Quick wins only (10 min or less)")}</label>
          <label className="inline-switch"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)}/><span aria-hidden="true"/>{t("Show finished tasks")}</label>
        </div>
      </div>

      <ol className="path-list">{paths.map((p, i) => {
        const isOpen = open.has(p.id);
        const tasks = p.tasks.filter((task) => (showDone || !task.done || recent[task.id]) && (!quick || taskMinutes(task.time) <= 10));
        const shown = more.has(p.id) ? tasks : tasks.slice(0, PREVIEW);
        return <li key={p.id} className={`card path-card status-${p.status} ${p.recommended ? "recommended" : ""} ${isOpen ? "open" : ""}`}>
          <button type="button" className="path-head" aria-expanded={isOpen} aria-controls={`path-${p.id}`} onClick={() => toggle(p.id)}>
            <span className="path-rank">{i + 1}</span>
            <span className="path-icon"><Icon name={p.icon}/></span>
            <span className="path-title"><b>{t(p.title)}</b><small>{t(p.goal)}</small></span>
            <span className="path-progress">
              {p.recommended ? <span className="path-chip start">{t("Start here")}</span> : <span className={`path-chip ${p.status}`}>{t(p.status === "done" ? "Done" : p.status === "in-progress" ? "In progress" : "Not started")}</span>}
              <span className="path-meter"><span className="progress"><i style={{ width: `${p.pct}%` }}/></span><small>{t("{done} of {total} done", { done: p.done, total: p.total })}</small></span>
            </span>
            <Icon name="chevron" size={16}/>
          </button>
          <div className="path-why">{p.reasons.slice(0, isOpen ? 3 : 1).map((r) => <p key={r.text}><Icon name="spark" size={13}/>{t(r.text, r.vars)}</p>)}</div>
          {!isOpen && p.next && <div className="path-next"><span>{t("Next")}</span><b>{t(p.next.title)}</b><em>{t("+{n} pts", { n: scoreGain(readiness, p.next) })}</em><TaskAction task={p.next} compact onDone={celebrate}/></div>}
          {isOpen && <div className="path-tasks" id={`path-${p.id}`}>
            {tasks.length ? shown.map((task) => <PlanTaskRow key={task.id} task={task} levelTag={levelIds.has(task.id) ? level : ""} justDone={!!recent[task.id] && task.done} onDone={celebrate}/>)
              : <p className="path-empty"><Icon name="check" size={15}/>{t(quick && p.done < p.total ? "No quick wins left on this path. Turn off \"Quick wins only\" to see the rest." : "Every task on this path is done.")}</p>}
            {tasks.length > PREVIEW && <button type="button" className="text-button path-more" aria-expanded={more.has(p.id)} onClick={() => toggleMore(p.id)}>{more.has(p.id) ? t("Show fewer") : tn(tasks.length - PREVIEW, "Show {n} more task", "Show {n} more tasks")}</button>}
            {!showDone && p.done > 0 && <button type="button" className="text-button path-done-toggle" onClick={() => setShowDone(true)}>{tn(p.done, "Show {n} finished task", "Show {n} finished tasks")}</button>}
          </div>}
        </li>;
      })}</ol>
      {notApplicable.length > 0 && <p className="plan-na">{t("Not counted for your household: {list}.", { list: notApplicable.map((task) => t(task.title).toLowerCase()).join(t("; ")) })}</p>}
    </div>}
  </div>;
}

/** One task in a path: check, title, why, effort, source, and its action. */
function PlanTaskRow({ task, levelTag, justDone = false, onDone }: { task: TaskState; levelTag: string; justDone?: boolean; onDone?: (id: string) => void }) {
  const { readiness, setTaskDone } = useReadiness();
  const { t, time } = useI18n();
  return <article className={`plan-task ${task.done ? "is-done" : ""} ${justDone ? "just-done" : ""}`}>
    {task.auto ? <span className={`task-check auto ${task.done ? "checked" : ""}`} title={t(task.done ? "Done: detected from your household profile" : "Completes automatically from your household profile")}>{task.done ? <Icon name="check" size={15}/> : <Icon name="spark" size={13}/>}</span>
      : <button type="button" role="checkbox" aria-checked={task.done} aria-label={`${t(task.done ? "Mark not done" : "Mark done")}: ${t(task.title)}`} className={`task-check manual ${task.done ? "checked" : ""}`} onClick={() => { setTaskDone(task.id, !task.done); if (!task.done) onDone?.(task.id); }}>{task.done && <Icon name="check" size={15}/>}</button>}
    <div className="task-body">
      <h3>{t(task.title)}{justDone && <span className="task-cheer" aria-hidden="true"><Icon name="check" size={12}/>{t("Done!")}</span>}{levelTag && !task.done && <span className="level-tag"><Icon name="arrow" size={11}/>{t("Counts toward {level}", { level: levelTag })}</span>}</h3>
      <p>{t(task.why)}</p>
      <div className="meta"><span className="task-points">{t("+{n} pts", { n: scoreGain(readiness, task) })}</span><span><Icon name="clock" size={13}/>{time(task.time)}</span><span>{task.source}</span><span className={`task-kind-label ${task.auto ? "auto" : "manual"}`}>{t(task.auto ? "Automatic" : "You confirm")}</span>{task.done && task.doneAt && <span className="task-done-date"><Icon name="check" size={13}/>{t("Done {date}", { date: formatDate(task.doneAt) })}</span>}</div>
      {/* Products that help finish this task (e.g. gutter guards and a ladder for "Clean dry leaves from your roof and gutters"). */}
      {!task.done && <ShopForNeeds needs={needsForTask(task.id)} label="Shop for this task"/>}
    </div>
    <TaskAction task={task} onDone={onDone}/>
  </article>;
}

// ---- progress tracker ----------------------------------------------------------------

type HistoryPoint = { date: string; score: number };
// Score over time, from the dated history in the household profile. Single series, so no
// legend; band thresholds are drawn as faint reference lines. Hover or focus shows values.
function ScoreHistoryChart({ points }: { points: HistoryPoint[] }) {
  const { t } = useI18n();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  if (points.length < 2) return <div className="chart-empty"><Icon name="chart"/><b>{t("Your history starts today")}</b><span>{t("Come back after completing a few tasks to see your score climb.")}</span></div>;
  const W = 640, H = 230, L = 34, R = 16, T = 14, B = 30;
  const t0 = Date.parse(points[0].date), t1 = Math.max(Date.parse(points[points.length - 1].date), t0 + 86_400_000);
  const x = (d: string) => L + ((Date.parse(d) - t0) / (t1 - t0)) * (W - L - R);
  const y = (s: number) => T + (1 - s / 100) * (H - T - B);
  // A step line: the score holds until the next recorded change.
  const path = points.map((p, i) => i === 0 ? `M${x(p.date)},${y(p.score)}` : `H${x(p.date)}V${y(p.score)}`).join("");
  const area = `${path}V${y(0)}H${x(points[0].date)}Z`;
  const ticks = [points[0], points[Math.floor((points.length - 1) / 2)], points[points.length - 1]].filter((p, i, a) => a.findIndex((q) => q.date === p.date) === i);
  return <figure className="score-chart">
    <figcaption><button type="button" className="text-button" onClick={() => setTable(!table)} aria-pressed={table}>{t(table ? "Show chart" : "Show as table")}</button></figcaption>
    {table ? <table className="history-table"><thead><tr><th scope="col">{t("Date")}</th><th scope="col">{t("Score")}</th></tr></thead><tbody>{[...points].reverse().map((p) => <tr key={p.date}><th scope="row">{formatDate(p.date)}</th><td>{p.score}</td></tr>)}</tbody></table>
      : <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("Readiness score from {from} on {date} to {to} today", { from: points[0].score, date: formatDate(points[0].date), to: points[points.length - 1].score })} onMouseLeave={() => setHover(null)}>
        {[0, 25, 50, 75, 100].map((v) => <g key={v} className="grid"><line x1={L} x2={W - R} y1={y(v)} y2={y(v)}/><text x={L - 6} y={y(v) + 3}>{v}</text></g>)}
        {BANDS.slice(1).map((b) => <g key={b.min} className="band-ref"><line x1={L} x2={W - R} y1={y(b.min)} y2={y(b.min)}/><text x={W - R} y={y(b.min) - 4}>{t(b.label)}</text></g>)}
        <path d={area} className="area"/><path d={path} className="line"/>
        {points.map((p, i) => <g key={p.date}>
          <circle cx={x(p.date)} cy={y(p.score)} r={hover === i ? 6 : 4} className="dot"/>
          <rect x={x(p.date) - 14} y={T} width={28} height={H - T - B} className="hit" tabIndex={0} aria-label={t("{date}: score {n}", { date: formatDate(p.date), n: p.score })} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}/>
        </g>)}
        {ticks.map((p) => <text key={p.date} x={x(p.date)} y={H - 10} className="x-tick" textAnchor="middle">{p === points[points.length - 1] ? t("Today") : formatDate(p.date)}</text>)}
        {hover != null && (() => { const p = points[hover]; const tx = Math.min(Math.max(x(p.date), L + 50), W - R - 50); return <g className="tip" transform={`translate(${tx},${Math.max(y(p.score) - 40, T + 2)})`}><rect x={-50} y={0} width={100} height={30} rx={6}/><text x={0} y={13} textAnchor="middle">{formatDate(p.date)}</text><text x={0} y={25} textAnchor="middle" className="tip-score">{t("Score {n}", { n: p.score })}</text></g>; })()}
      </svg>}
  </figure>;
}

function Progress() {
  const { profile } = useHousehold();
  const { readiness, score, go } = useReadiness();
  const { t, tn, time } = useI18n();
  const season = useSeasonCountdown();
  const [range, setRange] = useState<30 | 90 | 0>(0);
  const today = todayISO();
  const all: HistoryPoint[] = [...profile.plan.history.filter((h) => h.date !== today), { date: today, score: readiness.score }];
  // For a range, start from the score in effect at the range's first day.
  const points = range ? (() => { const from = isoDay(new Date(Date.now() - range * 86_400_000)); const before = all.filter((p) => p.date < from).pop(); return [...(before ? [{ date: from, score: before.score }] : []), ...all.filter((p) => p.date >= from)]; })() : all;
  const monthAgo = all.filter((h) => Date.parse(h.date) <= Date.now() - 30 * 86_400_000).pop();
  const delta = monthAgo ? readiness.score - monthAgo.score : null;
  const activity = readiness.tasks.filter((task) => task.done && task.doneAt).sort((a, b) => b.doneAt!.localeCompare(a.doneAt!));
  const nextLevel = readiness.nextLevel;
  // Tasks to finish before fire season: exactly the ones that reach the next level when that's
  // a manageable list, otherwise the highest-impact few to start with.
  const reachable = nextLevel != null && nextLevel.tasks.length > 0 && nextLevel.tasks.length <= 5;
  const nextBand = reachable ? nextLevel : null;
  const goalTasks: TaskState[] = reachable ? nextLevel.tasks : readiness.next.slice(0, 4);
  const county = countyLabel(profile);
  const reach = nextBand ? t(" to reach {level}", { level: t(nextBand.label).toLowerCase() }) : "";
  return <div className="progress-page">
    <PageTitle kicker="READINESS OVER TIME" title="Your Preparedness Progress" copy="Your real score history, where you're strongest, and what you've finished, all from your household's plan."/>
    <div className="metric-grid kpis">
      <div className="card big-metric"><span>{t("READINESS SCORE")}</span><b>{score}<em>/100</em></b><small>{t(readiness.band.label)}</small></div>
      <div className="card big-metric"><span>{t("LAST 30 DAYS")}</span><b className={delta && delta > 0 ? "safe-text" : ""}>{delta == null ? "—" : delta > 0 ? `+${delta}` : delta}<em>{t("pts")}</em></b><small>{delta == null ? t("Not enough history yet") : monthAgo ? t("From {n} on {date}", { n: monthAgo.score, date: formatDate(monthAgo.date) }) : ""}</small></div>
      <div className="card big-metric"><span>{t("TASKS DONE")}</span><b>{readiness.doneCount}<em>/ {readiness.applicable.length}</em></b><small>{readiness.next.length ? t("{n} to go", { n: readiness.next.length }) : t("All done")}</small></div>
      <div className="card big-metric"><span>{t("NEXT LEVEL")}</span>{nextLevel ? <><b>{nextLevel.tasks.length}<em>{tn(nextLevel.tasks.length, " task", " tasks")}</em></b><small>{t("to {level}", { level: t(nextLevel.label).toLowerCase() })}</small></> : <><b>—</b><small>{t("Top level reached")}</small></>}</div>
    </div>

    <div className="progress-layout">
      <section className="card chart-card">
        <div className="card-heading"><div><span className="kicker">{t("SCORE HISTORY")}</span><h2>{t(delta && delta > 0 ? "Your readiness is trending up" : "Your readiness over time")}</h2></div>
          <div className="segmented small" role="tablist" aria-label={t("Time range")}>{([[30, "30 days"], [90, "90 days"], [0, "All"]] as const).map(([v, l]) => <button key={v} role="tab" aria-selected={range === v} className={range === v ? "active" : ""} onClick={() => setRange(v)}>{t(l)}</button>)}</div></div>
        <ScoreHistoryChart points={points}/>
      </section>
      <section className="card category-card">
        <span className="kicker">{t("BY CATEGORY")}</span><h2>{t("Where you're strongest")}</h2>
        {[...readiness.categories].sort((a, b) => b.pct - a.pct).map((c) => <button type="button" className="category-row" key={c.category} onClick={() => go("Preparedness Plan")}><div><span><Icon name={CATEGORY_ICON[c.category]} size={14}/>{t(c.category)}</span><b>{c.pct}%</b></div><div className="progress"><i style={{ width: `${c.pct}%` }} className={c.pct < 50 ? "low" : ""}/></div><small>{tn(c.total, "{done} of {n} task", "{done} of {n} tasks", { done: c.done })}</small></button>)}
      </section>
    </div>

    <div className="progress-layout lower">
      <section className="card goal-card">
        <span className="kicker">{t("FIRE-SEASON GOAL")}</span>
        {season.state === "ok" ? <>
          <h2>{season.inSeason ? t("Fire season is under way") : tn(season.days, "{n} day to get ready", "{n} days to get ready")}</h2>
          <p>{season.inSeason ? t("Most fires in {county} start {range}. Finish these now:", { county, range: season.range }) : t("Most fires in {county} start {range}. Finish these by {date}{reach}:", { county, range: season.range, date: season.readyBy!.toLocaleDateString(activeLocale, { month: "long", day: "numeric" }), reach })}</p>
        </> : <><h2>{t("Be ready year-round")}</h2><p>{t(season.state === "no-location" ? "Set your county to see when fires usually start there." : season.state === "loading" ? "Loading your county's fire season…" : "Fires can start in any month here. Focus on these:")}</p></>}
        {goalTasks.length ? <ul className="goal-list">{goalTasks.map((task) => <li key={task.id}><span className="next-icon"><Icon name={CATEGORY_ICON[task.category]} size={15}/></span><div><b>{t(task.title)}</b><small>{t("+{n} pts", { n: scoreGain(readiness, task) })} · {time(task.time)}</small></div><TaskAction task={task} compact/></li>)}</ul> : <p className="next-empty"><Icon name="check"/> {t("Every task is done.")}</p>}
      </section>
      <section className="card activity-card">
        <span className="kicker">{t("RECENT ACTIVITY")}</span><h2>{t("What you've finished")}</h2>
        {activity.length ? <ol className="activity-list">{activity.slice(0, 8).map((task) => <li key={task.id}><span className={`activity-dot ${task.auto ? "auto" : ""}`}><Icon name={task.auto ? "spark" : "check"} size={12}/></span><div><b>{t(task.title)}</b><small>{formatDate(task.doneAt!)} · {t(task.category)} · {t(task.auto ? "detected from your profile" : "marked done")}</small></div><strong>+{scoreGain(readiness, task)}</strong></li>)}</ol>
          : <p className="next-empty">{t("Tasks you finish will show up here with the date.")}</p>}
        {activity.length > 8 && <Button variant="ghost" onClick={() => go("Preparedness Plan")}>{t("See all {n} completed tasks", { n: activity.length })} <Icon name="arrow"/></Button>}
      </section>
    </div>
  </div>;
}

// ---- settings ------------------------------------------------------------------------

// ---- accessibility: ability-based evacuation, multi-sensory alerts, medical equipment, medications ----

// Multi-sensory alerts are a per-device setting: what this phone or computer can do (flash,
// vibrate, sound, speak) differs between devices, like the text-size preference below.
type AlertPrefs = { flash: boolean; vibrate: boolean; sound: boolean; tone: "low" | "high"; speak: boolean; repeat: boolean; autoFire: boolean };
const ALERT_PREFS_DEFAULT: AlertPrefs = { flash: true, vibrate: true, sound: true, tone: "low", speak: true, repeat: true, autoFire: false };
const alertPrefStore = {
  get(): AlertPrefs { try { return { ...ALERT_PREFS_DEFAULT, ...JSON.parse(localStorage.getItem(deviceKey("alertPrefs")) ?? "{}") }; } catch { return ALERT_PREFS_DEFAULT; } },
  set(v: AlertPrefs) { try { localStorage.setItem(deviceKey("alertPrefs"), JSON.stringify(v)); } catch { /* storage unavailable */ } window.dispatchEvent(new Event("readyca-alert-prefs")); },
};
function useAlertPrefs(): [AlertPrefs, (v: AlertPrefs) => void] {
  const [v, setV] = useState(alertPrefStore.get);
  useEffect(() => { const sync = () => setV(alertPrefStore.get()); window.addEventListener("readyca-alert-prefs", sync); return () => window.removeEventListener("readyca-alert-prefs", sync); }, []);
  return [v, alertPrefStore.set];
}
// Automatic alerts already shown on this device, so a nearby fire alerts once a day, not on every page load.
const alertedStore = {
  has(id: string) { try { return (JSON.parse(localStorage.getItem(deviceKey("alerted")) ?? "[]") as string[]).includes(id); } catch { return false; } },
  add(id: string) { try { const ids = JSON.parse(localStorage.getItem(deviceKey("alerted")) ?? "[]") as string[]; localStorage.setItem(deviceKey("alerted"), JSON.stringify([...ids, id].slice(-50))); } catch { /* storage unavailable */ } },
};

type SensoryAlert = { title: string; copy: string; test?: boolean; page?: string };
const SENSORY_EVENT = "readyca-sensory-alert";
const raiseSensoryAlert = (alert: SensoryAlert) => window.dispatchEvent(new CustomEvent<SensoryAlert>(SENSORY_EVENT, { detail: alert }));

const canVibrate = () => typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;
let audioCtx: AudioContext | null = null;
// Temporal-three pattern (three half-second beeps), the standard evacuation signal. The 520 Hz
// low-frequency square wave is the tone smoke alarms use for people with hearing loss.
function playAlertTone(tone: AlertPrefs["tone"]): () => void {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return () => {};
    audioCtx ??= new Ctx();
    void audioCtx.resume();
    const ctx = audioCtx, t0 = ctx.currentTime + 0.05;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = tone === "low" ? "square" : "sine";
    osc.frequency.value = tone === "low" ? 520 : 3000;
    gain.gain.setValueAtTime(0, t0);
    for (let i = 0; i < 3; i++) { gain.gain.setValueAtTime(tone === "low" ? 0.12 : 0.08, t0 + i); gain.gain.setValueAtTime(0, t0 + i + 0.5); }
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0); osc.stop(t0 + 3);
    return () => { try { osc.stop(); } catch { /* already stopped */ } };
  } catch { return () => {}; }
}

// Full-screen alert that uses every channel the person turned on: flashing screen (at most once
// a second, well under the three-flashes-per-second seizure threshold), vibration, alarm tone,
// and speech. Repeats until acknowledged. Raised by "Test alert" or by a fire near home.
function SensoryAlertHost() {
  const [prefs] = useAlertPrefs();
  const [alert, setAlert] = useState<SensoryAlert | null>(null);
  const fire = useLocalFireStatus();
  const { go } = useReadiness();
  const ackRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const on = (e: Event) => setAlert((e as CustomEvent<SensoryAlert>).detail);
    window.addEventListener(SENSORY_EVENT, on);
    return () => window.removeEventListener(SENSORY_EVENT, on);
  }, []);
  useEffect(() => {
    if (!prefs.autoFire || fire.state !== "near") return;
    const id = `near-${todayISO()}`;
    if (alertedStore.has(id)) return;
    alertedStore.add(id);
    setAlert({ title: "Fire detected near your home", copy: `A satellite detected fire about ${Math.round(fire.nearest!.miles)} miles ${fire.direction} of home. Check official evacuation orders now. Anyone who needs extra time should leave at the Evacuation Warning.`, page: "Wildfire Risk" });
  }, [prefs.autoFire, fire.state]);
  useEffect(() => {
    if (!alert) return;
    ackRef.current?.focus();
    let stopTone = () => {};
    const run = () => {
      if (prefs.sound) { stopTone(); stopTone = playAlertTone(prefs.tone); }
      if (prefs.vibrate && canVibrate()) navigator.vibrate([500, 250, 500, 250, 500]);
      if (prefs.speak && canSpeak()) {
        // Speak what's on screen, so a translated page is read in the reader's language.
        const text = [document.getElementById("sensory-title")?.textContent, document.getElementById("sensory-copy")?.textContent].filter(Boolean).join(". ");
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text || `${alert.title}. ${alert.copy}`);
        u.lang = document.documentElement.lang || "en"; u.rate = 0.9;
        window.speechSynthesis.speak(u);
      }
    };
    run();
    const timer = prefs.repeat ? window.setInterval(run, 12000) : undefined;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setAlert(null); };
    document.addEventListener("keydown", key);
    return () => { window.clearInterval(timer); stopTone(); if (canVibrate()) navigator.vibrate(0); if (canSpeak()) window.speechSynthesis.cancel(); document.removeEventListener("keydown", key); };
  }, [alert]);
  if (!alert) return null;
  return <div className={`sensory-alert ${prefs.flash ? "flash" : ""}`} role="alertdialog" aria-modal="true" aria-labelledby="sensory-title" aria-describedby="sensory-copy">
    <div className="sensory-box">
      <span className="sensory-icon"><Icon name={alert.test ? "bell" : "flame"} size={40}/></span>
      <small className="sensory-kind">{alert.test ? "TEST ALERT · NOT A REAL EMERGENCY" : "EMERGENCY ALERT"}</small>
      <h2 id="sensory-title">{alert.title}</h2>
      <p id="sensory-copy">{alert.copy}</p>
      <div className="sensory-actions">
        <button ref={ackRef} type="button" className="sensory-ack" onClick={() => setAlert(null)}>I'm aware</button>
        {alert.page && <button type="button" className="sensory-secondary" onClick={() => { setAlert(null); go(alert.page!); }}>Open details</button>}
      </div>
      <small className="sensory-foot">In danger? Call 911, or text 911 if you can't speak or hear.</small>
    </div>
  </div>;
}

type AccessTab = "Overview" | "Evacuation" | "Caregiver" | "Alerts" | "Equipment" | "Medications";
const ACCESS_TABS: [AccessTab, string, IconName][] = [
  ["Overview", "Overview", "grid"], ["Evacuation", "Ability-based evacuation", "route"], ["Caregiver", "Caregiver", "users"], ["Alerts", "Multi-sensory alerts", "bell"],
  ["Equipment", "Medical equipment", "plug"], ["Medications", "Vital medications", "pill"],
];
type AccessCtx = { plan: AccessPlan; people: AccessPerson[]; a: AccessAnalysis; setAccess: (change: (x: AccessPlan) => AccessPlan) => void; setTab: (t: AccessTab) => void };

function useAccessPeople(): AccessPerson[] {
  const user = useCurrentUser();
  const { profile } = useHousehold();
  return [{ id: OWNER_ID, name: user.firstName, supportNeeds: profile.owner.supportNeeds }, ...profile.members.map((m) => ({ id: m.id, name: m.name, supportNeeds: m.supportNeeds }))];
}
/** personName for the page: "(you)" is translated, the name isn't. */
const PersonName = ({ people, id }: { people: AccessPerson[]; id: string }) => { const name = people.find((p) => p.id === id)?.name ?? ""; return <><span translate="no">{name || (id === OWNER_ID ? "You" : "")}</span>{id === OWNER_ID && " (you)"}</>; };
const personName = (people: AccessPerson[], id: string) => (id === OWNER_ID ? `${people[0]?.name ?? "You"} (you)` : people.find((p) => p.id === id)?.name ?? "");
const accessTone = (v: number): "green" | "blue" | "orange" => (v >= 80 ? "green" : v >= 50 ? "blue" : "orange");

function Accessibility({ onSignIn }: { onSignIn: () => void }) {
  const { profile, update } = useHousehold();
  const people = useAccessPeople();
  const plan = profile.access;
  const a = analyzeAccess(plan, people);
  const [tab, setTab] = useState<AccessTab>("Overview");
  useRequestedAccessTab(setTab);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const setAccess = (change: (x: AccessPlan) => AccessPlan) => update((p) => ({ ...p, access: change(p.access) }));
  const ctx: AccessCtx = { plan, people, a, setAccess, setTab };
  const scoreOf: Record<AccessTab, number | null> = { Overview: null, Evacuation: a.evacuation, Caregiver: null, Alerts: a.alerts, Equipment: a.equipment, Medications: a.medications };
  // Arrow keys move between tabs (WAI-ARIA tabs pattern).
  const onTabKey = (e: React.KeyboardEvent, i: number) => {
    const n = ACCESS_TABS.length;
    const next = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    if (next < 0) return;
    e.preventDefault(); setTab(ACCESS_TABS[next][0]); tabRefs.current[next]?.focus();
  };
  return <div className="access-page">
    <div className="no-print">
      <PageTitle kicker="ACCESS & FUNCTIONAL NEEDS" title="Accessibility" copy="Plan an evacuation that fits every ability: who needs more time and help, how each person gets warned, and the medical equipment and medicines that must come along."/>
      <div className="access-tabs" role="tablist" aria-label="Accessibility sections">{ACCESS_TABS.map(([id, label, icon], i) => {
        const score = scoreOf[id];
        return <button key={id} ref={(el) => { tabRefs.current[i] = el; }} id={`access-tab-${id}`} role="tab" aria-selected={tab === id} aria-controls="access-panel" tabIndex={tab === id ? 0 : -1} className={tab === id ? "active" : ""} onClick={() => setTab(id)} onKeyDown={(e) => onTabKey(e, i)}>
          <Icon name={icon} size={16}/><span>{label}</span>{score != null && <b className={`access-tab-score ${accessTone(score)}`}>{score}%</b>}
        </button>;
      })}</div>
    </div>
    <div id="access-panel" role="tabpanel" aria-labelledby={`access-tab-${tab}`}>
      {tab === "Overview" && <AccessOverview {...ctx}/>}
      {tab === "Evacuation" && <AbilityEvacuation {...ctx}/>}
      {tab === "Caregiver" && <CaregiverTab {...ctx}/>}
      {tab === "Alerts" && <SensoryAlerts {...ctx}/>}
      {tab === "Equipment" && <MedicalEquipment {...ctx}/>}
      {tab === "Medications" && <VitalMedications {...ctx}/>}
    </div>
    <div className="no-print access-save"><SaveStatus onSignIn={onSignIn}/></div>
  </div>;
}

function AccessOverview({ a, plan, people, setTab }: AccessCtx) {
  const areas: [AccessTab, string, number, IconName, string][] = [
    ["Evacuation", "Ability-based evacuation", a.evacuation, "route", a.withNeeds.length ? `${plural(a.withNeeds.length, "person")} with access needs planned for` : "No access needs recorded yet"],
    ["Alerts", "Multi-sensory alerts", a.alerts, "bell", `${ALERT_CHANNELS.filter((c) => plan.channels[c.id]).length} of ${ALERT_CHANNELS.length} alert channels set up`],
    ["Equipment", "Medical equipment", a.equipment, "plug", plan.devices.length ? `${plural(plan.devices.length, "device")}, ${plan.devices.filter((d) => d.powered).length} needing power` : "No equipment listed"],
    ["Medications", "Vital medications", a.medications, "pill", plan.medications.length ? `${plural(plan.medications.length, "medication")}, ${plan.medications.filter((m) => m.critical).length} critical` : "No medications listed"],
  ];
  return <div className="access-overview">
    <section className="card access-hero">
      <ScoreRing score={a.overall} compact/>
      <div><span className="kicker">ACCESS READINESS</span><h2>{a.overall >= 80 ? "Your plan covers everyone's needs" : a.overall >= 50 ? "Your plan is taking shape" : "Start with the people who need the most time"}</h2>
        <p>People with disabilities, older adults, and anyone using medical equipment are at greater risk in a wildfire. Cal OES advises leaving at the <b>Evacuation Warning</b> rather than waiting for an order when you need extra time.</p></div>
    </section>
    <div className="access-area-grid">{areas.map(([tab, label, value, icon, detail]) => <button type="button" key={tab} className="card access-area" onClick={() => setTab(tab)}>
      <span className="access-area-icon"><Icon name={icon}/></span>
      <div><b>{label}</b><small>{detail}</small><div className="progress" aria-hidden="true"><i style={{ width: `${value}%` }}/></div></div>
      <strong className={accessTone(value)}>{value}%</strong>
    </button>)}</div>
    <section className="card access-gaps"><div className="card-heading"><div><span className="kicker">NEXT STEPS</span><h3>{a.gaps.length ? `${plural(a.gaps.length, "step")} to close` : "No gaps found"}</h3></div></div>
      {a.gaps.length === 0 ? <div className="all-ready"><Icon name="check"/><div><b>Everything here is in place</b><span>Review equipment every six months and practice the evacuation once a year.</span></div></div>
        : <ol className="access-gap-list">{a.gaps.slice(0, 6).map((g) => <li key={g.title}><button type="button" onClick={() => setTab(g.area)}><Badge tone="blue">{g.area.toUpperCase()}</Badge><div><b>{g.title}</b><span>{g.copy}</span></div><Icon name="chevron" size={14}/></button></li>)}</ol>}
    </section>
    {people.length > 0 && a.withNeeds.length === 0 && <EmptyState icon="access" title="Add access needs for anyone who needs them" copy="Open Ability-based evacuation to note mobility, vision, hearing, cognitive, breathing, or power-dependent needs for each person."/>}
  </div>;
}

function AbilityEvacuation({ plan, people, a, setAccess }: AccessCtx) {
  const { profile } = useHousehold();
  const [selected, setSelected] = useState(() => a.withNeeds[0]?.id ?? people.find((p) => p.supportNeeds.trim())?.id ?? OWNER_ID);
  const person = people.find((p) => p.id === selected) ?? people[0];
  const pa = personAccess(plan, person.id);
  // CHANGE 15: Edits use the deep merge, so changing one caregiver field keeps the others.
  const setPerson = (change: PersonAccessPatch) => setAccess((x) => patchPersonAccess(x, person.id, change));
  const toggleNeed = (n: AbilityNeed) => setPerson({ needs: pa.needs.includes(n) ? pa.needs.filter((x) => x !== n) : [...pa.needs, n] });
  const suggested = suggestNeeds(person.supportNeeds).filter((n) => !pa.needs.includes(n));
  const others = people.filter((p) => p.id !== person.id);
  const customHelper = pa.helper !== "" && !others.some((p) => p.id === pa.helper);
  const [helperOther, setHelperOther] = useState(false);
  useEffect(() => setHelperOther(false), [selected]);
  const steps = [...new Set(pa.needs.flatMap((n) => needInfo(n).steps))];
  const lead = a.leadMinutes(person.id);
  const order = [...people].sort((x, y) => a.leadMinutes(y.id) - a.leadMinutes(x.id)).filter((p) => personAccess(plan, p.id).needs.length);
  const accessibleTransport = profile.vehicles.length === 0 && pa.transport === "household";
  return <div className="access-evac">
    <div className="access-people" role="group" aria-label="Choose a person">{people.map((p) => {
      const n = personAccess(plan, p.id).needs.length;
      return <button type="button" key={p.id} aria-pressed={selected === p.id} className={selected === p.id ? "active" : ""} onClick={() => setSelected(p.id)}>
        <span className="access-avatar">{initials(p.name)}</span><span><b><PersonName people={people} id={p.id}/></b><small>{n ? `${plural(n, "need")} · leave ${a.leadMinutes(p.id)} min earlier` : p.supportNeeds ? "Support needs noted" : "No access needs"}</small></span>
      </button>;
    })}</div>

    <div className="access-split">
      <section className="card access-card">
        <div className="card-heading"><div><span className="kicker">ACCESS NEEDS</span><h3>{personName(people, person.id)}</h3><p>Select everything that applies. Each choice adds steps, time, and the right alerts to the plan.</p></div></div>
        {suggested.length > 0 && <div className="access-suggest"><Icon name="spark" size={15}/><span>From the household profile ("<span translate="no">{person.supportNeeds}</span>"):</span>{suggested.map((n) => <button type="button" key={n} onClick={() => toggleNeed(n)}>+ {needInfo(n).short}</button>)}</div>}
        <div className="need-grid">{NEEDS.map((n) => <button type="button" key={n.id} aria-pressed={pa.needs.includes(n.id)} className={`need-chip ${pa.needs.includes(n.id) ? "on" : ""}`} onClick={() => toggleNeed(n.id)}>
          <span className="need-check">{pa.needs.includes(n.id) && <Icon name="check" size={13}/>}</span>{n.label}
        </button>)}</div>
        {pa.needs.length > 0 && <div className="hh-form access-form">
          <label>How they'll evacuate<select value={pa.transport} onChange={(e) => setPerson({ transport: e.target.value as TransportMode })}><option value="">Choose…</option>{TRANSPORT.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          <label>Helper{helperOther || customHelper
            ? <input value={pa.helper} maxLength={60} placeholder="Name of helper" autoFocus={helperOther} onChange={(e) => setPerson({ helper: e.target.value })}/>
            : <select value={pa.helper} onChange={(e) => { if (e.target.value === "__other") { setHelperOther(true); setPerson({ helper: "" }); } else setPerson({ helper: e.target.value }); }}><option value="">Not assigned</option>{others.map((p) => <option key={p.id} value={p.id}>{personName(people, p.id)}</option>)}<option value="__other">Someone else…</option></select>}</label>
          <label>Backup helper<input value={pa.backupHelper} maxLength={60} placeholder="e.g. Neighbor, caregiver" onChange={(e) => setPerson({ backupHelper: e.target.value })}/></label>
          <fieldset className="hh-wide leave-at"><legend>When to leave</legend>
            <label><input type="radio" name={`leave-${person.id}`} checked={pa.leaveAt === "warning"} onChange={() => setPerson({ leaveAt: "warning" })}/><span><b>At the Evacuation Warning</b> (recommended)</span></label>
            <label><input type="radio" name={`leave-${person.id}`} checked={pa.leaveAt === "order"} onChange={() => setPerson({ leaveAt: "order" })}/><span><b>At the Evacuation Order</b></span></label>
          </fieldset>
          <label className="hh-wide">Allergies and conditions (printed on the medication card)<input value={pa.medicalNotes} maxLength={160} placeholder="e.g. Diabetic. Allergic to penicillin." onChange={(e) => setPerson({ medicalNotes: e.target.value })}/></label>
          <label className="hh-wide">Notes for helpers<input value={pa.notes} maxLength={160} placeholder="e.g. Sleeps downstairs; transfer from left side" onChange={(e) => setPerson({ notes: e.target.value })}/></label>
        </div>}
        {pa.transport === "paratransit" && <p className="settings-note"><Icon name="help" size={14}/> Register ahead: many California counties keep a voluntary list of residents who need evacuation help, and paratransit needs advance notice. Call your county Office of Emergency Services.</p>}
        {accessibleTransport && <p className="settings-note error"><Icon name="car" size={14}/> No vehicles are listed in My Household yet.</p>}
      </section>

      <section className="card access-card access-plan-card">
        <div className="card-heading"><div><span className="kicker">PERSONAL EVACUATION PLAN</span><h3>{pa.needs.length ? `Allow about ${lead} minutes to get out` : "No access needs selected"}</h3><p>{pa.needs.length ? `${pa.leaveAt === "warning" ? "Leave at the Evacuation Warning" : "Plan is to leave at the order; consider the Warning instead"}. ${pa.transport ? TRANSPORT.find(([id]) => id === pa.transport)![1] : "Transport not chosen"}${pa.helper ? `, helped by ${personName(people, pa.helper) || pa.helper}` : ""}.` : "Select needs on the left to build a step-by-step plan."}</p></div></div>
        {pa.needs.length > 0 && <>
          <div className="lead-bar" aria-label={`About ${lead} minutes: ${BASE_MINUTES} base plus extra time for access needs`}>
            <i style={{ width: `${(BASE_MINUTES / lead) * 100}%` }}><span>{BASE_MINUTES} min base</span></i>
            {pa.needs.map((n) => <i key={n} className="extra" style={{ width: `${(needInfo(n).extraMinutes / lead) * 100}%` }} title={`${needInfo(n).short}: +${needInfo(n).extraMinutes} min`}><span>+{needInfo(n).extraMinutes}</span></i>)}
          </div>
          <ol className="access-steps">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
          <div className="settings-inline"><div><b>Practice run</b><small>{pa.practicedAt ? `Last practiced ${formatDay(pa.practicedAt)}` : "Time a practice evacuation, then record it here."}</small></div><Button variant="secondary" icon="check" onClick={() => setPerson({ practicedAt: todayISO() })}>Practiced today</Button></div>
        </>}
      </section>
    </div>

    {order.length > 0 && <section className="card access-card"><div className="card-heading"><div><span className="kicker">HOUSEHOLD SEQUENCE</span><h3>Who to help first</h3><p>When a Warning is issued, start with the people who need the most time.</p></div></div>
      <ol className="access-order">{order.map((p) => { const x = personAccess(plan, p.id); return <li key={p.id}><b><PersonName people={people} id={p.id}/></b><span>{x.needs.map((n) => needInfo(n).short).join(", ")}</span><span>{x.helper ? <>Helper: <span translate="no">{personName(people, x.helper) || x.helper}</span></> : "No helper"}</span><strong>~{a.leadMinutes(p.id)} min</strong></li>; })}</ol>
    </section>}
  </div>;
}

// CHANGE 16: The Caregiver tab. Choose who needs a caregiver, then fill in the card for them.
// It opens on the person most likely to need one: someone with access needs, then an older adult.
function CaregiverTab({ plan, people, a, setAccess }: AccessCtx) {
  const { profile } = useHousehold();
  const [selected, setSelected] = useState(() => a.withNeeds[0]?.id ?? profile.members.find((m) => m.type === "Older adult")?.id ?? OWNER_ID);
  const person = people.find((p) => p.id === selected) ?? people[0];
  return <div className="access-evac">
    <div className="access-people" role="group" aria-label="Choose who needs a caregiver">{people.map((p) => {
      const c = personAccess(plan, p.id).caregiver;
      return <button type="button" key={p.id} aria-pressed={person.id === p.id} className={person.id === p.id ? "active" : ""} onClick={() => setSelected(p.id)}>
        <span className="access-avatar">{initials(p.name)}</span><span><b><PersonName people={people} id={p.id}/></b><small>{c.name.trim() || c.email.trim() ? <>Caregiver: <span translate="no">{c.name.trim() || c.email.trim()}</span></> : "No caregiver yet"}</small></span>
      </button>;
    })}</div>
    {/* The key gives each person a fresh card, so one person's result never shows on another's. */}
    <CaregiverAlerts key={person.id} personId={person.id} personLabel={personName(people, person.id)} caregiver={personAccess(plan, person.id).caregiver} setAccess={setAccess}/>
  </div>;
}

// CHANGE 17: Ask the caregiver-alert Edge Function to email a caregiver. Only the person's id is
// sent; the server looks up the address in the saved profile. Throws with the server's message.
type CaregiverSendResult = { status: "sent" | "already_sent" | "in_progress"; sentAt: string | null; message: string; recipients?: number };
const emailCaregiver = (personId: string) => callCaregiverAlert({ personId });
type CheckinStatus = "leaving" | "safe" | "arrived";
const sendCheckin = (status: CheckinStatus) => callCaregiverAlert({ action: "checkin", status });
async function callCaregiverAlert(body: Record<string, string>): Promise<CaregiverSendResult> {
  if (!supabase) throw new Error("Email isn't available because this site isn't connected to an account service.");
  const { data, error } = await supabase.functions.invoke("caregiver-alert", { body, timeout: 30_000 });
  if (!error) {
    if (!data || typeof data.message !== "string") throw new Error("The email service returned an unexpected response.");
    return data as CaregiverSendResult;
  }
  if (error instanceof FunctionsHttpError) {
    const response = error.context as Response;
    const body = await response.json().catch(() => null);
    if (response.status === 404 && body?.code === "NOT_FOUND") throw new Error("Caregiver email isn't set up yet: the caregiver-alert function hasn't been deployed.");
    throw new Error(body?.error ?? body?.message ?? `The email request failed (HTTP ${response.status}).`);
  }
  throw new Error("Couldn't reach the email service. Check your connection and try again.");
}

// CHANGE 18: The "Caregiver Alerts" card: who the caregiver is, whether they've been emailed,
// and the button that emails them.
function CaregiverAlerts({ personId, personLabel, caregiver, setAccess }: { personId: string; personLabel: string; caregiver: Caregiver; setAccess: AccessCtx["setAccess"] }) {
  const user = useCurrentUser();
  const { profile, saveNow } = useHousehold();
  const [sending, setSending] = useState(false);
  const busy = useRef(false); // blocks a second click before the disabled button is drawn
  const [result, setResult] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const edit = (change: Partial<Caregiver>) => { setResult(null); setAccess((x) => patchPersonAccess(x, personId, { caregiver: change })); };
  const email = caregiver.email.trim();
  const valid = isEmail(email);
  // The status belongs to the address that was emailed, so changing the address resets it.
  const notifiedAt = caregiver.notifiedAt && email && sameEmail(email, caregiver.notifiedEmail) ? caregiver.notifiedAt : null;
  const online = useOnline();
  const { readOnly } = useOffline();
  const { viewing } = useSharing(); // the server reads the signed-in account's own household
  const status = sending ? "Sending…" : notifiedAt ? `Emailed ${new Date(notifiedAt).toLocaleDateString(activeLocale, { month: "short", day: "numeric" })}` : "Not notified yet";

  const send = async () => {
    if (busy.current || !valid || !user.signedIn) return;
    busy.current = true; setSending(true); setResult(null);
    try {
      // Save first and stop if it fails: the server emails the address in the saved profile.
      const saveError = await saveNow();
      if (saveError) throw new Error(`Your latest changes couldn't be saved, so no email was sent. ${saveError}`);
      const sent = await emailCaregiver(personId);
      if (sent.sentAt) setAccess((x) => {
        // Skip if the address (or the account) changed while the request was running.
        if (!sameEmail(personAccess(x, personId).caregiver.email, email)) return x;
        return patchPersonAccess(x, personId, { caregiver: { notifiedAt: sent.sentAt, notifiedEmail: email } });
      });
      setResult({ tone: "ok", text: sent.message });
    } catch (e) {
      setResult({ tone: "error", text: e instanceof Error ? e.message : "The email couldn't be sent. Please try again." });
    } finally { busy.current = false; setSending(false); }
  };

  return <section className="card access-card">
    <div className="card-heading"><div><span className="kicker">CAREGIVER ALERTS</span><h3>Caregiver for <span translate="no">{personLabel}</span></h3><p>Optional. Choose someone to help in an emergency, and let them know by email. The email never includes medical notes, medications, or an address.</p></div></div>
    <div className="hh-form access-form">
      <label>Caregiver name<input value={caregiver.name} maxLength={60} autoComplete="off" placeholder="e.g. Maria Lopez" onChange={(e) => edit({ name: e.target.value })}/></label>
      <label>Relationship<input value={caregiver.relationship} maxLength={60} autoComplete="off" placeholder="e.g. Daughter, neighbor" onChange={(e) => edit({ relationship: e.target.value })}/></label>
      <label className="hh-wide">Caregiver email<input type="email" value={caregiver.email} maxLength={254} autoComplete="off" placeholder="name@example.com" aria-invalid={email !== "" && !valid} onChange={(e) => edit({ email: e.target.value })}/></label>
    </div>
    <div className="settings-inline"><div><b>{status}</b><small>{viewing ? `Only ${viewing.ownerName || "the owner"} can email their caregivers.` : !online || readOnly ? "Emailing a caregiver needs an internet connection." : !user.signedIn ? "Sign in to email a caregiver." : !email ? "Enter an email address to notify them." : !valid ? "Check the email address." : notifiedAt ? "They were told they're the caregiver." : "They'll get a short email saying you chose them."}</small></div>
      <Button icon="bell" disabled={sending || !valid || !user.signedIn || !online || readOnly || !!viewing} onClick={send}>{sending ? "Sending…" : "Email caregiver"}</Button></div>
    {/* CHANGE 38: Opt-in fire alerts for this caregiver, sent by the server's scheduled check. */}
    <div className="access-toggles caregiver-fire">
      <Toggle id={`cg-fire-${personId}`} label="Email them if fire is detected near home" detail={`ReadyCA checks NASA satellite data every 30 minutes. If fire is detected within ${profile.preferences.fireRadiusMiles} mi of home, it emails them, at most once a day, and again if it comes within 15 mi.`} checked={caregiver.fireAlerts} onChange={(v) => edit({ fireAlerts: v })}/>
      {caregiver.fireAlerts && <p className="settings-note">{!user.signedIn ? <><Icon name="help" size={14}/> Sign in to turn this on: alerts are sent from your saved household.</> : !valid ? <><Icon name="help" size={14}/> Add a valid email address above so alerts can reach them.</> : !profile.location.county && !profile.evacuation.home ? <><Icon name="pin" size={14}/> Set your location so ReadyCA knows where home is.</> : <><Icon name="check" size={14}/> On. They'll also get a link to official evacuation orders.</>}</p>}
    </div>
    <div role="status" aria-live="polite">{result && <p className={`settings-note ${result.tone === "error" ? "error" : ""}`}><Icon name={result.tone === "error" ? "close" : "check"} size={14}/> {result.text}</p>}</div>
  </section>;
}

function SensoryAlerts({ plan, people, setAccess }: AccessCtx) {
  const [prefs, setPrefs] = useAlertPrefs();
  const set = (change: Partial<AlertPrefs>) => setPrefs({ ...prefs, ...change });
  const test = () => raiseSensoryAlert({ test: true, title: "This is a test of your ReadyCA alert", copy: "In a real emergency this screen would tell you what is happening and what to do. Press I'm aware to stop the alert." });
  const channelFor: Record<string, [string, IconName]> = { visual: ["Flashing screen & strobe", "spark"], vibration: ["Vibration & bed shaker", "phone"], sound: ["Alarm tone", "bell"], speech: ["Spoken message", "users"], person: ["In-person check", "home"] };
  const withNeeds = people.filter((p) => personAccess(plan, p.id).needs.length);
  return <div className="access-alerts">
    <section className="card access-card">
      <div className="card-heading"><div><span className="kicker">THIS DEVICE</span><h3>Alert style</h3><p>Choose how ReadyCA gets your attention on this device. Use several at once so no one depends on a single sense.</p></div><Button icon="bell" onClick={test}>Test alert</Button></div>
      <div className="access-toggles">
        <Toggle id="al-flash" label="Flashing screen" detail="Flashes red and white once a second, slow enough to be safe for photosensitivity." checked={prefs.flash} onChange={(v) => set({ flash: v })}/>
        <Toggle id="al-vibrate" label="Vibration" detail={canVibrate() ? "Pulses the phone in a repeating pattern." : "This device or browser can't vibrate (common on iPhone and computers)."} checked={prefs.vibrate} onChange={(v) => set({ vibrate: v })}/>
        <Toggle id="al-sound" label="Alarm tone" detail="Three-beep evacuation pattern." checked={prefs.sound} onChange={(v) => set({ sound: v })}/>
        {prefs.sound && <div className="toggle-row"><div><span className="setting-label" id="tone-label">Tone</span><small>Low-frequency tones are easier to hear with age-related hearing loss.</small></div>
          <div className="segmented small" role="radiogroup" aria-labelledby="tone-label">{([["low", "Low 520 Hz"], ["high", "High 3 kHz"]] as const).map(([v, l]) => <button type="button" key={v} role="radio" aria-checked={prefs.tone === v} className={prefs.tone === v ? "active" : ""} onClick={() => set({ tone: v })}>{l}</button>)}</div></div>}
        <Toggle id="al-speak" label="Spoken message" detail={canSpeak() ? "Reads the alert aloud in your app language, for blind and low-vision users." : "Speech isn't available in this browser."} checked={prefs.speak} onChange={(v) => set({ speak: v })}/>
        <Toggle id="al-repeat" label="Repeat until acknowledged" detail="Replays every 12 seconds until someone presses I'm aware." checked={prefs.repeat} onChange={(v) => set({ repeat: v })}/>
        <Toggle id="al-auto" label="Alert me when fire is detected near home" detail="While ReadyCA is open, raise this alert once a day when a satellite detects fire within 15 miles of home." checked={prefs.autoFire} onChange={(v) => set({ autoFire: v })}/>
      </div>
      <p className="settings-note"><Icon name="shield" size={14}/> ReadyCA alerts only work while the app is open. Official alerts below reach you even when it isn't.</p>
    </section>

    {withNeeds.length > 0 && <section className="card access-card"><div className="card-heading"><div><span className="kicker">WHO NEEDS WHAT</span><h3>Alert channels by person</h3><p>Based on each person's access needs. Make sure every listed channel reaches them.</p></div></div>
      <div className="alert-matrix">{withNeeds.map((p) => {
        const channels = [...new Set(personAccess(plan, p.id).needs.flatMap((n) => needInfo(n).alerts))];
        return <div key={p.id} className="alert-row"><b><PersonName people={people} id={p.id}/></b><div>{channels.length ? channels.map((c) => <span key={c} className="alert-chip"><Icon name={channelFor[c][1]} size={13}/>{channelFor[c][0]}</span>) : <span className="alert-chip">Standard alerts</span>}</div></div>;
      })}</div>
    </section>}

    <section className="card access-card"><div className="card-heading"><div><span className="kicker">OFFICIAL ALERTS</span><h3>Alert channels set up</h3><p>Evacuation orders come from your county, not from ReadyCA. Set up several ways to receive them.</p></div></div>
      <ul className="access-checklist">{ALERT_CHANNELS.map((c) => <li key={c.id}>
        <label><input type="checkbox" checked={!!plan.channels[c.id]} onChange={(e) => setAccess((x) => ({ ...x, channels: { ...x.channels, [c.id]: e.target.checked } }))}/><span><b>{c.label}</b><small>{c.detail}</small><em>{c.helps}</em></span></label>
        {c.url && <a className="text-button" href={c.url} target="_blank" rel="noreferrer">Open <Icon name="external" size={13}/></a>}
      </li>)}</ul>
    </section>
  </div>;
}

function DeviceForm({ initial, people, onSave, onCancel }: { initial?: MedicalDevice; people: AccessPerson[]; onSave: (d: MedicalDevice) => void; onCancel: () => void }) {
  const [d, setD] = useState<MedicalDevice>(() => initial ?? { id: newId(), kind: "Oxygen concentrator", name: "", personId: people.find((p) => p.supportNeeds)?.id ?? OWNER_ID, powered: true, backupHours: null, backupPower: "", portable: true, location: "", checkedAt: null });
  const set = (change: Partial<MedicalDevice>) => setD((x) => ({ ...x, ...change }));
  return <form className="hh-form access-form" onSubmit={(e) => { e.preventDefault(); onSave({ ...d, name: tidy(d.name) }); }}>
    <label>Type<select value={d.kind} onChange={(e) => { const info = deviceInfo(e.target.value as DeviceKind); set({ kind: info.kind, powered: info.powered, portable: info.portable }); }}>{DEVICES.map((x) => <option key={x.kind}>{x.kind}</option>)}</select></label>
    <label>Name or model<input value={d.name} maxLength={60} placeholder="Optional" onChange={(e) => set({ name: e.target.value })}/></label>
    <label>Used by<select value={d.personId} onChange={(e) => set({ personId: e.target.value })}>{people.map((p) => <option key={p.id} value={p.id}>{personName(people, p.id)}</option>)}</select></label>
    <label>Kept where<input value={d.location} maxLength={60} placeholder="e.g. Bedroom closet" onChange={(e) => set({ location: e.target.value })}/></label>
    <label className="acc-check"><input type="checkbox" checked={d.powered} onChange={(e) => set({ powered: e.target.checked })}/>Needs electricity</label>
    <label className="acc-check"><input type="checkbox" checked={d.portable} onChange={(e) => set({ portable: e.target.checked })}/>Fits in the evacuation vehicle</label>
    {d.powered && <>
      <label>Hours it runs without grid power<input value={d.backupHours ?? ""} inputMode="numeric" maxLength={4} placeholder="e.g. 8" onChange={(e) => { const n = Number.parseInt(e.target.value.replace(/\D/g, ""), 10); set({ backupHours: Number.isFinite(n) ? n : null }); }}/></label>
      <label>Backup power<input value={d.backupPower} maxLength={80} placeholder="e.g. 2 spare batteries, car charger" onChange={(e) => set({ backupPower: e.target.value })}/></label>
    </>}
    <FormActions onCancel={onCancel} submitLabel={initial ? "Save" : "Add equipment"}/>
  </form>;
}

function MedicalEquipment({ plan, people, a, setAccess }: AccessCtx) {
  const [editing, setEditing] = useState<string | null>(null);
  const save = (d: MedicalDevice) => { setAccess((x) => ({ ...x, devices: x.devices.some((y) => y.id === d.id) ? x.devices.map((y) => (y.id === d.id ? d : y)) : [...x.devices, d] })); setEditing(null); };
  const remove = (id: string) => setAccess((x) => ({ ...x, devices: x.devices.filter((d) => d.id !== id) }));
  const setPower = (change: Partial<AccessPlan["power"]>) => setAccess((x) => ({ ...x, power: { ...x.power, ...change } }));
  const powered = plan.devices.filter((d) => d.powered);
  const shortest = powered.length ? Math.min(...powered.map((d) => d.backupHours ?? 0)) : null;
  return <div className="access-equipment">
    <section className="card access-card">
      <div className="card-heading"><div><span className="kicker">EQUIPMENT INVENTORY</span><h3>{plan.devices.length ? `${plural(plan.devices.length, "device")} to bring` : "List the equipment your household depends on"}</h3><p>Mobility aids, breathing and power-dependent devices, hearing and vision aids. Check each one and its accessories every six months.</p></div><Button onClick={() => setEditing("new")} disabled={editing === "new"}>Add equipment</Button></div>
      {editing === "new" && <div className="access-edit"><DeviceForm people={people} onSave={save} onCancel={() => setEditing(null)}/></div>}
      {plan.devices.length === 0 && editing !== "new" && <EmptyState icon="plug" title="No equipment yet" copy="Add oxygen, CPAP, wheelchairs, hearing aids, insulin pumps, and anything else that must come along."/>}
      <div className="device-grid">{plan.devices.map((d) => {
        if (editing === d.id) return <article key={d.id} className="device-card editing"><DeviceForm initial={d} people={people} onSave={save} onCancel={() => setEditing(null)}/></article>;
        const hours = d.backupHours ?? 0, ok = hours >= BACKUP_TARGET_HOURS, stale = isStale(d.checkedAt);
        return <article key={d.id} className="device-card">
          <div className="device-head"><span className="access-area-icon"><Icon name={d.powered ? "plug" : "access"}/></span><div><b translate={d.name ? "no" : undefined}>{d.name || d.kind}</b><small>{d.name ? `${d.kind} · ` : ""}{personName(people, d.personId) ? <span translate="no">{personName(people, d.personId)}</span> : "Unassigned"}</small></div>
            <div className="device-badges">{d.powered && <Badge tone={ok ? "green" : "orange"}>{ok ? "POWER READY" : "NEEDS POWER"}</Badge>}{!d.portable && <Badge tone="gray">NOT PORTABLE</Badge>}</div></div>
          {d.powered && <div className="runtime"><div className="runtime-label"><span>Backup runtime</span><b>{hours ? `${hours} h` : "Not set"} <small>/ {BACKUP_TARGET_HOURS} h goal</small></b></div><div className="progress" role="meter" aria-valuemin={0} aria-valuemax={BACKUP_TARGET_HOURS} aria-valuenow={Math.min(hours, BACKUP_TARGET_HOURS)} aria-label="Backup runtime"><i className={ok ? "" : "warn"} style={{ width: `${Math.min(100, (hours / BACKUP_TARGET_HOURS) * 100)}%` }}/></div>{d.backupPower && <small translate="no">{d.backupPower}</small>}</div>}
          <p className="device-pack"><Icon name="box" size={13}/><span><b>Pack with it:</b> {deviceInfo(d.kind).pack}</span></p>
          {d.location && <p className="device-pack"><Icon name="pin" size={13}/><span translate="no">{d.location}</span></p>}
          {!d.portable && <p className="device-pack"><Icon name="help" size={13}/><span>Won't fit in your vehicle: plan a portable backup or where to get one.</span></p>}
          <div className="person-actions"><button type="button" onClick={() => save({ ...d, checkedAt: todayISO() })}>{stale ? "Mark checked today" : `✓ Checked ${formatDay(d.checkedAt!)}`}</button><button type="button" onClick={() => setEditing(d.id)}>Edit</button><button type="button" className="danger-link" onClick={() => remove(d.id)}>Remove</button></div>
        </article>;
      })}</div>
    </section>

    <section className="card access-card">
      <div className="card-heading"><div><span className="kicker">POWER SHUTOFF READINESS</span><h3>{shortest == null ? "Backup power" : shortest >= BACKUP_TARGET_HOURS ? "Powered equipment can ride out a 3-day shutoff" : `Shortest backup runtime: ${shortest} hours`}</h3><p>Utilities may cut power during high fire danger (Public Safety Power Shutoffs), sometimes for several days. Equipment score: {a.equipment}%.</p></div></div>
      <div className="access-toggles">
        <Toggle id="pw-baseline" label="Enrolled in Medical Baseline" detail="PG&E, SCE, SDG&E and other California utilities give Medical Baseline customers extra notice and check-ins before a shutoff. Ask your doctor to certify the application." checked={plan.power.medicalBaseline} onChange={(v) => setPower({ medicalBaseline: v })}/>
        <Toggle id="pw-notified" label="Utility contact info is current" detail="So shutoff notices reach a phone that someone answers, by text, call, or TTY." checked={plan.power.utilityNotified} onChange={(v) => setPower({ utilityNotified: v })}/>
        <Toggle id="pw-backup" label="Backup power source ready" detail="Battery power station, generator (run it outdoors only), or vehicle inverter." checked={plan.power.backupSource} onChange={(v) => setPower({ backupSource: v })}/>
        <Toggle id="pw-charging" label="Know where to charge away from home" detail="Utilities open Community Resource Centers during shutoffs; many shelters have charging." checked={plan.power.chargingPlan} onChange={(v) => setPower({ chargingPlan: v })}/>
      </div>
    </section>
  </div>;
}

function MedicationForm({ initial, people, onSave, onCancel }: { initial?: Medication; people: AccessPerson[]; onSave: (m: Medication) => void; onCancel: () => void }) {
  const [m, setM] = useState<Medication>(() => initial ?? { id: newId(), name: "", personId: OWNER_ID, dose: "", schedule: "", daysOnHand: null, refrigerate: false, critical: false, rxNumber: "", pharmacy: "", prescriber: "" });
  const set = (change: Partial<Medication>) => setM((x) => ({ ...x, ...change }));
  return <form className="hh-form access-form" onSubmit={(e) => { e.preventDefault(); if (!tidy(m.name)) return; onSave({ ...m, name: tidy(m.name) }); }}>
    <label>Medication<input value={m.name} required maxLength={60} placeholder="e.g. Insulin glargine" onChange={(e) => set({ name: e.target.value })}/></label>
    <label>For<select value={m.personId} onChange={(e) => set({ personId: e.target.value })}>{people.map((p) => <option key={p.id} value={p.id}>{personName(people, p.id)}</option>)}</select></label>
    <label>Dose<input value={m.dose} maxLength={40} placeholder="e.g. 20 units" onChange={(e) => set({ dose: e.target.value })}/></label>
    <label>When<input value={m.schedule} maxLength={60} placeholder="e.g. Every night at 9 pm" onChange={(e) => set({ schedule: e.target.value })}/></label>
    <label>Days of supply on hand<input value={m.daysOnHand ?? ""} inputMode="numeric" maxLength={3} placeholder="e.g. 10" onChange={(e) => { const n = Number.parseInt(e.target.value.replace(/\D/g, ""), 10); set({ daysOnHand: Number.isFinite(n) ? n : null }); }}/></label>
    <label>Expires<input type="date" value={m.expires ?? ""} onChange={(e) => set({ expires: normalizeExpiry(e.target.value) })}/><small className="field-hint">From the label. You'll get a reminder a month before.</small></label>
    <label>Rx number<input value={m.rxNumber} maxLength={30} placeholder="Optional" onChange={(e) => set({ rxNumber: e.target.value })}/></label>
    <label>Pharmacy<input value={m.pharmacy} maxLength={60} placeholder="Name and phone" onChange={(e) => set({ pharmacy: e.target.value })}/></label>
    <label>Prescriber<input value={m.prescriber} maxLength={60} placeholder="Name and phone" onChange={(e) => set({ prescriber: e.target.value })}/></label>
    <label className="acc-check"><input type="checkbox" checked={m.critical} onChange={(e) => set({ critical: e.target.checked })}/>Critical: missing doses is dangerous</label>
    <label className="acc-check"><input type="checkbox" checked={m.refrigerate} onChange={(e) => set({ refrigerate: e.target.checked })}/>Needs refrigeration</label>
    <FormActions onCancel={onCancel} submitLabel={initial ? "Save" : "Add medication"}/>
  </form>;
}

function VitalMedications({ plan, people, setAccess }: AccessCtx) {
  const [editing, setEditing] = useState<string | null>(null);
  const save = (m: Medication) => { setAccess((x) => ({ ...x, medications: x.medications.some((y) => y.id === m.id) ? x.medications.map((y) => (y.id === m.id ? m : y)) : [...x.medications, m] })); setEditing(null); };
  const remove = (id: string) => setAccess((x) => ({ ...x, medications: x.medications.filter((m) => m.id !== id) }));
  const meds = [...plan.medications].sort((x, y) => Number(y.critical) - Number(x.critical) || (x.daysOnHand ?? 0) - (y.daysOnHand ?? 0));
  const checks = MED_CHECKS.filter(([id]) => id !== "cooler" || plan.medications.some((m) => m.refrigerate));
  const byPerson = people.map((p) => ({ p, meds: plan.medications.filter((m) => m.personId === p.id), access: personAccess(plan, p.id) })).filter((x) => x.meds.length || x.access.medicalNotes);
  const devicesFor = (id: string) => plan.devices.filter((d) => d.personId === id);
  return <div className="access-meds">
    <section className="card access-card no-print">
      <div className="card-heading"><div><span className="kicker">MEDICATION SUPPLY</span><h3>{meds.length ? `${plural(meds.length, "medication")} in the plan` : "List the medicines your household can't go without"}</h3><p>Keep at least {MED_MIN_DAYS} days on hand, and {MED_GOAL_DAYS} days of critical medicines. Pharmacies near a fire may close for days.</p></div>
        <div className="access-head-actions"><Button variant="secondary" icon="file" onClick={() => window.print()} disabled={!byPerson.length}>Print medication card</Button><Button onClick={() => setEditing("new")} disabled={editing === "new"}>Add medication</Button></div></div>
      {editing === "new" && <div className="access-edit"><MedicationForm people={people} onSave={save} onCancel={() => setEditing(null)}/></div>}
      {meds.length === 0 && editing !== "new" && <EmptyState icon="pill" title="No medications yet" copy="Include prescriptions, inhalers, insulin, and over-the-counter medicines taken every day."/>}
      <div className="med-list">{meds.map((m) => {
        if (editing === m.id) return <article key={m.id} className="med-row editing"><MedicationForm initial={m} people={people} onSave={save} onCancel={() => setEditing(null)}/></article>;
        const goal = m.critical ? MED_GOAL_DAYS : MED_MIN_DAYS, days = m.daysOnHand ?? 0, ok = days >= goal;
        return <article key={m.id} className={`med-row ${ok ? "" : "short"}`}>
          <div className="med-main"><b translate="no">{m.name}</b><small translate="no">{[personName(people, m.personId), m.dose, m.schedule].filter(Boolean).join(" · ")}</small>
            <div className="med-badges">{m.critical && <Badge tone="orange">CRITICAL</Badge>}{m.refrigerate && <Badge tone="blue">KEEP COLD</Badge>}{m.expires && (() => { const left = daysUntil(m.expires); return <span className={`expiry-chip ${left < 0 ? "expired" : left <= SOON_DAYS ? "soon" : ""}`}><Icon name="clock" size={11}/>{left < 0 ? "Expired" : left === 0 ? "Expires today" : left <= SOON_DAYS ? `Expires in ${plural(left, "day")}` : `Expires ${formatDay(m.expires)}`}</span>; })()}</div></div>
          <div className="med-supply"><div className="runtime-label"><span>On hand</span><b>{m.daysOnHand == null ? "Not set" : plural(days, "day")} <small>/ {goal}</small></b></div><div className="progress" role="meter" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(days, goal)} aria-label={`${m.name} supply`}><i className={ok ? "" : "warn"} style={{ width: `${Math.min(100, (days / goal) * 100)}%` }}/></div>
            {!ok && <small className="med-warn">Ask about an early refill: {goal - days} more {goal - days === 1 ? "day" : "days"} needed.</small>}</div>
          <div className="person-actions"><button type="button" onClick={() => setEditing(m.id)}>Edit</button><button type="button" className="danger-link" onClick={() => remove(m.id)}>Remove</button></div>
        </article>;
      })}</div>
    </section>

    {plan.medications.length > 0 && <section className="card access-card no-print"><div className="card-heading"><div><span className="kicker">GRAB-AND-GO</span><h3>Medication logistics</h3></div></div>
      <ul className="access-checklist">{checks.map(([id, label, detail]) => <li key={id}><label><input type="checkbox" checked={!!plan.medChecks[id]} onChange={(e) => setAccess((x) => ({ ...x, medChecks: { ...x.medChecks, [id]: e.target.checked } }))}/><span><b>{label}</b><small>{detail}</small></span></label></li>)}</ul>
    </section>}

    {/* Printable vital medication card: one block per person, for the go-bag, wallet, or shelter staff. */}
    <div className="print-only med-print">
      <h1>Vital medication &amp; equipment card</h1>
      <p>Printed {new Date().toLocaleDateString(activeLocale, { month: "long", day: "numeric", year: "numeric" })} from ReadyCA. Show to shelter staff, pharmacists, or emergency responders.</p>
      {byPerson.map(({ p, meds, access }) => <section key={p.id}>
        <h2 translate="no">{p.name}</h2>
        {access.medicalNotes && <p><b>Allergies &amp; conditions:</b> <span translate="no">{access.medicalNotes}</span></p>}
        {access.needs.length > 0 && <p><b>Access needs:</b> {access.needs.map((n) => needInfo(n).label).join("; ")}</p>}
        {meds.length > 0 && <table><thead><tr><th>Medication</th><th>Dose</th><th>When</th><th>Rx #</th><th>Pharmacy</th><th>Prescriber</th></tr></thead>
          <tbody>{meds.map((m) => <tr key={m.id}><td><span translate="no">{m.name}</span>{m.critical ? " (critical)" : ""}{m.refrigerate ? " (refrigerate)" : ""}</td><td translate="no">{m.dose}</td><td translate="no">{m.schedule}</td><td translate="no">{m.rxNumber}</td><td translate="no">{m.pharmacy}</td><td translate="no">{m.prescriber}</td></tr>)}</tbody></table>}
        {devicesFor(p.id).length > 0 && <p><b>Medical equipment:</b> {devicesFor(p.id).map((d) => d.name || d.kind).join("; ")}</p>}
      </section>)}
    </div>
  </div>;
}

// Accessibility preferences apply to this device (stored locally), and take effect by
// toggling classes on <html> (see the a11y-* rules in enhancements.css).
type A11y = { text: "standard" | "large" | "larger"; reduceMotion: boolean; highContrast: boolean };
const A11Y_DEFAULT: A11y = { text: "standard", reduceMotion: false, highContrast: false };
const a11yStore = {
  get(): A11y { try { return { ...A11Y_DEFAULT, ...JSON.parse(localStorage.getItem(deviceKey("a11y")) ?? "{}") }; } catch { return A11Y_DEFAULT; } },
  set(v: A11y) { try { localStorage.setItem(deviceKey("a11y"), JSON.stringify(v)); } catch { /* storage unavailable */ } applyA11y(v); window.dispatchEvent(new Event("readyca-a11y")); },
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
  const { t } = useI18n();
  return <div className="toggle-row"><div><label htmlFor={id}>{t(label)}</label><small>{t(detail)}</small></div><button id={id} type="button" role="switch" aria-checked={checked} className={`switch ${checked ? "on" : ""}`} onClick={() => onChange(!checked)}><span/></button></div>;
}

function SettingsSection({ icon, title, copy, children, id }: { icon: IconName; title: string; copy: string; children: ReactNode; id: string }) {
  const { t } = useI18n();
  return <section className="card settings-section" id={id} aria-labelledby={`${id}-title`}><header><span className="settings-icon"><Icon name={icon}/></span><div><h2 id={`${id}-title`}>{t(title)}</h2><p>{t(copy)}</p></div></header><div className="settings-body">{children}</div></section>;
}

/** Removes personal records after an account is deleted. Display settings stay, like language and theme. */
function clearAccountFromDevice(userId: string) {
  clearDeviceData(userId); // what goes is decided per key in lib/deviceStorage.ts
  clearTranslationCache(); // also in memory
}

function AccountSettings({ onSignIn, onSignOut }: { onSignIn: () => void; onSignOut: () => void }) {
  const user = useCurrentUser();
  const { t } = useI18n();
  const [name, setName] = useState(user.name === FALLBACK_NAME ? "" : user.name);
  const [status, setStatus] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  // Pick up the new value when the name changes (here or in another tab); only clear
  // the status message when a different account signs in, so "Name updated." stays visible.
  useEffect(() => { setName(user.name === FALLBACK_NAME ? "" : user.name); }, [user.name]);
  useEffect(() => { setStatus(null); }, [user.email]);
  const { readOnly } = useOffline();
  if (readOnly) return <SettingsSection id="account" icon="users" title="Account" copy="Your name, sign-in email, and password.">
    <div className="settings-inline"><div><b translate="no">{user.name}</b><small>{t("You're offline. Reconnect to change your name or password.")}</small></div><Button variant="secondary" onClick={onSignOut}>Sign out</Button></div>
  </SettingsSection>;
  if (!user.signedIn) return <SettingsSection id="account" icon="users" title="Account" copy="Sign in to save your household, plans, and progress across devices.">
    <div className="account-guest"><div className="avatar">{user.initials}</div><div><b>{t("You're browsing as a guest")}</b><small>{t("The sample household resets when you leave. Sign in or create an account to keep your own plan.")}</small></div><Button onClick={onSignIn}>Sign in</Button></div>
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
      <div className="account-fields"><label>{t("Display name")}<input value={name} maxLength={60} required placeholder={t("Your name")} onChange={(e) => setName(e.target.value)}/></label><small>{t("Signed in as {email}", { email: user.email ?? "" })}</small>{status && <span className={`auth-message ${status.tone}`}>{t(status.text)}</span>}</div>
      <button className="btn btn-primary" type="submit" disabled={saving || !name.trim() || name.trim() === user.name}><span>{t(saving ? "Saving…" : "Save name")}</span></button>
    </form>
    <div className="settings-divider"/>
    <div className="password-block"><h3>{t("Change password")}</h3><p>{t("Use at least 8 characters. You'll stay signed in on this device.")}</p><NewPasswordForm submitLabel={t("Update password")}/></div>
    <div className="settings-divider"/>
    <div className="settings-inline"><div><b>{t("Sign out")}</b><small>{t("Your plan stays saved to your account.")}</small></div><Button variant="secondary" onClick={onSignOut}>Sign out</Button></div>
  </SettingsSection>;
}

// ---- shared households: banner and Settings section ----
/** Says whose household is on screen when it's someone else's, plus the result of an invite. */
function SharedBanner({ blockedAt, notice, onDismiss }: { blockedAt: number; notice: { tone: "ok" | "error"; text: string } | null; onDismiss: () => void }) {
  const { viewing, open } = useSharing();
  const { t } = useI18n();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!blockedAt) return; setNow(Date.now()); const timer = window.setTimeout(() => setNow(Date.now()), 6000); return () => window.clearTimeout(timer); }, [blockedAt]);
  const blocked = viewing?.role === "viewer" && blockedAt && now - blockedAt < 6000;
  if (!viewing && !notice) return null;
  return <div className="shared-region" role="status" aria-live="polite">
    {notice && <p className={`share-notice ${notice.tone}`}><Icon name={notice.tone === "ok" ? "check" : "close"} size={15}/><span>{t(notice.text)}</span><button type="button" className="text-button" onClick={onDismiss}>{t("Dismiss")}</button></p>}
    {viewing && <section className="shared-banner" aria-label={t("Shared household")}>
      <Icon name="users" size={17}/>
      <div><b>{t("{name}'s household", { name: viewing.ownerName || t("Shared") })}</b><small>{t(viewing.role === "editor" ? "Shared with you. You can view and edit its plan." : "Shared with you. You can view its plan but not change it.")}</small></div>
      <button type="button" className="btn btn-secondary" onClick={() => open(null)}>{t("Back to my household")}</button>
    </section>}
    {blocked && <p className="offline-blocked"><Icon name="close" size={14}/> {t("You can view this household but not change it. Ask its owner for edit access.")}</p>}
  </div>;
}

function SharingSettings({ userId, flash }: { userId?: string; flash: (text: string) => void }) {
  const user = useCurrentUser();
  const { viewing, shared, open, refresh } = useSharing();
  const { readOnly } = useOffline();
  const online = useOnline();
  const { t, tn } = useI18n();
  const [people, setPeople] = useState<HouseholdPerson[] | null>(null);
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<Access>("viewer");
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const usable = user.signedIn && !!supabase && !readOnly && online && !!userId;
  useEffect(() => {
    if (!usable || viewing) return;
    let cancelled = false;
    Promise.all([myHouseholdPeople(), myInvites()]).then(([p, i]) => { if (!cancelled) { rememberPersonal("people", p.flatMap((x) => [x.name, x.email])); setPeople(p); setInvites(i); setError(null); } }, (e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : "Sharing couldn't be loaded."); });
    return () => { cancelled = true; };
  }, [usable, viewing, tick]);
  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true); setError(null);
    try { await fn(); if (done) flash(t(done)); setTick((n) => n + 1); }
    catch (e) { setError(e instanceof Error ? e.message : "Something went wrong. Try again."); }
    finally { setBusy(false); }
  };
  const share = async (code: string) => {
    const link = inviteLink(code);
    try {
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) await navigator.share({ title: "ReadyCA", text: t("Join our household's wildfire plan on ReadyCA."), url: link });
      else { await navigator.clipboard.writeText(link); flash(t("Invite link copied.")); }
    } catch { /* share sheet closed */ }
  };
  const expires = (iso: string) => new Date(iso).toLocaleDateString(activeLocale, { month: "short", day: "numeric" });
  const roleLabel = (r: Access) => t(r === "editor" ? "Can edit" : "Can view");

  let body: ReactNode;
  if (!user.signedIn) body = <p className="live-note">{t("Sign in to share your household's plan with family members.")}</p>;
  else if (!usable) body = <p className="live-note">{t("Sharing needs an internet connection.")}</p>;
  else body = <>
    <div className="share-block">
      <h3>{t("Households you can open")}</h3>
      <ul className="share-list">
        <li className={!viewing ? "current" : ""}><span><b>{t("My household")}</b><small>{t("Yours")}</small></span>{viewing ? <Button variant="secondary" onClick={() => open(null)}>Open</Button> : <span className="share-open">{t("Open now")}</span>}</li>
        {shared.map((h) => <li key={h.ownerId} className={viewing?.ownerId === h.ownerId ? "current" : ""}>
          <span><b>{t("{name}'s household", { name: h.ownerName })}</b><small><span translate="no">{h.ownerEmail}</span>{h.ownerEmail ? " · " : ""}{roleLabel(h.role)}</small></span>
          <span className="share-actions">{viewing?.ownerId === h.ownerId ? <span className="share-open">{t("Open now")}</span> : <Button variant="secondary" onClick={() => open(h)}>Open</Button>}
            <button type="button" className="danger-link" disabled={busy} onClick={() => { if (!window.confirm(t("Leave {name}'s household? You'll need a new invite to see it again.", { name: h.ownerName }))) return; void run(async () => { await removeMembership(h.ownerId, userId!); if (viewing?.ownerId === h.ownerId) open(null); refresh(); }, "You left that household."); }}>{t("Leave")}</button></span>
        </li>)}
      </ul>
      {!shared.length && <p className="live-note">{t("No one has shared a household with you. When someone sends you an invite link, open it while signed in.")}</p>}
    </div>
    {viewing ? <p className="live-note">{t("Switch to your own household to manage who you share it with.")}</p> : <>
      <div className="share-block">
        <h3>{t("Invite someone to your household")}</h3>
        <p className="live-note">{t("They'll see your whole plan, including medical details. Send links only to people you trust. Each link works once and expires in 7 days.")}</p>
        <div className="share-invite">
          <label>{t("Access")}<select value={role} onChange={(e) => setRole(e.target.value as Access)}><option value="viewer">{t("Can view")}</option><option value="editor">{t("Can edit")}</option></select></label>
          <Button icon="users" disabled={busy} onClick={() => run(async () => { const i = await createInvite(role); setFresh(i.code); await share(i.code); })}>Create invite link</Button>
        </div>
        {fresh && <div className="share-link"><input readOnly value={inviteLink(fresh)} aria-label={t("Invite link")} onFocus={(e) => e.currentTarget.select()}/><Button variant="secondary" onClick={() => share(fresh)}>Copy link</Button></div>}
      </div>
      {invites && invites.length > 0 && <div className="share-block"><h3>{t("Open invite links")}</h3>
        <ul className="share-list">{invites.map((i) => <li key={i.code}><span><b>{roleLabel(i.role)}</b><small>{t("Expires {date}", { date: expires(i.expiresAt) })}</small></span>
          <span className="share-actions"><Button variant="secondary" onClick={() => share(i.code)}>Copy link</Button><button type="button" className="danger-link" disabled={busy} onClick={() => run(() => revokeInvite(i.code), "Invite link revoked.")}>{t("Revoke")}</button></span></li>)}</ul></div>}
      <div className="share-block"><h3>{t("People with access")}</h3>
        {people === null && !error ? <p className="live-note">{t("Loading…")}</p>
          : people && people.length ? <ul className="share-list">{people.map((p) => <li key={p.id}><span translate="no"><b>{p.name}</b><small>{p.email}</small></span>
            <span className="share-actions"><select aria-label={t("Access for {name}", { name: p.name })} value={p.role} disabled={busy} onChange={(e) => run(() => setPersonRole(p.id, e.target.value as Access), "Access updated.")}><option value="viewer">{t("Can view")}</option><option value="editor">{t("Can edit")}</option></select>
              <button type="button" className="danger-link" disabled={busy} onClick={() => { if (window.confirm(t("Remove {name}'s access to your household?", { name: p.name }))) void run(() => removeMembership(userId!, p.id), "Access removed."); }}>{t("Remove")}</button></span></li>)}</ul>
          : people && <p className="live-note">{tn(0, "Only you can see your household.", "Only you can see your household.")}</p>}
      </div>
    </>}
    {error && <p className={`settings-note ${error === NOT_SET_UP ? "" : "error"}`} role="alert"><Icon name="close" size={14}/> {t(error)}</p>}
  </>;
  return <SettingsSection id="sharing" icon="users" title="Share your household" copy="Let family members see or help keep your plan up to date, each with their own sign-in.">{body}</SettingsSection>;
}

function Settings({ userId, onSignIn, onSignOut, onDeleteAccount }: { userId?: string; onSignIn: () => void; onSignOut: () => void; onDeleteAccount: (email: string) => Promise<string | null> }) {
  const user = useCurrentUser();
  const { profile, update, saveState } = useHousehold();
  const { readiness, go } = useReadiness();
  const { t, tn, lang, machine } = useI18n();
  const [a11y, setA11y] = useA11y();
  const [notice, setNotice] = useState<string | null>(null);
  const prefs = profile.preferences;
  const setPref = (change: Partial<typeof prefs>) => update((p) => ({ ...p, preferences: { ...p.preferences, ...change } }));
  const flash = (text: string) => { setNotice(text); window.setTimeout(() => setNotice((n) => (n === text ? null : n)), 4000); };

  // Data export: everything ReadyCA stores about the household, as a JSON file.
  const download = async () => {
    // The score summary saved next to the household, and what's kept only on this device.
    const progress = userId ? await loadProgress(userId) : null;
    const data = { exportedAt: new Date().toISOString(), account: user.signedIn ? { name: user.name, email: user.email } : null, readiness: { score: readiness.score, band: readiness.band.label, tasksDone: readiness.tasks.filter((task) => task.done).map((task) => ({ id: task.id, title: task.title, doneAt: task.doneAt })) }, household: profile, savedProgress: progress, thisDevice: exportDeviceData(userId) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `readyca-household-${todayISO()}.json` });
    document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    flash(t("Your data was downloaded."));
  };
  const { viewing } = useSharing();
  const resetPlan = () => {
    if (viewing) { flash(t("Only the household's owner can reset its plan.")); return; }
    if (!window.confirm(t("Reset your Preparedness Plan? Tasks you checked off and your score history will be cleared. Your household details stay."))) return;
    update((p) => ({ ...p, plan: { done: {}, history: [] } }));
    flash(t("Plan progress was reset."));
  };
  const deleteHousehold = () => {
    if (viewing) { flash(t("Only the household's owner can delete its data.")); return; }
    if (!window.confirm(t(user.signedIn ? "Delete all household data saved to your account? This removes members, pets, vehicles, contacts, supplies, evacuation plans, and progress. This can't be undone." : "Delete all household data? This removes members, pets, vehicles, contacts, supplies, evacuation plans, and progress. This can't be undone."))) return;
    update(() => emptyProfile());
    flash(t(user.signedIn ? "Household data deleted from your account." : "Sample household cleared."));
  };
  const [closing, setClosing] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [closeError, setCloseError] = useState<string | null>(null);
  const [closeBusy, setCloseBusy] = useState(false);
  const confirmed = !!user.email && confirmText.trim().toLowerCase() === user.email.toLowerCase();
  const closeAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmed || closeBusy) return;
    setCloseBusy(true); setCloseError(null);
    const error = await onDeleteAccount(confirmText.trim());
    // On success the app has already moved to the home page.
    if (error) { setCloseError(error); setCloseBusy(false); }
  };

  return <div className="settings-page"><PageTitle kicker="ACCOUNT & PREFERENCES" title="Settings" copy="Manage your language, account, location, notifications, accessibility, data, and see where ReadyCA's guidance comes from."/>
    {notice && <div className="settings-toast" role="status"><Icon name="check" size={15}/>{notice}</div>}
    <nav className="settings-jump" aria-label={t("Settings sections")}>{[["language", "Language"], ["account", "Account"], ["location", "Location"], ["notifications", "Notifications"], ["accessibility", "Accessibility"], ["sharing", "Sharing"], ["offline", "Offline plan"], ["privacy", "Data & privacy"], ["sources", "Sources"]].map(([id, label]) => <a key={id} href={`#${id}`} onClick={(e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>{t(label)}</a>)}</nav>

    <SettingsSection id="language" icon="globe" title="Language" copy="Choose the language for ReadyCA's menus, dashboard, and preparedness plan. Saved on this device.">
      <div className="lang-row"><div><span className="setting-label">{t("App language")}</span>{lang !== "en" && <small>{machine === "checking" ? t("Checking automatic translation…")
        : machine === "none" ? t("Automatic translation isn't available in this browser, so some pages, including the AI Readiness Advisor and games, appear in English. Try Google Chrome for full translation.")
        : <>{t("Menus and key safety messages are translated by hand. Everything else, including the AI Readiness Advisor, games, and maps, is translated automatically and may contain errors.")} {t(machine === "device" ? "Translated on this device; your text isn't sent anywhere." : "Translated by Google Cloud Translation.")}</>}</small>}</div><LanguageSelect variant="full"/></div>
    </SettingsSection>

    <AccountSettings onSignIn={onSignIn} onSignOut={onSignOut}/>

    <SharingSettings userId={userId} flash={flash}/>

    <OfflinePlanSettings flash={flash}/>

    <SettingsSection id="location" icon="pin" title="Preparedness location" copy={t("{place}. Your county sets local fire risk and fire-season timing.", { place: locationLong(profile) })}>
      <LocationForm/>
      <div className="settings-inline"><div><b>{t("Household")}</b><small>{tn(1 + profile.members.length, "{n} person", "{n} people")} · {tn(profile.pets.length, "{n} pet", "{n} pets")} · {tn(profile.vehicles.length, "{n} vehicle", "{n} vehicles")}</small></div><Button variant="secondary" onClick={() => go("My Household")}>Manage household</Button></div>
    </SettingsSection>

    <SettingsSection id="notifications" icon="bell" title="Emergency notifications" copy="What appears in the bell menu while you use ReadyCA.">
      <Toggle id="pref-fires" label="Fire detections near home" detail="Alert when NASA satellites detect a fire within your chosen distance." checked={prefs.fireAlerts} onChange={(v) => setPref({ fireAlerts: v })}/>
      {prefs.fireAlerts && <div className="radius-row"><label htmlFor="pref-radius">{t("Alert distance")}</label><select id="pref-radius" value={prefs.fireRadiusMiles} onChange={(e) => setPref({ fireRadiusMiles: Number(e.target.value) })}>{[10, 25, 50, 100].map((m) => <option key={m} value={m}>{t("Within {n} miles", { n: m })}</option>)}</select></div>}
      <Toggle id="pref-zone" label="Evacuation zone alerts" detail="Show a banner and a notification when your zone is listed with a warning or order. Works only while ReadyCA is open." checked={prefs.zoneAlerts} onChange={(v) => setPref({ zoneAlerts: v })}/>
      <Toggle id="pref-plan" label="Plan reminders" detail="Nudges for your highest-impact unfinished tasks." checked={prefs.planReminders} onChange={(v) => setPref({ planReminders: v })}/>
      <Toggle id="pref-season" label="Fire-season reminders" detail="A heads-up two months before your county's fire season." checked={prefs.seasonReminders} onChange={(v) => setPref({ seasonReminders: v })}/>
      <p className="settings-note"><Icon name="shield" size={14}/> {t("ReadyCA doesn't send texts or emergency alerts. For evacuation orders,")} <a href="https://calalerts.org/" target="_blank" rel="noreferrer">{t("sign up for your county's official alerts")}</a>.</p>
    </SettingsSection>

    <SettingsSection id="accessibility" icon="help" title="Accessibility" copy="Saved on this device.">
      <div className="toggle-row"><div><span className="setting-label" id="text-size-label">{t("Text size")}</span><small>{t("Makes text and controls larger throughout the app.")}</small></div>
        <div className="segmented small" role="radiogroup" aria-labelledby="text-size-label">{([["standard", "Standard"], ["large", "Large"], ["larger", "Extra large"]] as const).map(([v, l]) => <button key={v} role="radio" aria-checked={a11y.text === v} className={a11y.text === v ? "active" : ""} onClick={() => setA11y({ ...a11y, text: v })}>{t(l)}</button>)}</div></div>
      <Toggle id="a11y-motion" label="Reduce motion" detail="Turns off animations and smooth scrolling." checked={a11y.reduceMotion} onChange={(v) => setA11y({ ...a11y, reduceMotion: v })}/>
      <Toggle id="a11y-contrast" label="Higher contrast" detail="Darker text and stronger borders." checked={a11y.highContrast} onChange={(v) => setA11y({ ...a11y, highContrast: v })}/>
      <div className="settings-inline"><div><b>{t("Evacuation, alerts, and medical needs")}</b><small>{t("Plan ability-based evacuation, multi-sensory alerts, medical equipment, and medications.")}</small></div><Button variant="secondary" icon="access" onClick={() => go("Accessibility")}>Open Accessibility</Button></div>
    </SettingsSection>

    <SettingsSection id="privacy" icon="shield" title="Data & privacy" copy="What ReadyCA stores and how to take it with you or remove it.">
      <ul className="privacy-list">
        <li><b>{t("Your household plan")}</b> {t(user.signedIn ? "(people, pets, vehicles, contacts, supplies, evacuation plans, and progress) is saved to your account. Database rules let only you read or change it." : "(people, pets, vehicles, contacts, supplies, evacuation plans, and progress) stays in this browser tab while you explore the sample household.")}</li>
        <li><b>{t("Addresses you search")}</b> {t("are sent to OpenStreetMap's address and routing services to find places and routes.")}</li>
        <li><b>{t("Fire detections")}</b> {t("come from NASA FIRMS; your location isn't sent there.")}</li>
        <li><b>{t("Wind and air quality")}</b> {t("come from Open-Meteo, which receives your home's location rounded to about 6 miles.")}</li>
        <li><b>{t("Evacuation zone")}</b> {t("lookups send your county's and Cal OES's map services a rounded area around your home, not its exact position. Cal OES also receives your zone code.")}</li>
        {/* CHANGE 19: Tell people which details leave ReadyCA when they email a caregiver. */}
        <li><b>{t("Caregiver emails")}</b> {t("are sent through Resend only when you press Email caregiver. Resend receives the caregiver's name and email, your name and account email, and the name of the person they're helping.")}</li>
        <li><b>{t("Language, accessibility, and notification read status")}</b> {t("are stored only on this device.")}</li>
      </ul>
      <div className="privacy-actions">
        <div className="settings-inline"><div><b>{t("Download my data")}</b><small>{t("A JSON file of everything ReadyCA has about your household.")}</small></div><Button variant="secondary" icon="download" onClick={download}>Download</Button></div>
        <div className="settings-inline"><div><b>{t("Reset plan progress")}</b><small>{t("Clears checked-off tasks and score history. Household details stay.")}</small></div><Button variant="secondary" onClick={resetPlan}>Reset progress</Button></div>
        <div className="settings-inline danger"><div><b>{t("Delete household data")}</b><small>{t(user.signedIn ? "Removes your household plan from your account. Your sign-in stays active." : "Removes your household plan. Your sign-in stays active.")}</small></div><Button variant="danger" onClick={deleteHousehold}>Delete data</Button></div>
        {user.signedIn && <div className="settings-inline danger"><div><b>{t("Delete my account")}</b><small>{t("Permanently deletes your sign-in and everything saved to your account. Download your data first if you want a copy.")}</small></div>{!closing && <Button variant="danger" onClick={() => { setClosing(true); setConfirmText(""); setCloseError(null); }}>Delete account</Button>}</div>}
        {user.signedIn && closing && <form className="close-account" onSubmit={closeAccount}>
          <p><b>{t("This can't be undone.")}</b> {t("Your household, plans, and progress will be deleted, and caregivers will stop getting fire alerts. Emails already sent can't be recalled.")}</p>
          <label htmlFor="close-confirm">{t("Type your email address, {email}, to confirm", { email: user.email ?? "" })}</label>
          <input id="close-confirm" type="email" autoComplete="off" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} disabled={closeBusy}/>
          {closeError && <p className="place-search-error" role="alert">{t(closeError)}</p>}
          <div className="zone-actions"><button type="submit" className="btn btn-danger" disabled={!confirmed || closeBusy}><span>{t(closeBusy ? "Deleting…" : "Permanently delete my account")}</span></button><button type="button" className="btn btn-secondary" disabled={closeBusy} onClick={() => setClosing(false)}>{t("Cancel")}</button></div>
        </form>}
      </div>
      {saveState === "error" && <p className="settings-note error">{t("Changes couldn't be saved to your account right now.")}</p>}
    </SettingsSection>

    <SourcesSection/>
  </div>;
}

function PageTitle({kicker,title,copy}:{kicker:string;title:string;copy:string}){const{t}=useI18n();return <section className="page-title"><span className="kicker">{t(kicker)}</span><h1>{t(title)}</h1><p>{t(copy)}</p></section>}
/** `personal`: the value is something the household entered, so it stays as written. */
function Info({label,value,personal}:{label:string;value:string;personal?:boolean}){const{t}=useI18n();return <div className="info-row"><span>{t(label)}</span>{personal?<b translate="no">{value}</b>:<b>{t(value)}</b>}</div>}

export default App;
