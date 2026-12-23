import { memo } from "react";
import { RIDGES, VIEW } from "./ridges";

function Ridges({ time }: { time: "night" | "dawn" }) {
  return <svg className={`scene-ridges ${time}`} viewBox={`0 0 ${VIEW.w} ${VIEW.h}`} preserveAspectRatio="xMidYMax slice">
    <defs>{RIDGES.map((_, i) => <linearGradient key={i} id={`${time}-${i}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" className={`r${i}-a`}/><stop offset="1" className={`r${i}-b`}/></linearGradient>)}</defs>
    {RIDGES.map((r, i) => <g key={i}><path d={r.fill} fill={`url(#${time}-${i})`}/>{r.contours.map((d, n) => <path key={n} d={d} className="contour"/>)}</g>)}
  </svg>;
}

/**
 * The fixed landscape behind the landing page. Landing.tsx sets --veil (smoke) and --dawn
 * (night to morning) from scroll position; everything here is decoration.
 */
export default memo(function Scene() {
  return <div className="scene" aria-hidden="true">
    <div className="scene-sky night"/>
    <div className="scene-stars"/>
    <Ridges time="night"/>
    <div className="scene-morning">
      <div className="scene-sky dawn"/>
      <div className="scene-sun"/>
      <Ridges time="dawn"/>
    </div>
  </div>;
});
