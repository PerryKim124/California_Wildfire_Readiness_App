// The communication tree as a living graph: the household in the middle, branches for each kind
// of contact, caregivers linked to the people they look after, and the meeting point linked to
// everyone, so the shape shows who can reach whom.
//
// "Light physics": a small spring simulation (springs on links, gentle repulsion between nodes,
// a pull toward the middle). It cools down and stops on its own, so it costs nothing at rest.
// Nodes can be dragged; letting go lets them drift back. With reduced motion the layout is
// worked out in one go and nothing moves on its own.
//
// The list under the graph (in App.tsx) stays the accessible version of the same information.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useI18n } from "../lib/i18n";
import { useReducedMotion } from "../lib/theme";
import type { ContactKind, HouseholdProfile } from "../lib/household";

type NodeKind = "home" | "person" | "hub" | "contact" | "ghost" | "caregiver" | "meet";
type LinkKind = "family" | "branch" | "contact" | "care" | "meet";
export type GraphNode = { id: string; kind: NodeKind; label: string; sub: string; detail?: string; contactKind?: ContactKind; personId?: string };
type Link = { a: string; b: string; kind: LinkKind; local: boolean };
type Body = { x: number; y: number; vx: number; vy: number };

const KINDS: { kind: ContactKind; short: string; abbr: string; angle: number; recommended: boolean }[] = [
  { kind: "Emergency contact", short: "Emergency", abbr: "EC", angle: -140, recommended: true },
  { kind: "Out-of-area contact", short: "Out of area", abbr: "OA", angle: -40, recommended: true },
  { kind: "Neighbor", short: "Neighbors", abbr: "NB", angle: 30, recommended: false },
  { kind: "School / childcare", short: "School / childcare", abbr: "CH", angle: 150, recommended: false },
];
const RADIUS: Record<NodeKind, number> = { home: 26, person: 19, hub: 17, contact: 14, ghost: 13, caregiver: 14, meet: 17 };
const REST: Record<LinkKind, number> = { family: 82, branch: 112, contact: 66, care: 72, meet: 96 };

const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
const short = (s: string, n = 16) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const isEmail = (s: string) => /\S+@\S+\.\S+/.test(s);
/** Small stable number from a string, so first layouts are the same each visit. */
const jitter = (id: string) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0; return ((h % 1000) / 1000) * 2 - 1; };

/** Nodes and links from the saved household. */
function buildGraph(profile: HouseholdProfile, ownerName: string): { nodes: GraphNode[]; links: Link[] } {
  const nodes: GraphNode[] = [{ id: "home", kind: "home", label: "Household", sub: "" }];
  const links: Link[] = [];
  const people: { id: string; name: string; type: string }[] = [{ id: "owner", name: ownerName, type: "Plan owner" }, ...profile.members.map((m) => ({ id: m.id, name: m.name || "Member", type: m.type }))];
  for (const p of people) {
    nodes.push({ id: `p:${p.id}`, kind: "person", label: p.name, sub: p.type, personId: p.id });
    links.push({ a: "home", b: `p:${p.id}`, kind: "family", local: true });
  }
  const byEmail = new Map<string, string>();
  for (const k of KINDS) {
    const hub = `h:${k.kind}`;
    nodes.push({ id: hub, kind: "hub", label: k.short, sub: k.abbr, contactKind: k.kind });
    links.push({ a: "home", b: hub, kind: "branch", local: k.kind !== "Out-of-area contact" });
    const list = profile.contacts.filter((c) => c.kind === k.kind);
    for (const c of list) {
      nodes.push({ id: `c:${c.id}`, kind: "contact", label: c.name, sub: k.kind, detail: c.detail, contactKind: k.kind });
      links.push({ a: hub, b: `c:${c.id}`, kind: "contact", local: k.kind !== "Out-of-area contact" });
      if (isEmail(c.detail)) byEmail.set(c.detail.trim().toLowerCase(), `c:${c.id}`);
    }
    if (!list.length) {
      nodes.push({ id: `g:${k.kind}`, kind: "ghost", label: "Add", sub: k.recommended ? "Recommended" : "Optional", contactKind: k.kind });
      links.push({ a: hub, b: `g:${k.kind}`, kind: "contact", local: true });
    }
  }
  // Caregivers: link to the person they look after. A caregiver who is also a saved contact
  // (same email) links that contact instead, which is what makes the tree a web.
  const carers = new Map<string, string>();
  for (const p of people) {
    const c = profile.access.people[p.id]?.caregiver;
    if (!c || (!c.name.trim() && !c.email.trim())) continue;
    const email = c.email.trim().toLowerCase();
    let id = (email && byEmail.get(email)) || (email && carers.get(email)) || "";
    if (!id) {
      id = `cg:${p.id}`;
      nodes.push({ id, kind: "caregiver", label: c.name.trim() || c.email.trim(), sub: "Caregiver", detail: c.email.trim() });
      if (email) carers.set(email, id);
    }
    links.push({ a: `p:${p.id}`, b: id, kind: "care", local: true });
  }
  if (profile.meetingPoint.trim()) {
    nodes.push({ id: "meet", kind: "meet", label: profile.meetingPoint.trim(), sub: "Meeting point" });
    for (const p of people) links.push({ a: `p:${p.id}`, b: "meet", kind: "meet", local: true });
  }
  return { nodes, links };
}

