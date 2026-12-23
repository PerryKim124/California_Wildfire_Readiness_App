import { heat } from "./ReadinessRing";

export default function ScoreRing({ score, compact = false }: { score: number; compact?: boolean }) {
  const r = compact ? 42 : 68;
  const c = 2 * Math.PI * r;
  return <div className={`score-ring ${compact ? "compact" : ""}`}>
    <svg viewBox={compact ? "42 42 96 96" : "0 0 180 180"}>
      <circle className="ring-track" cx="90" cy="90" r={r}/>
      <circle className="ring-value" cx="90" cy="90" r={r} style={{ stroke: heat(score) }} strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)}/>
    </svg>
    <div className="score-center"><strong>{score}</strong><span>/ 100</span></div>
  </div>;
}
