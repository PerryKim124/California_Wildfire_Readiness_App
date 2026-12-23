// The California skyline used across the landing page, generated once from a fixed seed so the
// drawn scene (Scene.tsx) and the lines the fire lights up (FireCanvas.tsx) match exactly.

export const VIEW = { w: 1600, h: 900 };

function wave(seed: number) {
  const rand = (n: number) => { const s = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return s - Math.floor(s); };
  const smooth = (x: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return rand(i) * (1 - u) + rand(i + 1) * u; };
  return (x: number) => { let v = 0, a = 0.5, f = 1; for (let k = 0; k < 5; k++) { v += a * smooth(x * f + k * 19); a *= 0.48; f *= 2.1; } return v; };
}

export type Ridge = { fill: string; /** Top edge, trees included. */ edge: string; crest: string; contours: string[] };

function ridge(seed: number, base: number, height: number, stretch: number, pines: number, contourCount: number): Ridge {
  const f = wave(seed), at = (x: number) => base - f((x / VIEW.w) * stretch) * height;
  const step = 8;
  let crest = `M0 ${at(0).toFixed(1)}`;
  for (let x = step; x <= VIEW.w; x += step) crest += `L${x} ${at(x).toFixed(1)}`;
  let top = crest;
  if (pines) {
    // Conifer silhouettes along the crest, denser in some stretches than others.
    const g = wave(seed + 50), size = wave(seed + 90);
    top = `M0 ${at(0).toFixed(1)}`;
    for (let x = 4; x < VIEW.w; ) {
      const d = g(x * 0.011), h = pines * (0.3 + size(x * 0.37) * 1.35), w = h * 0.15, y = at(x + w) + 3;
      if (d > 0.44) { top += `L${x.toFixed(1)} ${at(x).toFixed(1)}L${(x + w * 0.55).toFixed(1)} ${(y - h * 0.42).toFixed(1)}L${(x + w * 0.4).toFixed(1)} ${(y - h * 0.4).toFixed(1)}L${(x + w).toFixed(1)} ${(y - h).toFixed(1)}L${(x + w * 1.6).toFixed(1)} ${(y - h * 0.4).toFixed(1)}L${(x + w * 1.45).toFixed(1)} ${(y - h * 0.42).toFixed(1)}L${(x + w * 2).toFixed(1)} ${at(x + w * 2).toFixed(1)}`; x += w * (1.7 + size(x * 0.21) * 1.6); }
      else { top += `L${x.toFixed(1)} ${at(x).toFixed(1)}`; x += 9; }
    }
    top += `L${VIEW.w} ${at(VIEW.w).toFixed(1)}`;
  }
  // Topographic lines: the crest repeated down the slope, each flatter and more its own shape.
  const contours = Array.from({ length: contourCount }, (_, i) => {
    const n = i + 1, own = wave(seed + n * 3.3), drop = n * (15 + n * 1.6);
    const y = (x: number) => at(x) + drop + (own((x / VIEW.w) * stretch * 1.4) - 0.5) * 20 * n * 0.55;
    let d = `M0 ${y(0).toFixed(1)}`;
    for (let x = 16; x <= VIEW.w; x += 16) d += `L${x} ${y(x).toFixed(1)}`;
    return d;
  });
  return { edge: top, fill: `${top}L${VIEW.w} ${VIEW.h}L0 ${VIEW.h}Z`, crest, contours };
}

/** Far to near. */
export const RIDGES: Ridge[] = [
  ridge(3, 668, 250, 3.2, 0, 0),
  ridge(11, 738, 260, 4.1, 0, 7),
  ridge(27, 800, 235, 3.3, 0, 8),
  ridge(8, 858, 190, 4.6, 26, 5),
  ridge(41, 930, 170, 3.4, 58, 0),
];

/** How the scene's viewBox maps onto a box: cover it, anchored bottom-center (xMidYMax slice). */
export function sceneTransform(w: number, h: number) {
  const s = Math.max(w / VIEW.w, h / VIEW.h);
  return { s, dx: (w - VIEW.w * s) / 2, dy: h - VIEW.h * s };
}

/** The ridge crests and contour lines, white on transparent, with nearer hills hiding farther ones. */
export function drawLines(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d")!, { s, dx, dy } = sceneTransform(w, h);
  g.setTransform(s, 0, 0, s, dx, dy);
  RIDGES.forEach((r, i) => {
    g.globalCompositeOperation = "destination-out"; g.globalAlpha = 1; g.fill(new Path2D(r.fill));
    g.globalCompositeOperation = "source-over"; g.strokeStyle = "#fff";
    g.save(); g.clip(new Path2D(r.fill));
    g.lineWidth = 1.3 / s; g.globalAlpha = 0.75; r.contours.forEach((d) => g.stroke(new Path2D(d)));
    g.lineWidth = (i > 2 ? 2.6 : 4) / s; g.globalAlpha = i > 2 ? 0.7 : 0.95; g.stroke(new Path2D(r.edge));
    // a faint wash so slopes catch some light, not only their lines
    g.globalAlpha = 0.07; g.fillStyle = "#fff"; g.fill(new Path2D(r.fill));
    g.restore();
  });
  return c;
}
