import { useEffect, useRef, useState } from "react";
import { LOWEST_QUALITY, createFlame2D, createFlameGL, type FlameInput } from "./fireRenderer";
import { drawLines } from "./ridges";

/** Seconds without touch input before the flame wanders on its own. */
const IDLE_AFTER = 2.2;

/**
 * The flame that follows the pointer. Fills the viewport behind the hero and never takes
 * input itself. Inside `hero` it looks for:
 *   [data-fire-text]  text to keep readable (the fire dims behind it)
 *   [data-fire-glow]  headlines whose letters warm as the flame passes (--fx/--fy)
 *   [data-fire-pull]  buttons that draw the flame to their edge while hovered or focused
 */
export default function FireCanvas({ hero }: { hero: React.RefObject<HTMLElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  // A canvas can only ever hold one kind of context, so the fallback mounts a fresh one.
  const [simple, setSimple] = useState(false);

  useEffect(() => {
    const el = canvas.current, root = hero.current;
    if (!el || !root) return;
    const flame = simple ? createFlame2D(el) : createFlameGL(el);
    if (!flame) { if (!simple) setSimple(true); return; }
    const coarse = matchMedia("(pointer: coarse)").matches;
    let level = coarse || (navigator.hardwareConcurrency ?? 8) <= 4 ? 1 : 0;
    flame.setQuality(level);

    let w = 0, h = 0, raf = 0, last = 0, time = 0;
    let onScreen = true, pointerSeen = false, sinceInput = 99;
    let pull: HTMLElement | null = null;
    let measured = -1;
    const goal = { x: 0, y: 0 }, at: FlameInput = { x: 0, y: 0, vx: 0, vy: 0, power: 0 };
    const texts = [...root.querySelectorAll<HTMLElement>("[data-fire-text]")], glows = [...root.querySelectorAll<HTMLElement>("[data-fire-glow]")];
    let glowBoxes: DOMRect[] = [];

    const measure = () => {
      flame.setTextAreas(texts.map((t) => { const r = t.getBoundingClientRect(); return { x: r.x - 6, y: r.y - 4, w: r.width + 12, h: r.height + 8 }; }));
      glowBoxes = glows.map((g) => g.getBoundingClientRect());
    };
    const resize = () => {
      const nw = el.clientWidth, nh = el.clientHeight;
      if (!nw || !nh || (nw === w && nh === h)) return;
      if (!w) { at.x = goal.x = nw * 0.7; at.y = goal.y = nh * 0.62; }
      w = nw; h = nh;
      flame.resize(w, h);
      flame.setLines(drawLines(w, h));
    };
    resize();

    // Watch frame times and step quality down (never back up, to avoid flickering between levels).
    let slow = 0, sampled = 0;
    const watchSpeed = (ms: number) => {
      if (ms > 250) return; // tab was hidden or the machine paused
      sampled += 1; slow += ms;
      if (sampled < 45) return;
      const average = slow / sampled;
      sampled = 0; slow = 0;
      if (average > 21 && level < LOWEST_QUALITY) flame.setQuality(++level);
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const ms = last ? now - last : 16;
      last = now;
      watchSpeed(ms);
      const dt = Math.min(ms / 1000, 0.05);
      time += dt; sinceInput += dt;
      if (pull) { const b = pull.getBoundingClientRect(); goal.x = b.x + b.width * (0.5 + Math.sin(time * 1.3) * 0.32); goal.y = b.y - 2; }
      else if (!pointerSeen || sinceInput > (coarse ? IDLE_AFTER : 9999)) {
        // Wander along the ridgeline, over open ground more than over the words.
        goal.x = w * (0.68 + 0.2 * Math.sin(time * 0.31) + 0.06 * Math.sin(time * 0.83));
        goal.y = h * (0.66 + 0.09 * Math.sin(time * 0.47) + 0.03 * Math.sin(time * 1.1));
      }
      // A spring gives the trailing weight: quick to respond, slightly late to arrive.
      const stiff = pointerSeen && sinceInput < 3 ? 95 : 14, damp = 2 * Math.sqrt(stiff) * 0.82;
      at.vx += ((goal.x - at.x) * stiff - at.vx * damp) * dt;
      at.vy += ((goal.y - at.y) * stiff - at.vy * damp) * dt;
      at.x += at.vx * dt; at.y += at.vy * dt;
      const speed = Math.hypot(at.vx, at.vy);
      const want = 0.72 + Math.min(0.85, speed / 1100);
      at.power += (want - at.power) * Math.min(1, dt * (want > at.power ? 7 : 1.6));

      if (time - measured > 0.12) { measured = time; measure(); }
      flame.frame(dt, at);
      glows.forEach((g, i) => { const b = glowBoxes[i]; if (b) { g.style.setProperty("--fx", `${(at.x - b.x).toFixed(1)}px`); g.style.setProperty("--fy", `${(at.y - 50 - b.y).toFixed(1)}px`); } });
    };
    const run = () => {
      const should = onScreen && !document.hidden;
      if (should && !raf) { last = 0; raf = requestAnimationFrame(tick); }
      else if (!should && raf) { cancelAnimationFrame(raf); raf = 0; }
    };

    const move = (e: PointerEvent) => { pointerSeen = true; sinceInput = 0; goal.x = e.clientX; goal.y = e.clientY; };
    // Touch events rather than pointer events: the browser cancels pointer events once a scroll starts.
    const touch = (e: TouchEvent) => { const p = e.touches[0]; if (p) { pointerSeen = true; sinceInput = 0; goal.x = p.clientX; goal.y = p.clientY - 30; } };
    const press = (e: PointerEvent) => { if (onScreen && !(e.target as Element).closest("dialog")) flame.burst(e.clientX, e.clientY, 46); };
    const warm = (e: Event) => { const b = (e.target as Element).closest?.<HTMLElement>("[data-fire-pull]"); if (b) { pull = b; b.classList.add("is-warm"); } };
    const cool = (e: Event) => { const b = (e.target as Element).closest?.<HTMLElement>("[data-fire-pull]"); if (b && !b.contains((e as PointerEvent).relatedTarget as Node | null)) { b.classList.remove("is-warm"); if (pull === b) pull = null; } };
    const lost = (e: Event) => { e.preventDefault(); setSimple(true); };

    const seen = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; run(); });
    seen.observe(root);
    const sized = new ResizeObserver(resize);
    sized.observe(el);
    const listen: [EventTarget, string, EventListener][] = [
      [window, "pointermove", move as EventListener], [window, "touchstart", touch as EventListener], [window, "touchmove", touch as EventListener], [window, "pointerdown", press as EventListener],
      [root, "pointerover", warm], [root, "pointerout", cool], [root, "focusin", warm], [root, "focusout", cool], [document, "visibilitychange", run], [el, "webglcontextlost", lost],
    ];
    for (const [t, name, fn] of listen) t.addEventListener(name, fn, { passive: name !== "webglcontextlost" });
    el.dataset.renderer = simple ? "2d" : "webgl2";
    run();
    return () => {
      cancelAnimationFrame(raf);
      seen.disconnect(); sized.disconnect();
      for (const [t, name, fn] of listen) t.removeEventListener(name, fn);
      glows.forEach((g) => { g.style.removeProperty("--fx"); g.style.removeProperty("--fy"); });
      root.querySelectorAll(".is-warm").forEach((b) => b.classList.remove("is-warm"));
      flame.dispose();
    };
  }, [hero, simple]);

  return <canvas key={simple ? "2d" : "gl"} ref={canvas} className="fire-canvas" aria-hidden="true"/>;
}
