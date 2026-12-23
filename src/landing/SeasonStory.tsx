import { useEffect, useRef, useState } from "react";
import Icon from "../components/Icon";
import { inSeason, loadFireHistory, summarize, type HistorySummary } from "../lib/fireHistory";
import { useI18n } from "../lib/i18n";

/** "Understand your risk": drag through the year over CAL FIRE's incident records. */
export default function SeasonStory() {
  const { t, locale, month: shortMonth } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<{ years: [number, number]; summary: HistorySummary } | null>(null);
  const [failed, setFailed] = useState(false);
  const [month, setMonth] = useState(new Date().getMonth());

  // The records are about 1 MB, so load them only as this section comes near.
  useEffect(() => {
    if (!box.current) return;
    const watch = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      watch.disconnect();
      loadFireHistory().then((h) => setData({ years: h.years, summary: summarize(h, "") }), () => setFailed(true));
    }, { rootMargin: "600px" });
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  const s = data?.summary, counts = s?.byMonth ?? Array<number>(12).fill(0), top = Math.max(1, ...counts);
  const name = (m: number) => new Date(2000, m, 1).toLocaleDateString(locale, { month: "long" });
  const season = s?.season ?? null;
  const state = !season ? null : season.peak === month ? "peak" : inSeason(season, month) ? "season" : "quiet";
  const words = { peak: ["flame", "Peak month"], season: ["flame", "Fire season"], quiet: ["shield", "Quieter month"] } as const;
  // Hills dry out through summer and green up with winter rain.
  const dry = [0.05, 0, 0.05, 0.2, 0.45, 0.7, 0.88, 1, 1, 0.9, 0.6, 0.25][month];

  return <div ref={box} className="season" style={{ "--dry": dry } as React.CSSProperties}>
    <div className="season-read" aria-live="polite">
      <strong className="season-month">{name(month)}</strong>
      {failed ? <p>{t("Fire records couldn't load. Refresh to try again.")}</p>
        : !s ? <p>{t("Reading fire records…")}</p>
        : <><p><b>{counts[month].toLocaleString(locale)}</b> {t("fires started")}</p>{state && <span className={`season-tag ${state}`}><Icon name={words[state][0]} size={15}/>{t(words[state][1])}</span>}</>}
    </div>
    <div className="season-plot">
      <svg className="season-hills" viewBox="0 0 1200 300" preserveAspectRatio="none" aria-hidden="true"><path d="M0 190C160 90 300 150 460 110S760 30 920 95 1110 70 1200 50V300H0Z"/><path d="M0 240C180 170 330 230 520 185S860 140 1010 185 1140 160 1200 150V300H0Z"/></svg>
      <div className="season-bars" aria-hidden="true">{counts.map((n, m) => <div key={m} className={m === month ? "on" : ""}><b>{n ? n.toLocaleString(locale) : ""}</b><i style={{ height: `${(n / top) * 100}%` }}/><span>{shortMonth(m)}</span></div>)}</div>
      <input type="range" min={0} max={11} step={1} value={month} aria-label={t("Month")} aria-valuetext={s ? `${name(month)}: ${counts[month]} ${t("fires started")}` : name(month)} onChange={(e) => setMonth(Number(e.target.value))}/>
    </div>
    {data && <p className="season-source">{t("All California incidents in CAL FIRE's records, {from} to {to}, by the month each fire started.", { from: data.years[0], to: data.years[1] })}</p>}
    {s && <table className="sr-only"><caption>{t("Fires by month")}</caption><tbody>{counts.map((n, m) => <tr key={m}><th scope="row">{name(m)}</th><td>{n}</td></tr>)}</tbody></table>}
  </div>;
}
