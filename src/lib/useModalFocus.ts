import { useEffect, useRef } from "react";

/** Moves keyboard focus into a modal when it opens, keeps Tab inside it, and puts focus back on close. */
export function useModalFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const modal = ref.current;
    if (!modal) return;
    const before = document.activeElement as HTMLElement | null;
    modal.tabIndex = -1;
    modal.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const items = [...modal.querySelectorAll<HTMLElement>("a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)")].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1], at = document.activeElement;
      if (e.shiftKey && (at === first || at === modal)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    };
    modal.addEventListener("keydown", key);
    return () => { modal.removeEventListener("keydown", key); if (before?.isConnected) before.focus({ preventScroll: true }); };
  }, []);
  return ref;
}
