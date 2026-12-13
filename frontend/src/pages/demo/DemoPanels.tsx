/** Sections of the Demo workspace. Each shows API data or says why there is none. */
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { getApiMode } from "../../api/client";
import AnimatedNumber from "../../components/AnimatedNumber";
import { EventIcon } from "../../components/EventBits";
import Modal from "../../components/Modal";
import { AutonomyValue, OptimizationPlanPanel, PlanConfirmation, ResourceAutonomyPanel, StrategyComparisonPanel, type PanelState } from "../../components/OptimizerPanels";
import { ErrorState } from "../../components/states";
import TargetSelect from "../../components/TargetSelect";
import TelemetryChart from "../../components/TelemetryChart";
import { formatQuantity } from "../../domain/format";
import { safePlan } from "../../domain/optimizer";
import { buildChartSections, latestValue, type ChartGroup } from "../../domain/quantities";
import { energyReserve, indoorTemperature, RESIDENT_SERVICES, resourcesByKind, serviceView, type ServiceStatus } from "../../domain/resources";
import { useEventText } from "../../hooks/useEventText";
import type { Optimizer } from "../../hooks/useOptimizer";
import { useLocalized } from "../../i18n/localized";
import type { EventJournalEntry, ObjectDetail, RuntimeStateResponse, StrategyOutcome, TimeSeriesChannel } from "../../types/api";

// --- Key figures: one strip under the digital twin ----------------------------

export function MetricCards({ detail, channels, live }: { detail: ObjectDetail | null; channels: TimeSeriesChannel[]; live: boolean }) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  const q = (v: number, unit: string) => formatQuantity(v, unit, lang, t);
  const kinds = detail ? resourcesByKind(detail) : null;
  const energy = detail ? energyReserve(detail) : null;
  const storage = (kind: "water" | "fuel") => kinds?.get(kind)?.[0] ?? null;
  const [water, fuel] = [storage("water"), storage("fuel")];
  const load = live ? latestValue(channels, "load_power_kw") : null;
  const served = live ? latestValue(channels, "served_power_kw") : null;
  const indoor = detail ? indoorTemperature(detail, channels) : null;
  const outdoor = live ? latestValue(channels, "outdoor_temperature_c") : null;
  const ofCapacity = (r: { capacity: number | null; unit: string } | null) => (r?.capacity ? t("workspace.metric.ofCapacity", { value: q(r.capacity, r.unit) }) : null);
  const missing = t(live || !detail ? "common.noData" : "workspace.metric.needsRun");

  const cards: { id: "battery" | "load" | "water" | "temperature" | "fuel"; value: { value: number; unit: string } | null; note: string; status?: string }[] = [
    { id: "battery", value: energy && { value: energy.ratio * 100, unit: "%" }, note: ofCapacity(energy) ?? t("common.status.not_applicable"), status: energy?.status },
    { id: "load", value: load, note: served ? t("workspace.metric.served", { value: q(served.value, served.unit) }) : missing, status: load && served && served.value < load.value - 0.05 ? "degraded" : undefined },
    { id: "water", value: water && { value: water.level, unit: water.unit }, note: ofCapacity(water) ?? t("common.status.not_applicable"), status: water?.status },
    { id: "temperature", value: indoor, note: outdoor ? t("workspace.metric.outdoor", { value: q(outdoor.value, outdoor.unit) }) : missing },
    { id: "fuel", value: fuel && { value: fuel.level, unit: fuel.unit }, note: ofCapacity(fuel) ?? t("common.status.not_applicable"), status: fuel?.status },
  ];

  return (
    <dl className="metrics" aria-busy={!detail}>
      {cards.map((c) => (
        <div key={c.id} className={`metric ${c.status && c.status !== "ok" ? `metric--${c.status}` : ""}`}>
          <dt>{t(`workspace.metric.${c.id}`)}</dt>
          <dd className="metric__value">{c.value ? <AnimatedNumber value={c.value.value} format={(v) => q(v, c.value!.unit)} /> : t("common.notAvailable")}</dd>
          <dd className="muted">{detail ? c.note : t("common.notAvailable")}</dd>
        </div>
      ))}
    </dl>
  );
}

// --- Service availability --------------------------------------------------

const SERVICE_TEXT: Partial<Record<ServiceStatus, "available" | "limited" | "stopped">> = { ok: "available", degraded: "limited", critical: "stopped", offline: "stopped" };