/** Where a new node starts: near what it's linked to, in its branch's direction. */
function seed(n: GraphNode, w: number, h: number, bodies: Map<string, Body>, links: Link[]): Body {
  const cx = w / 2, cy = h / 2, j = jitter(n.id);
  const kind = n.contactKind ? KINDS.find((k) => k.kind === n.contactKind) : undefined;
  const at = (deg: number, r: number) => ({ x: cx + Math.cos((deg * Math.PI) / 180) * r, y: cy + Math.sin((deg * Math.PI) / 180) * r * 0.75, vx: 0, vy: 0 });
  if (n.kind === "home") return { x: cx, y: cy, vx: 0, vy: 0 };
  if (n.kind === "hub" && kind) return at(kind.angle, Math.min(w, h) * 0.32);
  if ((n.kind === "contact" || n.kind === "ghost") && kind) return at(kind.angle + j * 18, Math.min(w, h) * 0.46);
  if (n.kind === "meet") return at(90, Math.min(w, h) * 0.38);
  if (n.kind === "person") return at(90 + j * 60, Math.min(w, h) * 0.18);
  const link = links.find((l) => l.b === n.id || l.a === n.id);
  const other = link && bodies.get(link.a === n.id ? link.b : link.a);
  return other ? { x: other.x + j * 40, y: other.y + 30, vx: 0, vy: 0 } : at(j * 180, 60);
}

