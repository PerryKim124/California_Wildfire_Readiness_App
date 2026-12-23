import { useEffect, useRef, useState } from "react";
import Icon from "../components/Icon";
import { useI18n } from "../lib/i18n";

const MAIN = "M150 420C230 400 250 330 330 312S470 330 540 270 640 150 760 158 930 110 1050 96";
const BACKUP = "M150 420C250 452 340 470 450 440S640 392 730 420 900 420 940 330 960 160 1050 96";

/** "Plan your way out": the route draws itself; closing the main road brings up the backup. */
export default function RouteStory() {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    if (!box.current) return;
    const watch = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); watch.disconnect(); } }, { threshold: 0.35 });
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  return <div ref={box} className={`route-story ${seen ? "seen" : ""} ${closed ? "closed" : ""}`}>
    <svg viewBox="90 40 1030 460" preserveAspectRatio="xMidYMid meet" role="img" aria-label={t(closed ? "Example map: the main road is closed by fire and the backup route is drawn" : "Example map: the main evacuation route is drawn from home to a safe place")}>
      <g className="rs-topo" >{Array.from({ length: 9 }, (_, i) => <path key={i} d={`M${-40 + i * 8} ${60 + i * 52}C${180 + i * 12} ${-20 + i * 58} ${330 - i * 10} ${150 + i * 40} ${560 + i * 6} ${40 + i * 56}S${900 - i * 8} ${120 + i * 34} 1240 ${20 + i * 60}`}/>)}
        {[30, 58, 88, 120].map((r) => <ellipse key={r} cx="560" cy="180" rx={r * 1.5} ry={r} transform="rotate(-14 560 180)"/>)}{[24, 50, 78].map((r) => <ellipse key={r} cx="860" cy="250" rx={r * 1.4} ry={r} transform="rotate(20 860 250)"/>)}</g>
      <path className="rs-road" d={MAIN}/><path className="rs-road" d={BACKUP}/>
      <path className="rs-route main" pathLength={1} d={MAIN}/><path className="rs-route backup" pathLength={1} d={BACKUP}/>
      <g className="rs-fire" transform="translate(600 206)"><circle r="78"/><circle r="46"/><path transform="translate(-30 -34) scale(2.5)" d="M12 22c4 0 7-3 7-7 0-5-4-8-6-12-1 4-5 6-5 10-1-1-2-2-2-3-2 2-2 4-2 6 0 3 3 6 8 6Z"/></g>
      <g className="rs-pin home" transform="translate(150 420)"><circle r="22"/><path d="m-9 1 9-8 9 8M-6-1v9H6v-9"/></g>
      <g className="rs-pin safe" transform="translate(1050 96)"><circle r="22"/><path d="m-8 0 6 6L9-6"/></g>
    </svg>
    <div className="rs-panel">
      <label className="rs-switch"><input type="checkbox" role="switch" checked={closed} onChange={(e) => { setSeen(true); setClosed(e.target.checked); }}/><i aria-hidden="true"/><span>{t("Close the main road")}</span></label>
      <p role="status"><Icon name={closed ? "route" : "check"} size={17}/>{t(closed ? "Main road closed. The backup you already practiced takes over." : "Main route: the way you'd drive on a normal day.")}</p>
      <small>{t("Example map. Always follow official evacuation orders and road closures.")}</small>
    </div>
  </div>;
}
