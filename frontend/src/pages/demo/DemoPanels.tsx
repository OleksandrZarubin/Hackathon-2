/** Cards of the Demo workspace. Each shows API data or says why there is none. */
import { useState, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import AnimatedNumber from "../../components/AnimatedNumber";
import { AcknowledgeButton, EventIcon } from "../../components/EventBits";
import Modal from "../../components/Modal";
import { AutonomyValue, OptimizationPlanPanel, PlanConfirmation, ResourceAutonomyPanel, type PanelState } from "../../components/OptimizerPanels";
import { ErrorState } from "../../components/states";
import TargetSelect from "../../components/TargetSelect";
import TelemetryChart from "../../components/TelemetryChart";
import { ML_EVENT_CODE } from "../../domain/events";
import { formatClock, formatQuantity } from "../../domain/format";
import { safePlan } from "../../domain/optimizer";
import { buildChartSections, latestValue, type ChartGroup } from "../../domain/quantities";
import { energyReserve, indoorTemperature, RESIDENT_SERVICES, resourcesByKind, serviceView, type ServiceStatus } from "../../domain/resources";
import { useNewIds, useSlidingIndicator } from "../../hooks/motion";
import { useEventText } from "../../hooks/useEventText";
import type { Optimizer } from "../../hooks/useOptimizer";
import { useLocalized } from "../../i18n/localized";
import type { EventJournalEntry, ObjectDetail, ResourceAutonomy, RuntimeStateResponse, StrategyOutcome, TimeSeriesChannel } from "../../types/api";

// --- Metric cards ---------------------------------------------------------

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
    <section className="card" aria-labelledby="ws-services">
      <h2 id="ws-services" className="card__title">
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

const TABS = ["supply", "consumption", "battery", "water", "fuel", "temperature", "voltage"] as const satisfies readonly ChartGroup[];

export function TelemetryCard({ channels, group, onGroup, live, markers }: { channels: TimeSeriesChannel[]; group: ChartGroup; onGroup: (g: ChartGroup) => void; live: boolean; markers: number[] }) {
  const { t, i18n } = useTranslation();
  const tabs = useSlidingIndicator<HTMLDivElement>('[aria-selected="true"]', `${group}|${i18n.language}`);
  const sections = buildChartSections(channels).filter((s) => s.group === group);
  const onKey = (e: React.KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const i = (TABS.findIndex((g) => g === group) + step + TABS.length) % TABS.length;
    onGroup(TABS[i]);
    (e.currentTarget.children[i] as HTMLElement).focus();
  };
  return (
    <section className="card" aria-labelledby="ws-telemetry">
      <h2 id="ws-telemetry" className="card__title">
        {t("workspace.telemetry.title")}
      </h2>
      <div ref={tabs} className="tabs" role="tablist" aria-labelledby="ws-telemetry" onKeyDown={onKey}>
        {TABS.map((g) => (
          <button key={g} type="button" role="tab" id={`tab-${g}`} aria-selected={g === group} aria-controls="ws-chart" tabIndex={g === group ? 0 : -1} onClick={() => onGroup(g)}>
            {t(`workspace.telemetry.tab.${g}`)}
          </button>
        ))}
      </div>
      <div id="ws-chart" role="tabpanel" aria-labelledby={`tab-${group}`} key={group} className="tab-panel">
        {sections.length ? (
          sections.map((s) => <TelemetryChart key={s.unit} bare title={t(`charts.group.${s.group}`)} section={s} markers={markers} height={230} />)
        ) : (
          <p className="muted empty-note">{t(live ? "charts.noPoints" : "workspace.scene.idle")}</p>
        )}
      </div>
      {markers.length > 0 && sections.length > 0 && <p className="muted small">{t("workspace.telemetry.events")}</p>}
    </section>
  );
}

// --- Journal -----------------------------------------------------------------

const JOURNAL_ROWS = 6;

/** Newest entry per code with a repeat count: flapping detectors do not push real alerts out. */
function groupByCode(events: readonly EventJournalEntry[]): { event: EventJournalEntry; count: number }[] {
  const map = new Map<string, { event: EventJournalEntry; count: number }>();
  for (const e of events) {
    const g = map.get(e.code);
    if (g) g.count++;
    else map.set(e.code, { event: e, count: 1 });
  }
  return [...map.values()];
}

export function JournalCard({ events, live, runId, onChanged }: { events: EventJournalEntry[] | null; live: boolean; runId: string; onChanged: () => Promise<void> }) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  const text = useEventText();
  const fresh = useNewIds(events?.map((e) => e.id) ?? null, runId);
  const rows = groupByCode(events ?? []).slice(0, JOURNAL_ROWS);
  return (
    <section className="card" aria-labelledby="ws-journal">
      <h2 id="ws-journal" className="card__title">
        {t("workspace.journal.title")}
      </h2>
      {rows.length === 0 ? (
        <p className="muted small">{!live ? t("workspace.journal.idle") : events ? t("workspace.journal.empty") : t("common.loading")}</p>
      ) : (
        <ul className="journal">
          {rows.map(({ event: e, count }) => (
            <li key={e.id} className={`journal__item journal__item--${e.severity} ${fresh.has(e.id) ? "is-new" : ""}`}>
              <EventIcon code={e.code} />
              <div>
                <p>
                  {text(e.code, e.message)} {count > 1 && <span className="muted">{t("workspace.journal.count", { count })}</span>}
                </p>
                <p className="muted small">
                  {formatClock(new Date(e.raised_at), lang)} · {t(`eventStatus.${e.status}`)}
                  {e.code === ML_EVENT_CODE && ` · ${t("ml.sourceMl")}`}
                </p>
              </div>
              {e.severity !== "info" && <AcknowledgeButton id={e.id} status={e.status} onDone={onChanged} />}
            </li>
          ))}
        </ul>
      )}
      <Link to="/events" className="small">
        {t("workspace.journal.all")}
      </Link>
    </section>
  );
}