/** One step of the simulation. Returns how much the nodes moved. */
function step(nodes: GraphNode[], links: Link[], bodies: Map<string, Body>, w: number, h: number, alpha: number, held: string | null) {
  const list = nodes.flatMap((n) => { const b = bodies.get(n.id); return b ? [[n, b] as const] : []; });
  // Repulsion between every pair (a few dozen nodes, so the simple way is fine).
  for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) {
    const [na, a] = list[i]!, [nb, b] = list[k]!;
    let dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
    if (d2 < 0.01) { dx = 0.1; dy = 0.1; d2 = 0.02; }
    const min = RADIUS[na.kind] + RADIUS[nb.kind] + 26;
    const f = (Math.min(3200 / d2, 3) + (d2 < min * min ? 0.6 : 0)) * alpha;
    const d = Math.sqrt(d2);
    a.vx -= (dx / d) * f; a.vy -= (dy / d) * f; b.vx += (dx / d) * f; b.vy += (dy / d) * f;
  }
  // Springs on links, longer on a wider canvas so the graph uses the space it has.
  const scale = Math.min(1.5, Math.max(0.8, w / 560));
  for (const l of links) {
    const a = bodies.get(l.a), b = bodies.get(l.b);
    if (!a || !b) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.max(1, Math.hypot(dx, dy));
    const f = (d - REST[l.kind] * scale) * (l.kind === "meet" ? 0.012 : 0.045) * alpha;
    a.vx += (dx / d) * f; a.vy += (dy / d) * f; b.vx -= (dx / d) * f; b.vy -= (dy / d) * f;
  }
  let moved = 0;
  for (const [n, b] of list) {
    if (n.id === held) { b.vx = 0; b.vy = 0; continue; }
    const pull = n.kind === "home" ? 0.12 : 0.006;
    b.vx += (w / 2 - b.x) * pull * alpha; b.vy += (h / 2 - b.y) * pull * alpha;
    b.vx *= 0.78; b.vy *= 0.78;
    b.x += b.vx; b.y += b.vy;
    // Keep room for the label under each node, which is wider than the node.
    const r = RADIUS[n.kind] + 6, rx = Math.max(r, 44);
    b.x = Math.min(w - rx, Math.max(rx, b.x)); b.y = Math.min(h - r - 14, Math.max(r, b.y));
    moved += Math.abs(b.vx) + Math.abs(b.vy);
  }
  return moved;
}

