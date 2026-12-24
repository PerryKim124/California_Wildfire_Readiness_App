import { useRegisterSW } from "virtual:pwa-register/react";
import { useI18n } from "../lib/i18n";
import { hasUnsavedChanges } from "../lib/network";

// Registers the service worker (production builds only) and, when a new version of ReadyCA has
// downloaded, asks before switching to it. It never reloads by itself: someone may be in the
// middle of editing their plan.
export default function UpdatePrompt() {
  const { t } = useI18n();
  const { needRefresh: [needRefresh, setNeedRefresh], updateServiceWorker } = useRegisterSW({
    onRegisterError(error) { console.warn("ReadyCA couldn't enable offline use:", error); },
  });
  if (!needRefresh) return null;
  const reload = () => {
    if (hasUnsavedChanges() && !window.confirm(t("Some changes aren't saved yet. Reload now and lose them?"))) return;
    void updateServiceWorker(true);
  };
  return <div className="update-prompt no-print" role="status" aria-live="polite">
    <span><b>{t("New version available")}</b> {t("Reload to use it.")}</span>
    <button type="button" className="btn btn-primary" onClick={reload}><span>{t("Reload")}</span></button>
    <button type="button" className="btn btn-ghost" onClick={() => setNeedRefresh(false)}><span>{t("Later")}</span></button>
  </div>;
}