// --- Forecast and optimizer -----------------------------------------------------

/** Loading / error / reason, shared by the compact cards. */
function PanelBody<T>({ state, children }: { state: PanelState<T>; children: (data: T) => ReactNode }) {
  const { t } = useTranslation();
  if (state.data) return <>{children(state.data)}</>;
  if (state.loading)
    return (
      <p className="state state--loading" role="status">
        <span className="spinner" aria-hidden="true" /> {t("optimizer.computing")}
      </p>
    );
  if (state.error) return <ErrorState error={state.error} inline />;
  return <p className="muted small">{state.reason ?? t("common.unavailable")}</p>;
}

/** Share of the horizon that is covered; "beyond the horizon" fills the bar. */
const coverage = (a: ResourceAutonomy, horizonMinutes: number) => (a.horizon_exceeded ? 1 : typeof a.hours === "number" ? Math.min((a.hours * 60) / horizonMinutes, 1) : 0);

function Bar({ value, tone }: { value: number; tone?: "accent" | "low" }) {
  return (
    <span className={`bar ${tone ? `bar--${tone}` : ""}`} aria-hidden="true">
      <i style={{ "--v": value } as CSSProperties} />
    </span>
  );
}

export function AutonomyCard({ opt }: { opt: Optimizer }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <section className="card" aria-labelledby="ws-autonomy">
      <h2 id="ws-autonomy" className="card__title">
        {t("workspace.autonomy.title")}
      </h2>
      <PanelBody state={opt.forecast}>
        {({ metrics: m }) => (
          <>
            <p className="hero-card__value">
              <AutonomyValue value={m.overall} horizonMinutes={m.horizon_minutes} />
            </p>
            {m.limiting_factor && <p>{t("workspace.autonomy.limiting", { name: t(`forecast.subsystem.${m.limiting_factor}`) })}</p>}
            <p className="muted small">{t("workspace.autonomy.note")}</p>
            <Bar value={coverage(m.overall, m.horizon_minutes)} tone={m.limiting_factor ? "low" : undefined} />
            <button type="button" className="button--small" onClick={() => setOpen(true)}>
              {t("workspace.autonomy.details")}
            </button>
          </>
        )}
      </PanelBody>
      <Modal open={open} onClose={() => setOpen(false)} title={t("workspace.autonomy.title")}>
        <ResourceAutonomyPanel state={opt.forecast} />
      </Modal>
    </section>
  );
}

export function StrategyCard({ opt }: { opt: Optimizer }) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  const row = (o: StrategyOutcome, i: number) => (
    <li key={o.strategy} style={{ "--i": i } as CSSProperties}>
      <div className="row-between">
        <span className="muted">{t(`optimizer.strategyName.${o.strategy}`)}</span>
        <AutonomyValue value={o.metrics.overall} horizonMinutes={o.metrics.horizon_minutes} />
      </div>
      <Bar value={coverage(o.metrics.overall, o.metrics.horizon_minutes)} tone={o.strategy === "C" ? "accent" : undefined} />
      <span className={`small ${o.metrics.unserved_critical_kwh > 0 ? "text-critical" : "muted"}`}>{t("workspace.strategy.unserved", { value: formatQuantity(o.metrics.unserved_critical_kwh, "kWh", lang, t) })}</span>
    </li>
  );
  return (
    <section className="card" aria-labelledby="ws-strategy">
      <h2 id="ws-strategy" className="card__title">
        {t("optimizer.strategies")}
      </h2>
      <PanelBody state={opt.comparison}>
        {(c) => (
          <>
            <ul className="strategies stagger">{c.outcomes.map(row)}</ul>
            <p className="muted small">{t("workspace.strategy.note")}</p>
          </>
        )}
      </PanelBody>
      {opt.enabled && (
        <button type="button" disabled={opt.comparison.loading} aria-busy={opt.comparison.loading} onClick={() => void opt.compare()}>
          {t("optimizer.compare")}
        </button>
      )}
    </section>
  );
}

export function PlanCard({ opt }: { opt: Optimizer }) {
  const { t } = useTranslation();
  const { lang, loc } = useLocalized();
  const [open, setOpen] = useState(false);
  return (
    <section className="card" aria-labelledby="ws-plan">
      <h2 id="ws-plan" className="card__title">
        {t("workspace.plan.title")}
      </h2>
      <PanelBody state={opt.plan}>
        {(plan) => {
          const shed = safePlan(plan.actions).actions.filter((a) => a.action === "shed");
          return (
            <>
              <p>
                <span className={`plan-status plan-status--${plan.status}`}>{t(`optimizer.status.${plan.status}`)}</span>
              </p>
              {plan.status === "partial_solution" && <p className="text-warning small">{t("optimizer.partialWarning")}</p>}
              {shed.length ? (
                <ol className="plain-list stagger">
                  {shed.map((a, i) => (
                    <li key={a.consumer_id} style={{ "--i": i } as CSSProperties}>
                      {t("optimizer.recommendShed", { name: loc(opt.consumerNames[a.consumer_id]) || a.consumer_id, saving: formatQuantity(a.estimated_power_saving_kw, "kW", lang, t) })}
                    </li>
                  ))}
                </ol>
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
      <PlanConfirmation bare plan={opt.enabled ? opt.plan.data : null} />
      <Modal open={open} onClose={() => setOpen(false)} title={t("workspace.plan.title")}>
        <OptimizationPlanPanel state={opt.plan} consumerNames={opt.consumerNames} />
      </Modal>
    </section>
  );
}