/** A gently curved link, so the branches read as segments rather than a wire diagram. */
function curve(a: Body, b: Body, bend: number) {
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y;
  return `M${a.x.toFixed(1)},${a.y.toFixed(1)} Q${(mx - dy * bend).toFixed(1)},${(my + dx * bend).toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
}

type Props = {
  profile: HouseholdProfile;
  ownerName: string;
  /** The cell outage simulation from the stress test. */
  outage: boolean;
  onAdd: (kind: ContactKind) => void;
};

export default function ContactGraph({ profile, ownerName, outage, onAdd }: Props) {
  const { t } = useI18n();
  const reduced = useReducedMotion();
  const { nodes, links } = useMemo(() => buildGraph(profile, ownerName), [profile, ownerName]);
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 720, h: 380 });
  const bodies = useRef(new Map<string, Body>());
  const alpha = useRef(1);
  const held = useRef<{ id: string; dx: number; dy: number; moved: boolean } | null>(null);
  const [, setFrame] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const raf = useRef(0);
  // The animation loop reads the latest graph and size from here, never from an old render.
  const live = useRef({ nodes, links, size });
  live.current = { nodes, links, size };

  // Fit the drawing to the space it has, so labels stay a readable size on phones.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const fit = () => { const w = Math.max(300, Math.round(el.clientWidth)); setSize({ w, h: w < 560 ? 430 : 380 }); };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const run = (heat = 0.7) => {
    alpha.current = Math.max(alpha.current, heat);
    if (reduced) {
      const { nodes: ns, links: ls, size: s } = live.current;
      for (let i = 0; i < 260; i++) step(ns, ls, bodies.current, s.w, s.h, Math.max(0.05, 1 - i / 260), held.current?.id ?? null);
      alpha.current = 0;
      setFrame((f) => f + 1);
      return;
    }
    if (raf.current) return;
    const tick = () => {
      const { nodes: ns, links: ls, size: s } = live.current;
      const moved = step(ns, ls, bodies.current, s.w, s.h, alpha.current, held.current?.id ?? null);
      alpha.current *= 0.985;
      setFrame((f) => f + 1);
      if (held.current || (alpha.current > 0.02 && moved > 0.05 * ns.length)) raf.current = requestAnimationFrame(tick);
      else raf.current = 0;
    };
    raf.current = requestAnimationFrame(tick);
  };

  // Place new nodes, forget removed ones, and let everything settle.
  useEffect(() => {
    const map = bodies.current;
    const ids = new Set(nodes.map((n) => n.id));
    for (const id of [...map.keys()]) if (!ids.has(id)) map.delete(id);
    let added = 0;
    for (const n of nodes) if (!map.has(n.id)) { map.set(n.id, seed(n, size.w, size.h, map, links)); added++; }
    run(added > 3 ? 1 : 0.5);
    if (selected && !ids.has(selected)) setSelected(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, links, size.w, size.h, reduced]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const toLocal = (e: PointerEvent) => {
    const box = (e.currentTarget as SVGElement).ownerSVGElement?.getBoundingClientRect() ?? (e.currentTarget as SVGElement).getBoundingClientRect();
    return { x: ((e.clientX - box.left) / box.width) * size.w, y: ((e.clientY - box.top) / box.height) * size.h };
  };
  const down = (e: PointerEvent, id: string) => {
    const b = bodies.current.get(id);
    if (!b) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const p = toLocal(e);
    held.current = { id, dx: b.x - p.x, dy: b.y - p.y, moved: false };
    run(0.4);
  };
  const move = (e: PointerEvent) => {
    const h = held.current;
    if (!h) return;
    const b = bodies.current.get(h.id)!;
    const p = toLocal(e);
    const nx = p.x + h.dx, ny = p.y + h.dy;
    if (Math.hypot(nx - b.x, ny - b.y) > 2) h.moved = true;
    b.x = Math.min(size.w - 10, Math.max(10, nx)); b.y = Math.min(size.h - 10, Math.max(10, ny));
    alpha.current = Math.max(alpha.current, 0.35);
    if (reduced) setFrame((f) => f + 1);
  };
  const up = (id: string) => {
    const h = held.current;
    held.current = null;
    if (h && !h.moved) choose(id);
    run(0.3);
  };
  const choose = (id: string) => {
    const n = nodes.find((x) => x.id === id);
    if (n?.kind === "ghost" && n.contactKind) { onAdd(n.contactKind); return; }
    setSelected((s) => (s === id ? null : id));
  };
  const onKey = (e: KeyboardEvent, id: string) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(id); }
    if (e.key === "Escape") setSelected(null);
  };

  const focus = hover ?? selected;
  const near = useMemo(() => {
    if (!focus) return null;
    const s = new Set([focus]);
    for (const l of links) { if (l.a === focus) s.add(l.b); if (l.b === focus) s.add(l.a); }
    return s;
  }, [focus, links]);
  const sel = nodes.find((n) => n.id === selected) ?? null;
  const degree = (id: string) => links.filter((l) => l.a === id || l.b === id).length;

  const label = (n: GraphNode) => n.kind === "ghost" ? t("Add {kind}", { kind: t(n.contactKind!).toLowerCase() })
    : n.kind === "hub" ? t(n.contactKind!)
    : n.kind === "home" ? t("Household")
    : `${n.label}, ${t(n.sub)}`;

  return <div className="contact-graph" ref={wrap}>
    <svg viewBox={`0 0 ${size.w} ${size.h}`} width={size.w} height={size.h} role="group" aria-label={t("Communication tree: who can reach whom")} className={outage ? "outage" : ""}>
      <defs>
        <radialGradient id="cg-glow"><stop offset="0" stopColor="currentColor" stopOpacity=".28"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></radialGradient>
      </defs>
      <g className="cg-links">{links.map((l, i) => {
        const a = bodies.current.get(l.a), b = bodies.current.get(l.b);
        if (!a || !b) return null;
        const lit = near ? near.has(l.a) && near.has(l.b) && (l.a === focus || l.b === focus) : false;
        const down = outage && l.local && (l.kind === "branch" || l.kind === "contact");
        const ghost = l.b.startsWith("g:");
        const d = curve(a, b, l.kind === "meet" ? 0.18 : l.kind === "care" ? -0.14 : 0.08);
        return <g key={`${l.a}>${l.b}`}>
          <path d={d} className={`cg-link ${l.kind} ${lit ? "lit" : ""} ${near && !lit ? "dim" : ""} ${down ? "down" : ""} ${ghost ? "ghost" : ""} ${outage && !l.local ? "up" : ""}`}/>
          {lit && !reduced && !ghost && <circle r="3" className="cg-pulse"><animateMotion dur={`${1.4 + (i % 3) * 0.2}s`} repeatCount="indefinite" path={l.a === focus ? d : curve(b, a, l.kind === "meet" ? -0.18 : l.kind === "care" ? 0.14 : -0.08)}/></circle>}
        </g>;
      })}</g>
      <g className="cg-nodes">{nodes.map((n) => {
        const b = bodies.current.get(n.id);
        if (!b) return null;
        const r = RADIUS[n.kind];
        const dim = near && !near.has(n.id);
        const text = n.kind === "home" ? t("Household") : n.kind === "hub" ? t(n.label) : n.kind === "ghost" ? `+ ${t("Add")}` : short(n.label);
        const mark = n.kind === "home" ? "⌂" : n.kind === "hub" ? n.sub : n.kind === "ghost" ? "+" : n.kind === "meet" ? "⌖" : initialsOf(n.label);
        return <g key={n.id} className={`cg-node ${n.kind} ${selected === n.id ? "selected" : ""} ${dim ? "dim" : ""}`} transform={`translate(${b.x.toFixed(1)},${b.y.toFixed(1)})`}
          tabIndex={0} role="button" aria-label={label(n)} aria-pressed={n.kind === "ghost" ? undefined : selected === n.id}
          onPointerDown={(e) => down(e, n.id)} onPointerMove={move} onPointerUp={() => up(n.id)} onPointerCancel={() => { held.current = null; }}
          onPointerEnter={() => setHover(n.id)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(n.id)} onBlur={() => setHover(null)} onKeyDown={(e) => onKey(e, n.id)}>
          {(selected === n.id || n.kind === "home") && <circle r={r * 2.1} fill="url(#cg-glow)" className="cg-halo"/>}
          <circle r={r} className="cg-dot"/>
          <text className="cg-mark notranslate" dy="0.35em">{mark}</text>
          <text className="cg-label notranslate" y={r + 13}>{text}</text>
        </g>;
      })}</g>
    </svg>
    <div className="cg-legend" aria-hidden="true">
      <span><i className="family"/>{t("Household")}</span><span><i className="contact"/>{t("Contacts")}</span><span><i className="care"/>{t("Caregiver")}</span><span><i className="meet"/>{t("Meeting point")}</span>
      {outage && <span><i className="down"/>{t("Local lines congested")}</span>}
      <span className="cg-hint">{t("Drag to rearrange. Select someone to see their links.")}</span>
    </div>
    {sel && <div className="cg-detail" role="status">
      <b translate={sel.kind === "hub" || sel.kind === "home" ? undefined : "no"}>{sel.kind === "hub" ? t(sel.contactKind!) : sel.kind === "home" ? t("Household") : sel.label}</b>
      <span>{sel.kind === "hub" ? t("{n} linked", { n: degree(sel.id) - 1 }) : sel.kind === "home" ? t("{n} people", { n: nodes.filter((n) => n.kind === "person").length }) : t(sel.sub)}</span>
      {sel.detail && (isEmail(sel.detail) ? <a href={`mailto:${sel.detail}`} translate="no">{sel.detail}</a> : /\d{3}/.test(sel.detail) ? <a href={`tel:${sel.detail.replace(/[^\d+]/g, "")}`} translate="no">{sel.detail}</a> : <span translate="no">{sel.detail}</span>)}
      {outage && sel.kind === "contact" && <small>{sel.contactKind === "Out-of-area contact" ? t("Long-distance lines often work when local ones are jammed. Texts get through more often than calls.") : t("Local lines may be jammed. Try a text first.")}</small>}
      {sel.kind === "hub" && sel.contactKind && <button type="button" className="text-button" onClick={() => onAdd(sel.contactKind!)}>{t("Add {kind}", { kind: t(sel.contactKind).toLowerCase() })}</button>}
      <button type="button" className="cg-close" aria-label={t("Close")} onClick={() => setSelected(null)}>×</button>
    </div>}
  </div>;
}
