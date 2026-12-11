/**
 * Resident Dashboard — public board for ONE selected object.
 * Shows only what the object actually has; missing subsystems are
 * "not applicable", unknown data is "unavailable" — never "OK".
 * Functional layout; visual design arrives in F5.
 */
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import AlertBadge from "../../components/AlertBadge";
import AutonomyIndicator from "../../components/AutonomyIndicator";
import DataFreshness from "../../components/DataFreshness";
import ObjectSelector from "../../components/ObjectSelector";
import QueryState from "../../components/QueryState";
import ServiceStatusCard from "../../components/ServiceStatusCard";
import StatusBadge from "../../components/StatusBadge";
import { EmptyState } from "../../components/states";
import { formatDateTime, formatPercent, formatQuantity } from "../../domain/format";
import { energyReserve, fillRatio, indoorTemperature, serviceView, type ServiceId } from "../../domain/resources";
import { severityRank } from "../../domain/status";
import { POLL, useApiQuery } from "../../hooks/useApiQuery";
import { useSelectedObject } from "../../hooks/useSelectedObject";
import { useLocalized } from "../../i18n/localized";
import type { ObjectDetail } from "../../types/api";

const SERVICES: ServiceId[] = ["water", "heat", "connectivity", "elevator"];

export default function ResidentPage() {
  const { t } = useTranslation();
  const { lang, loc } = useLocalized();
  const list = useApiQuery(() => api.listObjects(), []);
  const { selectedId, select } = useSelectedObject(list.data);
  const detail = useApiQuery(() => api.getObject(selectedId ?? ""), [selectedId], { pollMs: POLL.live, enabled: !!selectedId });

  return (
    <section className="page page--resident">
      <header className="page__header">
        <h1>{t("resident.title")}</h1>
        <ObjectSelector value={selectedId} onChange={select} />
      </header>

      {list.data && list.data.length === 0 ? (
        <EmptyState title={t("resident.noObjects")} />
      ) : (
        <QueryState loading={detail.loading || list.loading} error={detail.error ?? list.error} hasData={detail.data !== null} onRetry={detail.refresh}>
          {detail.data && <ResidentBoard detail={detail.data} lang={lang} loc={loc} />}
          <DataFreshness updatedAt={detail.updatedAt} isStale={detail.isStale} pollMs={detail.pollMs} />
        </QueryState>
      )}
    </section>
  );
}

function ResidentBoard({ detail, lang, loc }: { detail: ObjectDetail; lang: ReturnType<typeof useLocalized>["lang"]; loc: ReturnType<typeof useLocalized>["loc"] }) {
  const { t } = useTranslation();
  const reserve = energyReserve(detail);
  const temp = indoorTemperature(detail);
  const important = detail.alerts.filter((a) => !a.acknowledged && a.severity !== "info").sort((a, b) => severityRank(b.severity) - severityRank(a.severity));

  return (
    <>
      <div className="resident-head">
        <h2>{loc(detail.name)}</h2>
        <StatusBadge status={detail.status} size="lg" />
      </div>

      <div className="resident-hero">
        <article className={`card hero-card hero-card--${reserve ? reserve.status : "not_applicable"}`} aria-label={t("resident.energyReserve")}>
          <h3 className="card__title">{t("resident.energyReserve")}</h3>
          {reserve ? (
            <>
              <p className="hero-card__value">{formatPercent(reserve.ratio, lang)}</p>
              <p className="muted">{t("resident.storedOf", { value: formatQuantity(reserve.level, reserve.unit, lang, t), capacity: formatQuantity(reserve.capacity, reserve.unit, lang, t) })}</p>
              <StatusBadge status={reserve.status} />
            </>
          ) : (
            <>
              <StatusBadge status="not_applicable" size="lg" />
              <p className="muted small">{t("resident.noStorage")}</p>
            </>
          )}
        </article>
        <article className="card hero-card">
          <AutonomyIndicator autonomy={detail.autonomy_hours} size="lg" />
        </article>
      </div>

      <div className="card-grid">
        {SERVICES.map((id) => {
          const view = serviceView(detail, id);
          if (id === "elevator" && view.status === "not_applicable") return null; // object has no elevator
          const first = view.resources[0];
          const ratio = first ? fillRatio(first) : null;
          return (
            <ServiceStatusCard
              key={id}
              service={id}
              status={view.status}
              value={ratio !== null ? formatPercent(ratio, lang) : undefined}
              detail={view.resources.length > 0 ? view.resources.map((r) => loc(r.name)).join(", ") : view.equipment.map((e) => loc(e.name)).join(", ")}
            />
          );
        })}
        <ServiceStatusCard
          service="temperature"
          status={temp ? (temp.status ?? "ok") : "unknown"}
          value={temp ? formatQuantity(temp.value, temp.unit, lang, t) : undefined}
        />
      </div>

      <section className="section" aria-labelledby="resident-alerts">
        <h3 id="resident-alerts">
          {t("resident.importantAlerts")} <AlertBadge count={important.length} severity={important[0]?.severity} />
        </h3>
        {important.length === 0 ? (
          <p className="muted">{t("resident.noAlerts")}</p>
        ) : (
          <ul className="alert-list">
            {important.map((a) => (
              <li key={a.id} className={`alert-list__item alert-list__item--${a.severity}`}>
                <strong>{t(`common.severity.${a.severity}`)}</strong> {loc(a.message)}
                <span className="muted small"> · {formatDateTime(a.raised_at, lang)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
