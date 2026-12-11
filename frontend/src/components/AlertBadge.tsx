import { useTranslation } from "react-i18next";
import type { Severity } from "../types/api";

interface Props {
  count: number;
  /** Highest severity among the counted alerts (drives colour). */
  severity?: Severity;
}

/** Count chip; renders a muted zero rather than nothing, so "no alerts" is explicit. */
export default function AlertBadge({ count, severity = "warning" }: Props) {
  const { t } = useTranslation();
  const label = t("alerts.count", { count });
  return (
    <span className={`alert-badge ${count > 0 ? `alert-badge--${severity}` : "alert-badge--none"}`} aria-label={label} title={label}>
      {count}
    </span>
  );
}
