import type { ReactNode } from "react";
import { useTranslatedChildren } from "../lib/i18n";

export default function Badge({ children, tone = "green" }: { children: ReactNode; tone?: "green" | "orange" | "blue" | "gray" }) {
  return <span className={`badge badge-${tone}`}>{useTranslatedChildren(children)}</span>;
}
