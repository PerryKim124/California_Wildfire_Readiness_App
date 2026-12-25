// Real URLs for every screen, without a routing library. Pages keep the names the rest of the
// app already uses (e.g. "My Household"); this module maps them to paths, moves between them
// with the View Transitions API, restores scroll, and puts keyboard focus on the new heading.

import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { prefersReducedMotion } from "./theme";

export type Route = {
  path: string;
  entry: "landing" | "auth" | "setup" | "app";
  /** App page name, for entry "app". */
  page?: string;
  planTab?: "todo" | "plan";
  authMode?: "signin" | "signup";
};

const ROUTES: Route[] = [
  { path: "/", entry: "landing" },
  { path: "/signin", entry: "auth", authMode: "signin" },
  { path: "/signup", entry: "auth", authMode: "signup" },
  { path: "/setup", entry: "setup" },
  { path: "/dashboard", entry: "app", page: "Dashboard" },
  { path: "/household", entry: "app", page: "My Household" },
  { path: "/wildfire-risk", entry: "app", page: "Wildfire Risk" },
  { path: "/evacuation", entry: "app", page: "Evacuation" },
  { path: "/accessibility", entry: "app", page: "Accessibility" },
  { path: "/plan", entry: "app", page: "Preparedness Plan", planTab: "todo" },
  { path: "/plan/emergency-plan", entry: "app", page: "Preparedness Plan", planTab: "plan" },
  { path: "/practice", entry: "app", page: "Emergency Decision Game" },
  { path: "/advisor", entry: "app", page: "AI Readiness Advisor" },
  { path: "/progress", entry: "app", page: "Progress" },
  { path: "/settings", entry: "app", page: "Settings" },
  { path: "/leave", entry: "app", page: "Leave Now" },
];
/** Emergency pages are never held behind a transition. */
const INSTANT = new Set(["/wildfire-risk", "/evacuation", "/leave"]);

const BASE = import.meta.env.BASE_URL.startsWith("/") ? import.meta.env.BASE_URL.replace(/\/$/, "") : "";
const pathOf = () => {
  const p = window.location.pathname;
  return (BASE && p.startsWith(BASE) ? p.slice(BASE.length) : p).replace(/\/+$/, "") || "/";
};
const match = (path: string) => ROUTES.find((r) => r.path === path) ?? ROUTES[0];

/** The address to put in a link. */
export const hrefFor = (path: string) => `${BASE}${path}`;
export const pathForPage = (page: string) => (page === "Preparedness Report" ? "/plan/emergency-plan" : ROUTES.find((r) => r.page === page)?.path ?? "/dashboard");
/** The app's own root address, for links in emails. */
export const appRoot = () => `${window.location.origin}${BASE}/`;

let current = match(pathOf());
const listeners = new Set<() => void>();
const commit = () => { current = match(pathOf()); listeners.forEach((l) => l()); };
export const useRoute = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => current);
export const currentRoute = () => current;

// ---- scroll memory: one position per history entry, kept for the tab so refresh works too ----
const SCROLL_KEY = "readyca-scroll";
const positions: Record<string, number> = (() => { try { return JSON.parse(sessionStorage.getItem(SCROLL_KEY) ?? "{}"); } catch { return {}; } })();
let entryKey: string = (history.state?.key as string | undefined) ?? "first";
const rememberScroll = () => {
  positions[entryKey] = window.scrollY;
  try { sessionStorage.setItem(SCROLL_KEY, JSON.stringify(positions)); } catch { /* storage unavailable */ }
};
const jump = (top: number) => window.scrollTo({ top, behavior: "instant" });

function focusHeading() {
  const h = document.querySelector<HTMLElement>("main h1, h1");
  if (!h) return;
  h.tabIndex = -1;
  h.focus({ preventScroll: true });
}

function move(after: () => void, animate: boolean) {
  const update = () => { flushSync(commit); after(); };
  if (!animate || !document.startViewTransition || document.hidden) {
    // Outside a transition this may be called from a React effect, where flushSync isn't allowed.
    commit();
    window.setTimeout(after, 0);
    return;
  }
  const vt = document.startViewTransition(update);
  vt.ready.catch(() => { /* skipped; the page still changed */ });
  vt.finished.catch(() => {});
}

export type NavigateOptions = {
  replace?: boolean;
  /** Element id to scroll to on the new page. */
  section?: string;
  /** Same-screen change (e.g. a tab): keep scroll and focus where they are. */
  quiet?: boolean;
};

export function navigate(path: string, { replace = false, section, quiet = false }: NavigateOptions = {}) {
  const smooth: ScrollBehavior = prefersReducedMotion() ? "auto" : "smooth";
  const reveal = () => document.getElementById(section!)?.scrollIntoView({ behavior: smooth, block: "start" });
  // Compare with the address bar, not `current`: a transition may still be about to commit.
  if (path === pathOf() && !window.location.hash) {
    commit();
    if (section) reveal(); else if (!quiet) window.scrollTo({ top: 0, behavior: smooth });
    return;
  }
  rememberScroll();
  if (!replace) entryKey = Math.random().toString(36).slice(2);
  history[replace ? "replaceState" : "pushState"]({ key: entryKey }, "", hrefFor(path));
  move(() => {
    if (quiet) return;
    jump(0);
    focusHeading();
    if (section) window.setTimeout(reveal, 80);
  }, !quiet && !INSTANT.has(path));
}

if (typeof window !== "undefined") {
  history.scrollRestoration = "manual";
  if (!history.state?.key) history.replaceState({ ...history.state, key: entryKey }, "");
  window.addEventListener("pagehide", rememberScroll);
  window.addEventListener("popstate", (e) => {
    const samePage = match(pathOf()) === current;
    positions[entryKey] = window.scrollY;
    entryKey = (history.state?.key as string | undefined) ?? "first";
    if (samePage) return; // in-page anchors
    move(() => { jump(positions[entryKey] ?? 0); focusHeading(); }, !e.hasUAVisualTransition && !INSTANT.has(pathOf()));
  });
}

/** Put the page back where it was after a refresh, once its content has height. */
export function restoreScroll() {
  const top = positions[entryKey];
  if (!top) return;
  requestAnimationFrame(() => requestAnimationFrame(() => jump(top)));
}
