/**
 * Object Analytics — one object in depth: resources, telemetry charts,
 * consumers (runtime state of the active run), equipment, maintenance,
 * alerts, forecast & optimization (backend B3/B4, see OptimizerSection) and
 * the ML anomaly score slot.
 *
 * Telemetry: GET /objects/{id}/timeseries (B2: real history of the active
 * run; empty for other objects), falling back to detail.timeseries.
 * Sections without data say so; nothing is fabricated.
 */
import { useMemo } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import AlertBadge from "../../components/AlertBadge";
import AutonomyIndicator from "../../components/AutonomyIndicator";
import ConsumersTable from "../../components/ConsumersTable";
import DataFreshness from "../../components/DataFreshness";
import ObjectSelector from "../../components/ObjectSelector";
import LiveStateNote from "../../components/LiveStateNote";
import PlaceholderPanel from "../../components/PlaceholderPanel";
import QueryState from "../../components/QueryState";
import ResourceCard from "../../components/ResourceCard";
import StatusBadge from "../../components/StatusBadge";
import TelemetryChart from "../../components/TelemetryChart";
import { EmptyState } from "../../components/states";
import { formatDateTime, formatNumber } from "../../domain/format";
import { buildChartSections, CHART_GROUPS, timeBaseOf, withRequiredSections, type ChartGroup } from "../../domain/quantities";
import { severityRank } from "../../domain/status";
import { POLL, useApiQuery } from "../../hooks/useApiQuery";
import { rememberObject, SELECTED_OBJECT_KEY } from "../../hooks/useSelectedObject";
import { useLocalized } from "../../i18n/localized";
import type { ConsumerState, ObjectDetail, RuntimeStateResponse, TimeSeriesChannel } from "../../types/api";
import OptimizerSection from "./OptimizerSection";

/** Sections that are always shown (as "unavailable" when the object has no such data). */
const REQUIRED_SECTIONS: ChartGroup[] = CHART_GROUPS.filter((g) => g !== "connectivity");
/** Backend max is 1000 samples; 480 covers the 8 h extended-outage scenario at 1-minute steps. */
const TIMESERIES_LIMIT = 480;
/** Runtime consumers (contract) in the shape of the consumers table; demands are not part of runtime state. */
const runtimeConsumers = (rt: RuntimeStateResponse): ConsumerState[] =>
  rt.consumers.map((c) => ({ id: c.consumer_id, name: c.name, priority: c.priority, sheddable: c.sheddable, demands: [], powered: c.served }));

function fallbackObjectId(): string | null {
  try {
    return globalThis.localStorage?.getItem(SELECTED_OBJECT_KEY) ?? null;
  } catch {
    return null;
  }
}

export default function AnalyticsPage() {
  const { objectId: routeId } = useParams<{ objectId: string }>();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const list = useApiQuery(() => api.listObjects(), []);

  const remembered = fallbackObjectId();
  const objectId = routeId ?? (list.data?.some((o) => o.id === remembered) ? remembered : (list.data?.[0]?.id ?? null));

  const detail = useApiQuery(() => api.getObject(objectId ?? ""), [objectId], { pollMs: POLL.live, enabled: !!objectId });
  const series = useApiQuery(() => api.getTimeseries(objectId ?? "", { limit: TIMESERIES_LIMIT }), [objectId], { pollMs: POLL.live, enabled: !!objectId });
  const sim = useApiQuery(() => api.simulationStatus(), [], { pollMs: POLL.live });
  const active = !!objectId && !!sim.data?.scenario_id && sim.data.object_id === objectId;
  const runtime = useApiQuery(() => api.getRuntimeState(), [objectId, active], { pollMs: POLL.live, enabled: active });

  const onSelect = (id: string) => {
    if (!id) return;
    rememberObject(id);
    navigate(`/analytics/${encodeURIComponent(id)}`);
  };

  return (
    <section className="page">
      <header className="page__header">
        <h1>{t("analytics.title")}</h1>
        <ObjectSelector value={objectId} onChange={onSelect} />
      </header>

      {list.data && list.data.length === 0 ? (
        <EmptyState title={t("resident.noObjects")} />
      ) : !objectId ? (
        <QueryState loading={list.loading} error={list.error} hasData={false} onRetry={list.refresh}>
          <p className="muted">{t("analytics.selectPrompt")}</p>
        </QueryState>
      ) : (
        <QueryState loading={detail.loading} error={detail.error} hasData={detail.data !== null} onRetry={detail.refresh}>
          <LiveStateNote objectId={objectId} />
          {detail.data && (
            <ObjectAnalytics
              detail={detail.data}
              channels={series.data && series.data.length > 0 ? series.data : detail.data.timeseries}
              seriesLoading={series.loading}
              seriesError={series.error}
              active={active}
              runtime={active && runtime.data?.object_id === objectId ? runtime.data : null}
            />
          )}
          <DataFreshness updatedAt={detail.updatedAt} isStale={detail.isStale || series.isStale} pollMs={detail.pollMs} />
        </QueryState>
      )}
    </section>
  );
}

interface AnalyticsProps {
  detail: ObjectDetail;
  channels: TimeSeriesChannel[];
  seriesLoading: boolean;
  seriesError: unknown;
  active: boolean;
  runtime: RuntimeStateResponse | null;
}

