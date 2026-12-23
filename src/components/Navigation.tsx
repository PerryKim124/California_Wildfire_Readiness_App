import { useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useI18n } from "../lib/i18n";
import { hrefFor, pathForPage } from "../lib/router";
import Icon, { type IconName } from "./Icon";

// The menu, in groups that follow how people use the app: see where things stand, get
// ready, act when there's a fire, and learn. Page names stay the app's internal ids; LABELS
// holds the shorter names shown in the menu.
export const NAV_GROUPS: [string, [string, IconName][]][] = [
  ["Overview", [["Dashboard", "grid"], ["Progress", "chart"]]],
  ["Get ready", [["My Household", "home"], ["Preparedness Plan", "check"], ["Accessibility", "access"]]],
  ["During a fire", [["Wildfire Risk", "flame"], ["Evacuation", "route"]]],
  ["Learn", [["AI Readiness Advisor", "spark"], ["Emergency Decision Game", "game"]]],
];
const SETTINGS: [string, IconName] = ["Settings", "settings"];
export const PAGES: [string, IconName][] = [...NAV_GROUPS.flatMap(([, pages]) => pages), SETTINGS];
const LABELS: Record<string, string> = { "My Household": "Household", "Preparedness Plan": "My plan", "AI Readiness Advisor": "Advisor", "Emergency Decision Game": "Practice game" };
export const navLabel = (page: string) => LABELS[page] ?? page;
const BOTTOM: [string, string, IconName][] = [["Dashboard", "Dashboard", "grid"], ["Wildfire Risk", "Risk", "flame"], ["Evacuation", "Evacuation", "route"], ["Progress", "Progress", "chart"]];

/** Where the active link sits inside its list, so one marker can slide between links. */
function useMarker(active: string, axis: "x" | "y") {
  const list = useRef<HTMLElement>(null);
  const [box, setBox] = useState<{ at: number; size: number } | null>(null);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const measure = () => {
      const link = el.querySelector<HTMLElement>("[aria-current=page]");
      setBox(link && link.offsetWidth ? { at: axis === "y" ? link.offsetTop : link.offsetLeft, size: axis === "y" ? link.offsetHeight : link.offsetWidth } : null);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [active, axis]);
  const style = box ? (axis === "y" ? { transform: `translateY(${box.at}px)`, height: box.size } : { transform: `translateX(${box.at}px)`, width: box.size }) : { opacity: 0 };
  return [list, style] as const;
}

/** A real link (open in new tab works) that navigates in place on a normal click. */
export function PageLink({ page, active, onGo, children }: { page: string; active: boolean; onGo: (page: string) => void; children: ReactNode }) {
  const click = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onGo(page);
  };
  return <a href={hrefFor(pathForPage(page))} className={active ? "active" : ""} aria-current={active ? "page" : undefined} onClick={click}>{children}</a>;
}

export function SidebarNav({ active, onGo }: { active: string; onGo: (page: string) => void }) {
  const { t } = useI18n();
  const [list, marker] = useMarker(active, "y");
  const link = ([page, icon]: [string, IconName]) => <PageLink key={page} page={page} active={active === page} onGo={onGo}><Icon name={icon}/><span>{t(navLabel(page))}</span></PageLink>;
  return <nav ref={list} aria-label={t("Main menu")}>
    <i className="nav-marker" style={marker} aria-hidden="true"/>
    {NAV_GROUPS.map(([group, pages]) => <div className="nav-group" key={group} role="group" aria-label={t(group)}>
      <span className="nav-group-label" aria-hidden="true">{t(group)}</span>
      {pages.map(link)}
    </div>)}
    <div className="nav-group nav-group-end">{link(SETTINGS)}</div>
  </nav>;
}

export function BottomNav({ active, onGo, onMore }: { active: string; onGo: (page: string) => void; onMore: () => void }) {
  const { t } = useI18n();
  const [list, marker] = useMarker(active, "x");
  return <nav ref={list} className="bottom-nav" aria-label={t("Quick menu")}>
    <i className="nav-marker" style={marker} aria-hidden="true"/>
    {BOTTOM.map(([page, label, icon]) => <PageLink key={page} page={page} active={active === page} onGo={onGo}><Icon name={icon}/><span>{t(label)}</span></PageLink>)}
    <button type="button" onClick={onMore}><Icon name="menu"/><span>{t("More")}</span></button>
  </nav>;
}

export default SidebarNav;
