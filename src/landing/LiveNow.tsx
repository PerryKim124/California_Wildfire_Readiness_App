import { useEffect, useState } from "react";
import Icon from "../components/Icon";
import { getIncidents } from "../lib/calfire";
import { getCaliforniaFires } from "../lib/firms";
import { useI18n } from "../lib/i18n";

type Count = number | "loading" | "error";

/** Live counts for the hero, from the same sources the app uses. Nothing here is made up:
 *  while loading it says so, and if a source is down it says that instead of a number. */
export function useLiveCounts() {
  const [detections, setDetections] = useState<Count>("loading");
  const [incidents, setIncidents] = useState<Count>("loading");
  useEffect(() => {
    let off = false;
    getCaliforniaFires().then((r) => { if (!off) setDetections(r.detections.length); }, () => { if (!off) setDetections("error"); });
    getIncidents().then((r) => { if (!off) setIncidents(r.incidents.length); }, () => { if (!off) setIncidents("error"); });
    return () => { off = true; };
  }, []);
  return { detections, incidents };
}

export default function LiveNow({ onOpen }: { onOpen: () => void }) {
  const { t, tn } = useI18n();
  const { detections, incidents } = useLiveCounts();
  const show = (c: Count, one: string, many: string) => c === "loading" ? t("Checking…") : c === "error" ? t("Unavailable right now") : tn(c, one, many);
  return <button type="button" className="live-now" onClick={onOpen} aria-label={t("Live in California: open the wildfire risk map")}>
    <span className="live-dot" aria-hidden="true"/>
    <b>{t("Live in California")}</b>
    <span><Icon name="flame" size={15}/>{show(detections, "{n} satellite fire detection, last 24 h", "{n} satellite fire detections, last 24 h")}</span>
    <span><Icon name="shield" size={15}/>{show(incidents, "{n} active CAL FIRE incident", "{n} active CAL FIRE incidents")}</span>
    <span className="live-go">{t("See the map")}<Icon name="arrow" size={15}/></span>
  </button>;
}
