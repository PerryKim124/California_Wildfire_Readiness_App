import { useMemo, useRef, useState, type DragEvent } from "react";
import Button from "../components/Button";
import Icon, { type IconName } from "../components/Icon";
import { bagItems } from "../lib/games";
import { emptyProfile } from "../lib/household";
import { useI18n } from "../lib/i18n";

// A short round of the go-bag game, using its real items and reasons.
const PICK: [string, IconName][] = [
  ["Water", "box"], ["Decorative candles", "flame"], ["Prescriptions", "pill"], ["N95 masks", "shield"], ["Houseplants", "home"],
  ["Copies of ID", "file"], ["Phone charger", "plug"], ["Large speaker", "bell"], ["Sturdy shoes", "users"],
];

/** "Prepare your household": tap or drag what belongs into the bag. */
export default function BagStory() {
  const { t, tn } = useI18n();
  const items = useMemo(() => { const all = bagItems(emptyProfile()); return PICK.map(([start, icon]) => ({ icon, ...all.find((i) => i.name.startsWith(start))! })); }, []);
  const need = items.filter((i) => i.essential).length;
  const [packed, setPacked] = useState<string[]>([]);
  const [said, setSaid] = useState<{ name: string; ok: boolean; why: string } | null>(null);
  const [over, setOver] = useState(false);
  const bag = useRef<HTMLDivElement>(null);
  const done = packed.length === need;

  const pack = (name: string) => {
    const item = items.find((i) => i.name === name);
    if (!item || packed.includes(name)) return;
    if (item.essential) setPacked((p) => [...p, name]);
    setSaid({ name, ok: item.essential, why: item.why });
    bag.current?.animate?.(item.essential ? [{ transform: "none" }, { transform: "scale(1.04,.95)" }, { transform: "none" }] : [{ transform: "none" }, { transform: "translateX(-7px)" }, { transform: "translateX(6px)" }, { transform: "none" }], { duration: document.documentElement.classList.contains("a11y-reduce-motion") || matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 300 });
  };
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); pack(e.dataTransfer.getData("text/plain")); };

  return <div className="bag-story">
    <div className="bag-items">{items.map((i) => <button key={i.name} type="button" draggable={!packed.includes(i.name)} disabled={packed.includes(i.name)} className={said?.name === i.name && !said.ok ? "no" : ""}
      onDragStart={(e) => e.dataTransfer.setData("text/plain", i.name)} onClick={() => pack(i.name)}><Icon name={i.icon} size={18}/>{t(i.name)}</button>)}</div>
    <div ref={bag} className={`bag ${over ? "over" : ""} ${done ? "done" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
      <svg viewBox="0 0 320 300" aria-hidden="true">
        <path className="bag-handle" d="M112 78V52q0-30 48-30t48 30v26"/>
        <path className="bag-body" d="M52 96q0-24 26-24h164q26 0 26 24l12 160q2 26-26 26H66q-28 0-26-26Z"/>
        <clipPath id="bag-clip"><path d="M52 96q0-24 26-24h164q26 0 26 24l12 160q2 26-26 26H66q-28 0-26-26Z"/></clipPath>
        <g clipPath="url(#bag-clip)"><rect className="bag-fill" x="30" y="72" width="260" height="214" style={{ transform: `translateY(${214 * (1 - packed.length / need)}px)` }}/></g>
        <path className="bag-pocket" d="M84 176h152v66q0 14-14 14H98q-14 0-14-14Z"/><path className="bag-cross" d="M160 194v42M139 215h42"/>
      </svg>
      <b>{t("{done} of {total} packed", { done: packed.length, total: need })}</b>
    </div>
    <div className="bag-say" role="status">
      {done ? <><p><b>{t("Packed.")}</b> {t("That's the core of a bag you can grab in seconds.")}</p><Button variant="secondary" onClick={() => { setPacked([]); setSaid(null); }}>Empty the bag</Button></>
        : said ? <p><b>{said.ok ? t("Good call.") : t("Leave it.")}</b> {t(said.why)}</p>
        : <p>{tn(need, "Tap or drag the {n} thing you'd need.", "Tap or drag the {n} things you'd need.")}</p>}
    </div>
  </div>;
}
