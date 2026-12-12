/**
 * Autonomy Forecast (B3) and Resource Optimization (B4) panels.
 *
 * Each panel renders contract data as-is, or an explicit state: loading,
 * error, or a reason why there is nothing to show (no active run, demo
 * data, not requested yet). Nothing is computed or invented here.
 */
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { formatHours, formatNumber, formatQuantity, formatSimTime } from "../domain/format";
import { autonomyView, baselineVsSeac, FORECAST_SUBSYSTEMS, safePlan, shedIds } from "../domain/optimizer";
import { useLocalized } from "../i18n/localized";
import type { AutonomyForecastResponse, ForecastMetrics, LocalizedText, OptimizationPlanResponse, ResourceAutonomy, SavedPlan, StrategyComparisonResponse, VirtualExecutionResponse } from "../types/api";
import { ErrorState } from "./states";

export interface PanelState<T> {
  data?: T | null;
  loading?: boolean;
  error?: unknown;
  /** Why there is no data (shown when not loading and no error). */
  reason?: string;
}

function Card<T>({ title, state, children, actions, wide }: { title: string; state: PanelState<T>; children: (data: T) => ReactNode; actions?: ReactNode; wide?: boolean }) {
  const { t } = useTranslation();
  return (
    <section className={`card optimizer-card${wide ? " optimizer-card--wide" : ""}`} aria-label={title} aria-busy={state.loading || undefined}>
      <h3 className="card__title">{title}</h3>
      {actions}
      {state.data ? (
        children(state.data)
      ) : state.loading ? (
        <p className="muted" role="status">{t("optimizer.computing")}</p>
      ) : state.error ? (
        <ErrorState error={state.error} inline />
      ) : (
        <p className="muted small">{state.reason ?? t("common.unavailable")}</p>
      )}
    </section>
  );
}

/** One ResourceAutonomy value: hours, "beyond the horizon", or "not applicable". */
export function AutonomyValue({ value, horizonMinutes }: { value: ResourceAutonomy; horizonMinutes: number }) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  const v = autonomyView(value, horizonMinutes);
  switch (v.kind) {
    case "notApplicable":
      return <span className="muted">{t("common.status.not_applicable")}</span>;
    case "beyondHorizon":
      return <span>{t("forecast.beyondHorizon", { hours: formatHours(v.horizonHours, lang, t) })}</span>;
    case "hours":
      return <strong>{formatHours(v.hours, lang, t)}</strong>;
    default:
      return <span className="muted">{t("common.unavailable")}</span>;
  }
}

