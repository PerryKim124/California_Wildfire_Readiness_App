import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../lib/i18n";
import Icon, { type IconName } from "./Icon";

export type Command = { id: string; label: string; group: string; icon: IconName; keywords?: string; run: () => void };

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
export const SHORTCUT = isMac ? "⌘K" : "Ctrl K";

/** Ctrl/Cmd+K menu: type to filter, arrows to move, Enter to run. */
export default function CommandMenu({ open, setOpen, commands }: { open: boolean; setOpen: (open: boolean) => void; commands: Command[] }) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen(!open); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, setOpen]);

  // A native modal dialog keeps focus inside and returns it to where it was on close.
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) { setQuery(""); setIndex(0); d.showModal(); }
    else if (!open && d.open) d.close();
  }, [open]);

  const results = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    // Match the English name too, so either language finds a page.
    return commands.filter((c) => { const hay = `${t(c.label)} ${c.label} ${c.keywords ?? ""}`.toLowerCase(); return words.every((w) => hay.includes(w)); });
  }, [commands, query, t]);
  const at = Math.min(index, Math.max(0, results.length - 1));
  useEffect(() => { dialog.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" }); }, [at, results]);

  const run = (c?: Command) => { if (!c) return; dialog.current?.close(); c.run(); };

  return <dialog ref={dialog} className="cmdk" aria-label={t("Go to a screen or action")} onClose={() => setOpen(false)} onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}>
    {open && <div className="cmdk-box">
      <div className="cmdk-search"><Icon name="search"/>
        <input autoFocus role="combobox" aria-expanded="true" aria-controls="cmdk-list" aria-activedescendant={results[at] ? `cmdk-${results[at].id}` : undefined} aria-label={t("Search screens and actions")} placeholder={t("Search screens and actions")} value={query}
          onChange={(e) => { setQuery(e.target.value); setIndex(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setIndex((at + 1) % Math.max(1, results.length)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setIndex((at - 1 + results.length) % Math.max(1, results.length)); }
            else if (e.key === "Enter") { e.preventDefault(); run(results[at]); }
          }}/>
        <kbd>Esc</kbd></div>
      <div className="cmdk-list" id="cmdk-list" role="listbox" aria-label={t("Results")}>
        {results.map((c, i) => <div key={c.id} role="presentation">
          {c.group !== results[i - 1]?.group && <div className="cmdk-group" role="presentation">{t(c.group)}</div>}
          <div id={`cmdk-${c.id}`} role="option" aria-selected={i === at} className="cmdk-item" onMouseMove={() => setIndex(i)} onClick={() => run(c)}><Icon name={c.icon}/><span>{t(c.label)}</span>{i === at && <Icon name="arrow" size={15}/>}</div>
        </div>)}
        {!results.length && <p className="cmdk-empty">{t("Nothing matches. Try “map”, “plan”, or “supplies”.")}</p>}
      </div>
    </div>}
  </dialog>;
}