function ObjectAnalytics({ detail, channels, seriesLoading, seriesError, active, runtime }: AnalyticsProps) {
  const { t } = useTranslation();
  const { lang, loc } = useLocalized();


  const shown = useMemo(() => withRequiredSections(buildChartSections(channels), REQUIRED_SECTIONS), [channels]);
  const timeBase = timeBaseOf(channels);

  const consumers = detail.consumers ?? (runtime ? runtimeConsumers(runtime) : undefined);
  const alerts = [...detail.alerts].sort((a, b) => severityRank(b.severity) - severityRank(a.severity));

  return (
    <>
      <div className="analytics-head">
        <div>
          <h2>{loc(detail.name)}</h2>
          <p className="muted">{loc(detail.description)}</p>
        </div>
        <div className="analytics-head__meta">
          <StatusBadge status={detail.status} size="lg" />
          <AutonomyIndicator autonomy={detail.autonomy_hours} />
          <span>
            {t("analytics.activeAlerts")} <AlertBadge count={alerts.filter((a) => !a.acknowledged).length} severity={alerts[0]?.severity} />
          </span>
        </div>
      </div>

      <section className="section" aria-labelledby="an-resources">
        <h3 id="an-resources">{t("analytics.resources")}</h3>
        {detail.resources.length === 0 ? (
          <p className="muted">{t("analytics.noResources")}</p>
        ) : (
          <div className="card-grid">
            {detail.resources.map((r) => (
              <ResourceCard key={r.resource_id} resource={r} />
            ))}
          </div>
        )}
      </section>

      <section className="section" aria-labelledby="an-telemetry">
        <h3 id="an-telemetry">{t("analytics.telemetry")}</h3>
        {seriesError && channels.length === 0 ? <p className="muted">{t("charts.loadFailed")}</p> : null}
        {timeBase === "simMinutes" && <p className="muted small">{t("charts.simTimeNote")}</p>}
        <div className="chart-grid">
          {shown.map((s) =>
            s.channels.length > 0 ? (
              <TelemetryChart key={`${s.group}|${s.unit}`} title={t(`charts.group.${s.group}`)} section={s} timeBase={timeBase} />
            ) : (
              <figure key={s.group} className="chart chart--empty">
                <figcaption className="chart__title">{t(`charts.group.${s.group}`)}</figcaption>
                <p className="muted">{seriesLoading ? t("common.loading") : t("charts.unavailable")}</p>
              </figure>
            ),
          )}
        </div>
      </section>

      <section className="section" aria-labelledby="an-consumers">
        <h3 id="an-consumers">{t("consumers.title")}</h3>
        {consumers ? (
          consumers.length ? (
            <ConsumersTable consumers={consumers} resources={detail.resources} />
          ) : (
            <p className="muted">{t("consumers.none")}</p>
          )
        ) : (
          <p className="muted">{t("consumers.unavailable")}</p>
        )}
      </section>

      <div className="two-col">
        <section className="section" aria-labelledby="an-equipment">
          <h3 id="an-equipment">{t("equipment.title")}</h3>
          {detail.equipment ? (
            <ul className="plain-list">
              {detail.equipment.map((e) => (
                <li key={e.id} className="row-between">
                  <span>
                    {loc(e.name)} <span className="muted small">({t(`equipmentType.${e.type}`)})</span>
                  </span>
                  <StatusBadge status={e.status} />
                </li>
              ))}
            </ul>
          ) : runtime ? (
            <ul className="plain-list" aria-label={t("equipment.services")}>
              {Object.entries(runtime.services).map(([id, on]) => (
                <li key={id} className="row-between">
                  <code className="small">{id}</code>
                  <StatusBadge status={on ? "ok" : "offline"} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t("equipment.unavailable")}</p>
          )}
        </section>

        <section className="section" aria-labelledby="an-maintenance">
          <h3 id="an-maintenance">{t("maintenance.title")}</h3>
          {detail.maintenance ? (
            detail.maintenance.length ? (
              <ul className="plain-list">
                {detail.maintenance.map((m) => (
                  <li key={m.id}>
                    {loc(m.message)} — <span className={m.overdue ? "text-critical" : "muted"}>{m.overdue ? t("maintenance.overdue") : t("maintenance.due", { date: formatDateTime(m.due_at, lang) })}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">{t("maintenance.none")}</p>
            )
          ) : (
            <p className="muted">{t("maintenance.unavailable")}</p>
          )}
        </section>
      </div>

      <section className="section" aria-labelledby="an-alerts">
        <h3 id="an-alerts">{t("analytics.alerts")}</h3>
        {alerts.length === 0 ? (
          <p className="muted">{t("resident.noAlerts")}</p>
        ) : (
          <ul className="alert-list">
            {alerts.map((a) => (
              <li key={a.id} className={`alert-list__item alert-list__item--${a.severity}`}>
                <strong>{t(`common.severity.${a.severity}`)}</strong> {loc(a.message)} <code className="small">{a.code}</code>
                <span className="muted small"> · {formatDateTime(a.raised_at, lang)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <OptimizerSection key={detail.id} objectId={detail.id} active={active} runtime={runtime} />

      <div className="card-grid card-grid--wide">
        {typeof detail.anomaly_score === "number" ? (
          <section className="card" aria-label={t("placeholder.anomaly.title")}>
            <h3 className="card__title">{t("placeholder.anomaly.title")}</h3>
            <p className="hero-card__value">{formatNumber(detail.anomaly_score, lang, 2)}</p>
            <p className="muted small">{t("placeholder.anomaly.advisory")}</p>
          </section>
        ) : (
          <PlaceholderPanel title={t("placeholder.anomaly.title")} reason={t("placeholder.anomaly.reason")} />
        )}
      </div>
    </>
  );
}
