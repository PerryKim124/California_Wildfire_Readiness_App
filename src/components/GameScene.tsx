type Props = { outcome: "pending" | "safe" | "danger"; /** 0 to 1: how much of the time limit is gone. */ pressure: number };

/** A narrow tongue of flame standing on 0,0. */
const FLAME = "M0 2C10 2 12-7 9-17 7-25 2-31 4-46-7-37-6-28-9-21-14-11-10 2 0 2Z";
/** x, y and size along the far ridge. */
const FLAMES = [[676, 100, 0.55], [712, 98, 0.9], [748, 95, 0.7], [786, 91, 1.25], [820, 87, 0.85], [856, 83, 1.45], [892, 80, 1], [926, 79, 1.3], [962, 80, 0.8], [990, 83, 1.1]] as const;

/** The scene above each scenario: smoke creeps in with the clock; the answer decides what the household's car does. Decorative. */
export default function GameScene({ outcome, pressure }: Props) {
  return <div className={`game-scene ${outcome}`} style={{ "--pressure": pressure } as React.CSSProperties} aria-hidden="true">
    <svg viewBox="0 0 1000 240" preserveAspectRatio="xMidYMax slice">
      <defs><linearGradient id="gs-sky" x1="0" x2="1"><stop offset="0" stopColor="#101b1c"/><stop offset=".55" stopColor="#3a2018"/><stop offset="1" stopColor="#b4471f"/></linearGradient></defs>
      <rect width="1000" height="240" fill="url(#gs-sky)"/>
      <path className="gs-far" d="M0 138C120 80 210 128 330 104S560 62 690 96 880 60 1000 84V240H0Z"/>
      <ellipse className="gs-glow" cx="850" cy="96" rx="230" ry="70"/>
      <g className="gs-fire">{FLAMES.map(([x, y, s], i) => <g key={x} transform={`translate(${x} ${y}) scale(${s})`}><g style={{ animationDelay: `${i * -0.37}s` }}><path d={FLAME}/><path className="mid" transform="scale(.66 .7)" d={FLAME}/><path className="core" transform="scale(.34 .4)" d={FLAME}/></g></g>)}</g>
      <path className="gs-near" d="M0 176C160 142 300 180 470 160S780 146 1000 170V240H0Z"/>
      <path className="gs-road" d="M0 214C240 196 520 226 1000 204"/>
      <g className="gs-home" transform="translate(150 170)"><path d="M0 0 32-26 64 0V34H0Z"/><path className="lit" d="M14 8h13v12H14ZM38 8h13v12H38Z"/></g>
      <g className="gs-car"><path className="beam" d="M-2-7-62-18V8Z"/><path d="M0 0h54l2-5-9-1-8-9H20L12-6-1-4Z"/><circle cx="12" cy="1" r="5.500"/><circle cx="43" cy="1" r="5.500"/></g>
      <g className="gs-smoke"><ellipse cx="900" cy="60" rx="280" ry="56"/><ellipse cx="760" cy="26" rx="320" ry="44"/><ellipse cx="960" cy="130" rx="230" ry="52"/></g>
    </svg>
  </div>;
}