export function ResourceAutonomyPanel({ state }: { state: PanelState<AutonomyForecastResponse> }) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  return (
    <Card title={t("optimizer.resourceAutonomy")} state={state}>
      {(f) => (
        <>
          <table className="table table--compact">
            <thead>
              <tr>
                <th scope="col">{t("forecast.subsystem.title")}</th>
                <th scope="col">{t("forecast.timeToLoss")}</th>
              </tr>
            </thead>
            <tbody>
              {FORECAST_SUBSYSTEMS.map((k) => (
                <tr key={k} className={f.metrics.limiting_factor === k ? "row--attention" : undefined}>
                  <th scope="row">
                    {t(`forecast.subsystem.${k}`)}
                    {f.metrics.limiting_factor === k && <span className="live-chip live-chip--warn">{t("optimizer.limiting")}</span>}
                    {k === "water_reserve" && <span className="muted small"> · {t("forecast.earlyWarning")}</span>}
                  </th>
                  <td>
                    <AutonomyValue value={f.metrics[k]} horizonMinutes={f.metrics.horizon_minutes} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">
            {t("forecast.computedAt", { time: formatSimTime(f.computed_at_sim_time, t), horizon: formatHours(f.metrics.horizon_minutes / 60, lang, t) })}
          </p>
        </>
      )}
    </Card>
  );
}

export function LimitingResourceCard({ state }: { state: PanelState<AutonomyForecastResponse> }) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  return (
    <Card title={t("optimizer.limitingResource")} state={state}>
      {({ metrics: m }) => (
        <>
          {m.limiting_factor ? (
            <>
              <p className="hero-card__value">{t(`forecast.subsystem.${m.limiting_factor}`)}</p>
              <p>
                {t("forecast.overall")}: <AutonomyValue value={m.overall} horizonMinutes={m.horizon_minutes} />
              </p>
            </>
          ) : (
            <p>
              {t("forecast.noLimiting")} <AutonomyValue value={m.overall} horizonMinutes={m.horizon_minutes} />
            </p>
          )}
          <MetricsSummary m={m} lang={lang} />
        </>
      )}
    </Card>
  );
}

function MetricsSummary({ m, lang }: { m: ForecastMetrics; lang: ReturnType<typeof useLocalized>["lang"] }) {
  const { t } = useTranslation();
  const q = (v: number | null | undefined, unit: string) => (typeof v === "number" ? formatQuantity(v, unit, lang, t) : t("common.notAvailable"));
  return (
    <dl className="kv small">
      <dt>{t("forecast.unservedCritical")}</dt>
      <dd className={m.unserved_critical_kwh > 0 ? "text-critical" : undefined}>{q(m.unserved_critical_kwh, "kWh")}</dd>
      <dt>{t("forecast.unservedNoncritical")}</dt>
      <dd>{q(m.unserved_noncritical_kwh, "kWh")}</dd>
      <dt>{t("forecast.minIndoorTemp")}</dt>
      <dd>{q(m.min_indoor_temp_c, "degC")}</dd>
    </dl>
  );
}

interface PlanPanelProps {
  state: PanelState<OptimizationPlanResponse>;
  /** consumer_id → name (from runtime-state); ids are shown when unknown. */
  consumerNames: Record<string, LocalizedText>;
  actions?: ReactNode;
}

export function OptimizationPlanPanel({ state, consumerNames, actions }: PlanPanelProps) {
  const { t } = useTranslation();
  const { lang, loc } = useLocalized();
  const name = (id: string) => loc(consumerNames[id]) || id;
  const [preview, setPreview] = useState<PanelState<VirtualExecutionResponse>>({});

  return (
    <Card title={t("optimizer.plan")} state={state} actions={actions}>
      {(plan) => {
        const { actions: list, blocked } = safePlan(plan.actions);
        const shed = list.filter((a) => a.action === "shed");
        const runPreview = async () => {
          setPreview({ loading: true });
          try {
            setPreview({ data: await api.virtualExecute({ shed_consumer_ids: shedIds(plan.actions), horizon_minutes: plan.resulting_metrics.horizon_minutes }) });
          } catch (error) {
            setPreview({ error });
          }
        };
        return (
          <>
            <p>
              <span className={`plan-status plan-status--${plan.status}`}>{t(`optimizer.status.${plan.status}`)}</span>{" "}
              <span className="muted small">{t("optimizer.target", { hours: formatHours(plan.target_horizon_minutes / 60, lang, t) })}</span>
            </p>
            {plan.status === "partial_solution" && <p className="text-warning small">{t("optimizer.partialWarning")}</p>}

            <h4>{t("optimizer.recommended")}</h4>
            {shed.length === 0 ? (
              <p className="muted small">{t("optimizer.noRecommendations")}</p>
            ) : (
              <ol className="plain-list">
                {shed.map((a) => (
                  <li key={a.consumer_id}>
                    {t("optimizer.recommendShed", { name: name(a.consumer_id), saving: formatQuantity(a.estimated_power_saving_kw, "kW", lang, t) })}
                  </li>
                ))}
              </ol>
            )}

            <details>
              <summary>{t("optimizer.allActions", { count: list.length })}</summary>
              <table className="table table--compact">
                <thead>
                  <tr>
                    <th scope="col">{t("consumers.name")}</th>
                    <th scope="col">{t("optimizer.actionCol")}</th>
                    <th scope="col">{t("consumers.priority")}</th>
                    <th scope="col">{t("optimizer.reason")}</th>
                    <th scope="col">{t("optimizer.saving")}</th>
                    <th scope="col">{t("optimizer.safety")}</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((a) => (
                    <tr key={`${a.consumer_id}-${a.action}`}>
                      <th scope="row">{name(a.consumer_id)}</th>
                      <td>{t(`optimizer.action.${a.action}`)}</td>
                      <td>{t(`priority.${a.priority}`)}</td>
                      <td>{t(`reasonCode.${a.reason_code}`, { defaultValue: a.reason_code })}</td>
                      <td>{formatQuantity(a.estimated_power_saving_kw, "kW", lang, t)}</td>
                      <td className="small">{(a.safety_constraints ?? []).map((c) => t(`safetyConstraint.${c}`, { defaultValue: c })).join(", ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
            {blocked.length > 0 && <p className="text-critical small">{t("optimizer.blockedCritical", { ids: blocked.join(", ") })}</p>}

            <p className="small">
              {t("optimizer.withPlan")}: <AutonomyValue value={plan.resulting_metrics.overall} horizonMinutes={plan.resulting_metrics.horizon_minutes} />
            </p>
            <p className="muted small">
              {t("optimizer.searchInfo", { method: t(`optimizer.method.${plan.search_method}`), count: plan.candidates_evaluated, seconds: formatNumber(plan.compute_seconds, lang) })}
            </p>

            <button type="button" disabled={preview.loading || shed.length === 0} aria-busy={preview.loading} onClick={() => void runPreview()}>
              {preview.loading ? t("optimizer.computing") : t("optimizer.preview")}
            </button>
            <p className="muted small">{t("optimizer.previewHint")}</p>
            {preview.error ? <ErrorState error={preview.error} inline /> : null}
            {preview.data && (
              <dl className="kv small" aria-label={t("optimizer.previewResult")}>
                <dt>{t("forecast.overall")}</dt>
                <dd>
                  <AutonomyValue value={preview.data.metrics.overall} horizonMinutes={preview.data.metrics.horizon_minutes} />
                </dd>
                <dt>{t("forecast.unservedCritical")}</dt>
                <dd>{formatQuantity(preview.data.metrics.unserved_critical_kwh, "kWh", lang, t)}</dd>
              </dl>
            )}
          </>
        );
      }}
    </Card>
  );
}

export function StrategyComparisonPanel({ state, actions }: { state: PanelState<StrategyComparisonResponse>; actions?: ReactNode }) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  const kwh = (v: number) => formatQuantity(v, "kWh", lang, t);
  return (
    <Card title={t("optimizer.strategies")} state={state} actions={actions} wide>
      {(c) => {
        const pair = baselineVsSeac(c.outcomes);
        return (
          <>
            <div className="table-scroll">
              <table className="table table--compact">
                <thead>
                  <tr>
                    <th scope="col">{t("optimizer.strategy")}</th>
                    <th scope="col">{t("forecast.overall")}</th>
                    <th scope="col">{t("forecast.unservedCritical")}</th>
                    <th scope="col">{t("forecast.unservedNoncritical")}</th>
                    <th scope="col">{t("optimizer.shedCount")}</th>
                  </tr>
                </thead>
                <tbody>
                  {c.outcomes.map((o) => (
                    <tr key={o.strategy}>
                      <th scope="row">{t(`optimizer.strategyName.${o.strategy}`)}</th>
                      <td>
                        <AutonomyValue value={o.metrics.overall} horizonMinutes={o.metrics.horizon_minutes} />
                      </td>
                      <td className={o.metrics.unserved_critical_kwh > 0 ? "text-critical" : undefined}>{kwh(o.metrics.unserved_critical_kwh)}</td>
                      <td>{kwh(o.metrics.unserved_noncritical_kwh)}</td>
                      <td>{o.shed_consumer_ids.length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h4>{t("optimizer.baselineVsSeac")}</h4>
            {pair ? (
              <dl className="kpis">
                <div>
                  <dt>{t("optimizer.strategyName.A")}</dt>
                  <dd>{kwh(pair.baseline.metrics.unserved_critical_kwh)}</dd>
                </div>
                <div>
                  <dt>{t("optimizer.strategyName.C")}</dt>
                  <dd>{kwh(pair.seac.metrics.unserved_critical_kwh)}</dd>
                </div>
              </dl>
            ) : (
              <p className="muted small">{t("optimizer.noBaseline")}</p>
            )}
            <p className="muted small">{t("optimizer.compareNote", { hours: formatHours(c.target_horizon_minutes / 60, lang, t) })}</p>
          </>
        );
      }}
    </Card>
  );
}

/**
 * Operator confirmation → POST /simulation/plan/save. Safety S-4: this only
 * writes the plan to the journal; it changes neither the simulation nor
 * any equipment.
 */
export function PlanConfirmation({ plan, bare }: { plan?: OptimizationPlanResponse | null; bare?: boolean }) {
  const { t } = useTranslation();
  const [state, setState] = useState<{ busy: boolean; saved: SavedPlan | null; error: unknown }>({ busy: false, saved: null, error: null });
  const actions = plan ? safePlan(plan.actions).actions : [];

  const confirm = async () => {
    setState({ busy: true, saved: null, error: null });
    try {
      setState({ busy: false, saved: await api.savePlan(actions), error: null });
    } catch (error) {
      setState({ busy: false, saved: null, error });
    }
  };

  return (
    <section className={bare ? undefined : "card"} aria-label={t("optimizer.confirmation")}>
      {!bare && <h3 className="card__title">{t("optimizer.confirmation")}</h3>}
      <p className="muted small">{t("optimizer.journalOnly")}</p>
      <button type="button" className="button--primary" disabled={actions.length === 0 || state.busy} aria-busy={state.busy} onClick={() => void confirm()}>
        {state.busy ? t("optimizer.confirming") : t("optimizer.confirm")}
      </button>
      {!bare && actions.length === 0 && <p className="muted small">{t("optimizer.noPlanYet")}</p>}
      {state.saved && (
        <p className="small is-new" role="status">
          {t("optimizer.confirmed", { id: state.saved.plan_id })}
        </p>
      )}
      {state.error ? <ErrorState error={state.error} inline /> : null}
    </section>
  );
}
