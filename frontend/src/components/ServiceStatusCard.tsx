import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ServiceId, ServiceStatus } from "../domain/resources";
import StatusBadge from "./StatusBadge";

interface Props {
  service: ServiceId | "temperature" | "energy";
  /** null = a plain reading with no health classification (no badge — never an implied "OK"). */
  status: ServiceStatus | null;
  /** Main reading, e.g. "84%" or "20.5 °C". */
  value?: ReactNode;
  /** Extra line under the value. */
  detail?: ReactNode;
}

/**
 * Resident-facing service tile. "not_applicable" and "unknown" render as
 * such — a missing subsystem is never shown as healthy.
 */
export default function ServiceStatusCard({ service, status, value, detail }: Props) {
  const { t } = useTranslation();
  const muted = status === "not_applicable" || status === "unknown";
  return (
    <article className={`card service-card service-card--${status ?? "reading"} ${muted ? "service-card--muted" : ""}`} aria-label={t(`service.${service}`)}>
      <h3 className="card__title">{t(`service.${service}`)}</h3>
      {status ? <StatusBadge status={status} size="lg" /> : <p className="muted small">{t("service.readingOnly")}</p>}
      {!muted && value !== undefined && <p className="service-card__value">{value}</p>}
      {muted && <p className="muted small">{t(status === "unknown" ? "service.unknownHint" : "service.notApplicableHint")}</p>}
      {!muted && detail && <p className="muted small">{detail}</p>}
    </article>
  );
}
