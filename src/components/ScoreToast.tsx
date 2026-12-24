import { useEffect, useRef, useState, type RefObject } from "react";
import { useI18n } from "../lib/i18n";
import Icon from "./Icon";

/** A brief "+6" whenever finishing something raises the score. `owner` changes (or is null) while a household loads, which never counts as progress.
 *  When the gain came from marking a task done, it also offers to undo that. */
export default function ScoreToast({ score, owner, lastTask, onUndo }: { score: number; owner: string | null; lastTask: RefObject<{ id: string; at: number } | null>; onUndo: (id: string) => void }) {
  const { t } = useI18n();
  const seen = useRef({ score, owner });
  const [gain, setGain] = useState<{ by: number; to: number; key: number; undo: string | null } | null>(null);
  useEffect(() => {
    const before = seen.current;
    seen.current = { score, owner };
    if (score < before.score) setGain(null);
    if (!owner || before.owner !== owner || score <= before.score) return;
    const task = lastTask.current;
    lastTask.current = null;
    setGain({ by: score - before.score, to: score, key: Date.now(), undo: task && Date.now() - task.at < 1500 ? task.id : null });
  }, [score, owner]);
  useEffect(() => { if (!gain) return; const timer = window.setTimeout(() => setGain(null), gain.undo ? 7000 : 3400); return () => window.clearTimeout(timer); }, [gain]);
  return <div className="score-toast-area" role="status">{gain && <div className={`score-toast ${gain.undo ? "has-undo" : ""}`} key={gain.key}><span><Icon name="check"/></span><b>+{gain.by}</b>{t("Your score is now {n}", { n: gain.to })}{gain.undo && <button type="button" onClick={() => { onUndo(gain.undo!); setGain(null); }}>{t("Undo")}</button>}</div>}</div>;
}
