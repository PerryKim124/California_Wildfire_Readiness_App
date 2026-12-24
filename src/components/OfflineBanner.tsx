import { useEffect, useState } from "react";
import Button from "./Button";
import Icon from "./Icon";
import { activeLocale, useI18n } from "../lib/i18n";
import { useHousehold } from "../lib/household";
import { useCurrentUser } from "../lib/currentUser";
import { useOnline } from "../lib/network";
import { promptInstall, useInstallState } from "../lib/install";
import { removeOfflinePlan, setOfflineStorageEnabled, useOffline, useOfflinePlanInfo } from "../lib/offlinePlan";

const savedOn = (iso: string) => new Date(iso).toLocaleString(activeLocale, { month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

// ---- opening an Accessibility tab from elsewhere (the offline shortcuts) ------------------
type AccessTabRequest = "Medications" | "Equipment";
let requestedTab: AccessTabRequest | null = null;
export function requestAccessTab(tab: AccessTabRequest) { requestedTab = tab; window.dispatchEvent(new Event("readyca-access-tab")); }
/** Calls `open` with a tab someone asked for (now, or before the page mounted). */
export function useRequestedAccessTab(open: (tab: AccessTabRequest) => void) {
  useEffect(() => {
    const take = () => { if (requestedTab) { open(requestedTab); requestedTab = null; } };
    take();
    window.addEventListener("readyca-access-tab", take);
    return () => window.removeEventListener("readyca-access-tab", take);
  }, []);
}

/**
 * Shown above every app page while offline. With the device copy: when it was saved, shortcuts to
 * what matters in an evacuation, and why changes are refused. While editing a live plan: whether
 * changes are waiting to be saved. Announced to screen readers.
 */
export default function OfflineBanner({ blockedAt, go }: { blockedAt: number; go: (page: string) => void }) {
  const { t } = useI18n();
  const online = useOnline();
  const { readOnly, savedAt } = useOffline();
  const { saveState } = useHousehold();
  const [showBlocked, setShowBlocked] = useState(false);
  useEffect(() => {
    if (!blockedAt) return;
    setShowBlocked(true);
    const timer = window.setTimeout(() => setShowBlocked(false), 6000);
    return () => window.clearTimeout(timer);
  }, [blockedAt]);
  const visible = readOnly || !online || saveState === "offline";
  const links: [string, string, () => void][] = [
    ["route", "Evacuation routes", () => go("Evacuation")],
    ["file", "Emergency plan", () => go("Preparedness Report")],
    ["pill", "Medications", () => { requestAccessTab("Medications"); go("Accessibility"); }],
    ["plug", "Medical equipment", () => { requestAccessTab("Equipment"); go("Accessibility"); }],
    ["box", "Supplies", () => go("Preparedness Report#where-supplies")],
  ];
  return <div className="offline-region no-print" role="status" aria-live="polite">
    {visible && <section className={`offline-banner ${readOnly ? "copy" : ""}`} aria-label={t("Connection status")}>
      <div className="offline-head">
        <span className="offline-icon" aria-hidden="true"><Icon name="shield" size={18}/></span>
        <div>
          <b>{readOnly && savedAt ? t("You're offline. Showing your plan saved on {date}.", { date: savedOn(savedAt) })
            : saveState === "offline" ? t("You're offline. Your latest changes aren't saved yet.")
            : t("You're offline.")}</b>
          <small>{readOnly ? t("You can read everything below. Reconnect to make changes. Live fire, incident, and air quality data are unavailable.")
            : saveState === "offline" ? t("Keep this page open: ReadyCA saves them as soon as you reconnect.")
            : t("Live fire, incident, and air quality data are unavailable until you reconnect.")}</small>
        </div>
      </div>
      {readOnly && <nav className="offline-links" aria-label={t("Your plan offline")}>{links.map(([icon, label, open]) => <button type="button" key={label} onClick={open}><Icon name={icon as "route"} size={15}/><span>{t(label)}</span></button>)}</nav>}
      {readOnly && showBlocked && <p className="offline-blocked"><Icon name="close" size={14}/> {t("You're offline. Reconnect to make changes.")}</p>}
    </section>}
  </div>;
}

/** Settings → Offline plan. */
export function OfflinePlanSettings({ flash }: { flash: (text: string) => void }) {
  const { t } = useI18n();
  const user = useCurrentUser();
  const { readOnly, leaveCopy, saveCopyNow } = useOffline();
  const info = useOfflinePlanInfo();
  const install = useInstallState();
  const hasCopy = !!info.savedAt;
  const remove = () => {
    removeOfflinePlan();
    flash(t("Removed from this device. Your plan is still saved to your account."));
    if (readOnly) leaveCopy();
  };
  const setEnabled = (on: boolean) => {
    setOfflineStorageEnabled(on);
    if (!on) { flash(t("Offline copy turned off and removed from this device.")); if (readOnly) leaveCopy(); return; }
    saveCopyNow();
    flash(t("Offline copy turned on. It updates each time your plan is saved."));
  };
  return <section className="card settings-section" id="offline" aria-labelledby="offline-title">
    <header><span className="settings-icon"><Icon name="download"/></span><div><h2 id="offline-title">{t("Offline plan")}</h2><p>{t("Keep your plan readable on this device with no internet connection, even after closing the app.")}</p></div></header>
    <div className="settings-body">
      <div className="settings-inline"><div><b>{t("Copy on this device")}</b><small>{!user.signedIn ? t("Sign in to keep a copy of your plan on this device. The sample household is never stored.")
        : !info.enabled ? t("Off. Your plan is only on your account.")
        : info.writeFailed ? t("This device's storage is full or blocked, so no copy could be saved.")
        : hasCopy ? t("Last saved {date}.", { date: savedOn(info.savedAt!) })
        : t("No copy yet. One is saved the next time your plan loads or saves.")}</small></div>
        <Button variant="secondary" onClick={remove} disabled={!hasCopy}>Remove from this device</Button></div>
      <div className="toggle-row"><div><label htmlFor="offline-enabled">{t("Keep a copy for offline use")}</label><small>{t("Saved in this browser only. Removing it never deletes your account's data.")}</small></div>
        <button id="offline-enabled" type="button" role="switch" aria-checked={info.enabled} className={`switch ${info.enabled ? "on" : ""}`} onClick={() => setEnabled(!info.enabled)}><span/></button></div>
      <p className="settings-note"><Icon name="shield" size={14}/> {t("This device keeps a copy of your plan, including medical details. Turn this off on shared devices.")}</p>
      <div className="settings-divider"/>
      <div className="settings-inline"><div><b>{t("Install ReadyCA")}</b><small>{install === "installed" ? t("ReadyCA is installed on this device.")
        : install === "available" ? t("Open ReadyCA from your home screen or app list, like any other app.")
        : install === "ios" ? t("On iPhone or iPad, open ReadyCA in Safari, tap Share, then Add to Home Screen.")
        : t("Use your browser's menu to install ReadyCA or add it to your home screen.")}</small></div>
        {install === "available" && <Button icon="download" onClick={() => { void promptInstall(); }}>Install</Button>}</div>
    </div>
  </section>;
}
