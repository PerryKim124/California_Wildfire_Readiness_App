import type { ReactNode } from "react";
import { useTranslatedChildren } from "../lib/i18n";
import Icon, { type IconName } from "./Icon";

export default function Button({ children, variant = "primary", icon, onClick, disabled = false }: { children: ReactNode; variant?: "primary" | "secondary" | "ghost" | "danger"; icon?: IconName; onClick?: () => void; disabled?: boolean }) {
  const label = useTranslatedChildren(children);
  return <button className={`btn btn-${variant}`} onClick={onClick} disabled={disabled}>{icon && <Icon name={icon} size={16}/>}<span>{label}</span></button>;
}
