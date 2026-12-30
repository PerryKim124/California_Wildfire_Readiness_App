// Day/Night theme and the landing page's fire-effects switch. Both are per-device choices
// (localStorage). The theme follows the system setting until the person picks one; the inline
// script in index.html applies the same rule before first paint, so keep the two in step.

import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { deviceKey } from "./deviceStorage";

export type Theme = "day" | "night";

const THEME_KEY = deviceKey("theme");
const FIRE_KEY = deviceKey("fireEffects");
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* storage unavailable */ } };

const systemDark = typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
const savedTheme = () => { const v = read(THEME_KEY); return v === "day" || v === "night" ? v : null; };

let theme: Theme = savedTheme() ?? (systemDark?.matches ? "night" : "day");
let fire = read(FIRE_KEY) !== "off";

function apply(next: Theme) {
  theme = next;
  document.documentElement.dataset.theme = next;
  notify();
}
if (typeof document !== "undefined") document.documentElement.dataset.theme = theme;
systemDark?.addEventListener("change", (e) => { if (!savedTheme()) apply(e.matches ? "night" : "day"); });

export const useTheme = () => useSyncExternalStore(subscribe, () => theme);
export const useFireEffects = () => useSyncExternalStore(subscribe, () => fire);

export function setFireEffects(on: boolean) {
  fire = on;
  write(FIRE_KEY, on ? "on" : "off");
  notify();
}

const motionQuery = typeof window !== "undefined" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
/** True when the system or the app's own Accessibility setting asks for less motion. */
export const prefersReducedMotion = () => !!motionQuery?.matches || document.documentElement.classList.contains("a11y-reduce-motion");
export const useReducedMotion = () => useSyncExternalStore((l) => {
  motionQuery?.addEventListener("change", l);
  window.addEventListener("readyca-a11y", l);
  return () => { motionQuery?.removeEventListener("change", l); window.removeEventListener("readyca-a11y", l); };
}, prefersReducedMotion);

/** Switch theme; with an origin element, the new theme spreads out from it in a circle. */
export function toggleTheme(origin?: Element | null) {
  const next: Theme = theme === "day" ? "night" : "day";
  write(THEME_KEY, next);
  if (!origin || !document.startViewTransition || prefersReducedMotion()) { apply(next); return; }
  const box = origin.getBoundingClientRect();
  const x = box.left + box.width / 2, y = box.top + box.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const root = document.documentElement;
  root.classList.add("theme-reveal");
  const vt = document.startViewTransition(() => flushSync(() => apply(next)));
  vt.ready.then(() => {
    root.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] }, { duration: 620, easing: "cubic-bezier(.5,0,.2,1)", pseudoElement: "::view-transition-new(root)" });
  }).catch(() => { /* transition skipped; the theme still changed */ });
  vt.finished.finally(() => root.classList.remove("theme-reveal")).catch(() => {});
}
