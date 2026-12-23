import { useEffect, useRef, useState } from "react";
import { useI18n } from "../lib/i18n";
import Icon from "./Icon";

/** A brief "+6" whenever finishing something raises the score. `owner` changes (or is null) while a household loads, which never counts as progress. */
export default function ScoreToast({ score, owner }: { score: number; owner: string | null }) {
  const { t } = useI18n();
  const seen = useRef({ score, owner });
  const [gain, setGain] = useState<{ by: number; to: number; key: number } | null>(null);
  useEffect(() => {
    const before = seen.current;
    seen.current = { score, owner };
    if (!owner || before.owner !== owner || score <= before.score) return;
    setGain({ by: score - before.score, to: score, key: Date.now() });
  }, [score, owner]);
  useEffect(() => { if (!gain) return; const timer = window.setTimeout(() => setGain(null), 3400); return () => window.clearTimeout(timer); }, [gain]);
  return <div className="score-toast-area" role="status">{gain && <div className="score-toast" key={gain.key}><span><Icon name="check"/></span><b>+{gain.by}</b>{t("Your score is now {n}", { n: gain.to })}</div>}</div>;
}
