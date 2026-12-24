import { useSyncExternalStore } from "react";

// "Install ReadyCA": Chrome, Edge, and Android offer an install prompt event; iPhone and iPad
// don't, so Settings shows Safari's Share → Add to Home Screen steps there instead.

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let deferred: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const standalone = () => typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e as InstallPromptEvent; emit(); });
  window.addEventListener("appinstalled", () => { installed = true; deferred = null; emit(); });
}

export type InstallState = "installed" | "available" | "ios" | "unavailable";
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function state(): InstallState {
  if (installed || standalone()) return "installed";
  if (deferred) return "available";
  return isIOS() ? "ios" : "unavailable";
}

export const useInstallState = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, state, () => "unavailable" as InstallState);

/** Shows the browser's install prompt. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  deferred = null; emit(); // each prompt event can be used once
  await e.prompt();
  const { outcome } = await e.userChoice;
  return outcome === "accepted";
}