export function ServicesCard({ detail, runtime }: { detail: ObjectDetail | null; runtime: RuntimeStateResponse | null }) {
  const { t } = useTranslation();
  return (
    <section className="demo-section" aria-labelledby="ws-services">
      <h2 id="ws-services" className="demo-section__title">
        {t("workspace.services.title")}
      </h2>
      {detail ? (
        <ul className="service-list">
          {RESIDENT_SERVICES.map((id) => {
            const { status } = serviceView(detail, id, runtime?.services);
            const key = SERVICE_TEXT[status];
            return (
              <li key={id}>
                <span>{t(`service.${id}`)}</span>
                <span key={status} className={`service-list__state service-list__state--${key ?? "none"}`}>
                  {key ? t(`workspace.services.${key}`) : t(`common.status.${status}`)}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="muted small">{t("common.noData")}</p>
      )}
    </section>
  );
}

// --- Telemetry ---------------------------------------------------------------

const GROUPS = ["supply", "consumption", "battery", "water", "fuel", "temperature", "voltage"] as const satisfies readonly ChartGroup[];

export function TelemetrySection({ channels, group, onGroup, live, markers }: { channels: TimeSeriesChannel[]; group: ChartGroup; onGroup: (g: ChartGroup) => void; live: boolean; markers: number[] }) {
  const { t } = useTranslation();
  const sections = buildChartSections(channels).filter((s) => s.group === group);
  return (
    <section className="demo-telemetry" aria-labelledby="ws-telemetry">
      <div className="row-between">
        <h2 id="ws-telemetry" className="demo-section__title">
          {t("workspace.telemetry.title")}
        </h2>
        <select aria-label={t("workspace.telemetry.category")} value={group} onChange={(e) => onGroup(e.target.value as ChartGroup)}>
          {GROUPS.map((g) => (
            <option key={g} value={g}>
              {t(`workspace.telemetry.tab.${g}`)}
            </option>
          ))}
        </select>
      </div>
      <div key={group} className="tab-panel">
        {sections.length ? (
          sections.map((s) => <TelemetryChart key={s.unit} bare title={t(`charts.group.${s.group}`)} section={s} markers={markers} height={200} />)
        ) : (
          <p className="muted small">{t(live ? "charts.noPoints" : "workspace.waiting")}</p>
        )}
      </div>
      {markers.length > 0 && sections.length > 0 && <p className="muted small">{t("workspace.telemetry.events")}</p>}
    </section>
  );
}

// --- Alerts ------------------------------------------------------------------

/** The journal has its own page; here only the worst open alert and the way there. */
export function AlertStrip({ events }: { events: EventJournalEntry[] | null }) {
  const { t } = useTranslation();
  const text = useEventText();
  const open = (events ?? []).filter((e) => e.status === "active" && e.severity !== "info");
  const top = open.find((e) => e.severity === "critical") ?? open[0];
  return (
    <div className={`alert-strip ${top ? `alert-strip--${top.severity}` : ""}`}>
      {top && (
        <p role="status">
          <EventIcon code={top.code} /> <strong>{t(`common.severity.${top.severity}`)}.</strong> {text(top.code, top.message)}
        </p>
      )}
      <Link to="/events" className="small">
        {open.length ? t("workspace.journal.open", { count: open.length }) : t("workspace.journal.title")}
      </Link>
    </div>
  );
}

// --- Forecast and optimizer -----------------------------------------------------

/** Loading / error / reason, shared by the analytics sections. */
function PanelBody<T>({ state, live, idle, children }: { state: PanelState<T>; live: boolean; idle?: string; children: (data: T) => ReactNode }) {
  const { t } = useTranslation();
  if (state.data) return <>{children(state.data)}</>;
  if (state.loading)
    return (
      <p className="state state--loading" role="status">
        <span className="spinner" aria-hidden="true" /> {t("optimizer.computing")}
      </p>
    );
  if (state.error) return <ErrorState error={state.error} inline />;
  // Demo data keeps its own reason: it must not read as "just not started yet".
  if (!live && getApiMode() !== "mock") return <p className="muted small">{t("workspace.waiting")}</p>;
  return <p className="muted small">{(live && getApiMode() !== "mock" ? idle : undefined) ?? state.reason ?? t("common.unavailable")}</p>;
}

interface AnalyticsProps {
  opt: Optimizer;
  live: boolean;
}

export function AutonomySection({ opt, live }: AnalyticsProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <section className="demo-section" aria-labelledby="ws-autonomy">
      <h2 id="ws-autonomy" className="demo-section__title" title={t("workspace.autonomy.note")}>
        {t("workspace.autonomy.title")}
      </h2>
      <PanelBody state={opt.forecast} live={live}>
        {({ metrics: m }) => (
          <>
            <p className="demo-autonomy">
              <AutonomyValue value={m.overall} horizonMinutes={m.horizon_minutes} />
            </p>
            {m.limiting_factor && <p>{t("workspace.autonomy.limiting", { name: t(`forecast.subsystem.${m.limiting_factor}`) })}</p>}
            <button type="button" className="button--small" onClick={() => setOpen(true)}>
              {t("workspace.autonomy.details")}
            </button>
          </>
        )}
      </PanelBody>
      <Modal open={open} onClose={() => setOpen(false)} title={t("workspace.autonomy.title")}>
        <p className="muted small">{t("workspace.autonomy.note")}</p>
        <ResourceAutonomyPanel state={opt.forecast} />
      </Modal>
    </section>
  );
}

export function PlanSection({ opt, live }: AnalyticsProps) {
  const { t } = useTranslation();
  const { lang, loc } = useLocalized();
  const [open, setOpen] = useState(false);
  return (
    <section className="demo-section" aria-labelledby="ws-plan">
      <h2 id="ws-plan" className="demo-section__title">
        {t("workspace.plan.title")}
      </h2>
      <PanelBody state={opt.plan} live={live} idle={t("workspace.plan.idle")}>
        {(plan) => {
          const shed = safePlan(plan.actions).actions.filter((a) => a.action === "shed");
          return (
            <>
              <p>
                <span className={`plan-status plan-status--${plan.status}`}>{t(`optimizer.status.${plan.status}`)}</span>
              </p>
              {plan.status === "partial_solution" && <p className="text-warning small">{t("optimizer.partialWarning")}</p>}
              {shed.length ? (
                <details>
                  <summary>{t("workspace.plan.count", { count: shed.length })}</summary>
                  <ul className="plain-list small">
                    {shed.map((a) => (
                      <li key={a.consumer_id}>{t("optimizer.recommendShed", { name: loc(opt.consumerNames[a.consumer_id]) || a.consumer_id, saving: formatQuantity(a.estimated_power_saving_kw, "kW", lang, t) })}</li>
                    ))}
                  </ul>
                </details>
              ) : (
                <p className="muted small">{t("optimizer.noRecommendations")}</p>
              )}
              <p className="small">
                {t("optimizer.withPlan")}: <AutonomyValue value={plan.resulting_metrics.overall} horizonMinutes={plan.resulting_metrics.horizon_minutes} />
              </p>
              <button type="button" className="button--small" onClick={() => setOpen(true)}>
                {t("workspace.plan.details")}
              </button>
            </>
          );
        }}
      </PanelBody>
      {opt.enabled && (
        <div className="inline-form">
          <TargetSelect opt={opt} />
          <button type="button" disabled={opt.plan.loading} aria-busy={opt.plan.loading} onClick={() => void opt.computePlan()}>
            {opt.plan.data ? t("optimizer.recompute") : t("optimizer.computePlan")}
          </button>
        </div>
      )}
      {opt.enabled && opt.plan.data && <PlanConfirmation bare plan={opt.plan.data} />}
      <Modal open={open} onClose={() => setOpen(false)} title={t("workspace.plan.title")}>
        <OptimizationPlanPanel state={opt.plan} consumerNames={opt.consumerNames} />
      </Modal>
    </section>
  );
}

export function StrategySection({ opt, live }: AnalyticsProps) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  const [open, setOpen] = useState(false);
  const row = (o: StrategyOutcome) => (
    <li key={o.strategy} className={o.strategy === "C" ? "strategies__seac" : undefined}>
      <div className="row-between">
        <span>{t(`optimizer.strategyName.${o.strategy}`)}</span>
        <AutonomyValue value={o.metrics.overall} horizonMinutes={o.metrics.horizon_minutes} />
      </div>
      {o.metrics.unserved_critical_kwh > 0 && <span className="small text-critical">{t("workspace.strategy.unserved", { value: formatQuantity(o.metrics.unserved_critical_kwh, "kWh", lang, t) })}</span>}
    </li>
  );
  return (
    <section className="demo-section" aria-labelledby="ws-strategy">
      <h2 id="ws-strategy" className="demo-section__title" title={t("workspace.strategy.note")}>
        {t("optimizer.strategies")}
      </h2>
      <PanelBody state={opt.comparison} live={live} idle={t("workspace.strategy.idle")}>
        {(c) => (
          <>
            <ul className="strategies">{c.outcomes.map(row)}</ul>
            <button type="button" className="button--small" onClick={() => setOpen(true)}>
              {t("workspace.details")}
            </button>
          </>
        )}
      </PanelBody>
      {opt.enabled && (
        <button type="button" disabled={opt.comparison.loading} aria-busy={opt.comparison.loading} onClick={() => void opt.compare()}>
          {t("optimizer.compare")}
        </button>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={t("optimizer.strategies")}>
        <StrategyComparisonPanel state={opt.comparison} />
      </Modal>
    </section>
  );
}
