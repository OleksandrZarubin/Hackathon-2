import { useTranslation } from "react-i18next";
import type { ServiceStatus } from "../domain/resources";

/** Glyph + text: status is never conveyed by colour alone. */
const GLYPH: Record<ServiceStatus, string> = {
  ok: "✓",
  degraded: "!",
  critical: "✕",
  offline: "○",
  unknown: "?",
  not_applicable: "–",
};

interface Props {
  status: ServiceStatus;
  size?: "sm" | "lg";
}

export default function StatusBadge({ status, size = "sm" }: Props) {
  const { t } = useTranslation();
  return (
    <span className={`status-badge status-badge--${status} status-badge--${size}`} data-status={status}>
      <span aria-hidden="true" className="status-badge__glyph">
        {GLYPH[status]}
      </span>
      {t(`common.status.${status}`)}
    </span>
  );
}
