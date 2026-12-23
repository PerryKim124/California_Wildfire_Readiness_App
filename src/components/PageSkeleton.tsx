import { useI18n } from "../lib/i18n";

/** Shown while a signed-in household loads, so its page never flashes sample data. */
export default function PageSkeleton() {
  const { t } = useI18n();
  return <div className="skeleton" role="status" aria-label={t("Loading your household…")}>
    <i className="sk-title"/><i className="sk-line"/><div><i/><i/><i/></div><div className="sk-two"><i/><i/></div>
  </div>;
}
