/**
 * Resident Dashboard — public board for ONE selected object.
 * Shows only what the object actually has; missing subsystems are
 * "not applicable", unknown data is "unavailable" — never "OK".
 * Functional layout only: the designer owns the final look of this screen.
 *
 * Backend B2: indoor temperature comes from the timeseries endpoint (live
 * detail carries no telemetry); live detail has no alert list, so recent
 * warning/critical journal events for the object are shown as well.
 */
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import AlertBadge from "../../components/AlertBadge";
import { EventIcon, EventStatusBadge } from "../../components/EventBits";
import { useEventText } from "../../hooks/useEventText";
import AutonomyIndicator from "../../components/AutonomyIndicator";
import DataFreshness from "../../components/DataFreshness";
import LiveStateNote from "../../components/LiveStateNote";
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
import type { EventJournalEntry, ObjectDetail, TimeSeriesChannel } from "../../types/api";

const SERVICES: ServiceId[] = ["water", "heat", "connectivity", "elevator"];
const RECENT_EVENTS = 5;

export default function ResidentPage() {
  const { t } = useTranslation();
  const { lang, loc } = useLocalized();
  const list = useApiQuery(() => api.listObjects(), []);
  const { selectedId, select } = useSelectedObject(list.data);
  const detail = useApiQuery(() => api.getObject(selectedId ?? ""), [selectedId], { pollMs: POLL.live, enabled: !!selectedId });
  const telemetry = useApiQuery(() => api.getTimeseries(selectedId ?? "", { resource: "indoor_temperature_c", limit: 1 }), [selectedId], { pollMs: POLL.live, enabled: !!selectedId });
  // Runtime state (consumers/equipment powered) exists only for the active run's object.
  const sim = useApiQuery(() => api.simulationStatus(), [], { pollMs: POLL.live });
  const active = !!selectedId && !!sim.data?.scenario_id && sim.data.object_id === selectedId;
  // Recent events: this run's when the object is live, otherwise its history.
  const runId = active ? (sim.data?.simulation_run_id ?? undefined) : undefined;
  const events = useApiQuery(() => api.listEvents({ object_id: selectedId ?? "", simulation_run_id: runId, limit: 500 }), [selectedId, runId], { pollMs: POLL.events, enabled: !!selectedId });
  const runtime = useApiQuery(() => api.getRuntimeState(), [selectedId, active], { pollMs: POLL.live, enabled: active });
  const services = active && runtime.data?.object_id === selectedId ? runtime.data.services : null;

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
          {selectedId && <LiveStateNote objectId={selectedId} />}
          {detail.data && <ResidentBoard detail={detail.data} channels={telemetry.data ?? []} events={events.data} services={services} lang={lang} loc={loc} />}
          <DataFreshness updatedAt={detail.updatedAt} isStale={detail.isStale} pollMs={detail.pollMs} />
        </QueryState>
      )}
    </section>
  );
}

interface BoardProps {
  detail: ObjectDetail;
  channels: TimeSeriesChannel[];
  /** null while loading / unavailable. */
  events: EventJournalEntry[] | null;
  /** Runtime equipment state of the active run, if this object is it. */
  services: Record<string, boolean> | null;
  lang: ReturnType<typeof useLocalized>["lang"];
  loc: ReturnType<typeof useLocalized>["loc"];
}

function ResidentBoard({ detail, channels, events, services, lang, loc }: BoardProps) {
  const { t } = useTranslation();
  const reserve = energyReserve(detail);
  const temp = indoorTemperature(detail, [...channels, ...detail.timeseries]);
  const recent = (events ?? []).filter((e) => e.severity !== "info").slice(0, RECENT_EVENTS);
  const eventText = useEventText();
  // Ongoing conditions (active or acknowledged — acknowledging never resolves).
  const important = detail.alerts.filter((a) => a.status !== "resolved" && a.severity !== "info").sort((a, b) => severityRank(b.severity) - severityRank(a.severity));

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
          const view = serviceView(detail, id, services);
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
          status={temp ? temp.status : "unknown"}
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
                <EventIcon code={a.type} /> <strong>{t(`common.severity.${a.severity}`)}</strong> {eventText(a.reason_code, a.message)}
                <span className="muted small"> · {formatDateTime(a.timestamp, lang)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="section" aria-labelledby="resident-events">
        <h3 id="resident-events">{t("resident.recentEvents")}</h3>
        {events === null ? (
          <p className="muted">{t("common.unavailable")}</p>
        ) : recent.length === 0 ? (
          <p className="muted">{t("resident.noRecentEvents")}</p>
        ) : (
          <ul className="alert-list">
            {recent.map((e) => (
              <li key={e.id} className={`alert-list__item alert-list__item--${e.severity}`}>
                <EventIcon code={e.code} /> <strong>{t(`common.severity.${e.severity}`)}</strong> {eventText(e.code, e.message)} <EventStatusBadge status={e.status} />
                <span className="muted small"> · {formatDateTime(e.raised_at, lang)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
