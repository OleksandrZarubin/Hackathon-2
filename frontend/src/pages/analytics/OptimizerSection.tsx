/**
 * Forecast & optimization for the object on the Analytics page.
 *
 * Backend B3/B4 endpoints act on the ACTIVE simulation only, so data is
 * requested only when this object is the active run. The forecast refreshes
 * on a slow timer (cheap, cached per sim time); the optimization plan and
 * the strategy comparison are slow and run only on an explicit click.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api, getCapabilities } from "../../api/client";
import { LimitingResourceCard, OptimizationPlanPanel, PlanConfirmation, ResourceAutonomyPanel, StrategyComparisonPanel, type PanelState } from "../../components/OptimizerPanels";
import { formatHours } from "../../domain/format";
import { TARGET_HORIZONS } from "../../domain/optimizer";
import { useApiQuery } from "../../hooks/useApiQuery";
import { useLocalized } from "../../i18n/localized";
import type { AutonomyForecastResponse, LocalizedText, OptimizationPlanResponse, RuntimeStateResponse, StrategyComparisonResponse } from "../../types/api";

const FORECAST_POLL_MS = 15_000;

interface Props {
  objectId: string;
  /** This object is the active simulation run. */
  active: boolean;
  runtime: RuntimeStateResponse | null;
}

export default function OptimizerSection({ objectId, active, runtime }: Props) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  const caps = useApiQuery(getCapabilities, []);
  const enabled = !!caps.data?.optimizer && active;
  const forecast = useApiQuery(() => api.getForecast(), [objectId], { pollMs: FORECAST_POLL_MS, enabled });

  const [target, setTarget] = useState<number>(TARGET_HORIZONS[TARGET_HORIZONS.length - 1]);
  const [plan, setPlan] = useState<PanelState<OptimizationPlanResponse>>({});
  const [comparison, setComparison] = useState<PanelState<StrategyComparisonResponse>>({});

  const reason = !caps.data ? undefined : !caps.data.optimizer ? t("optimizer.mockUnavailable") : !active ? t("optimizer.needsActiveRun") : undefined;
  const consumerNames = Object.fromEntries((runtime?.consumers ?? []).map((c) => [c.consumer_id, c.name])) as Record<string, LocalizedText>;

  const run = async <T,>(set: (s: PanelState<T>) => void, fn: () => Promise<T>) => {
    set({ loading: true });
    try {
      set({ data: await fn() });
    } catch (error) {
      set({ error });
    }
  };

  const forecastState: PanelState<AutonomyForecastResponse> = enabled
    ? { data: forecast.data, loading: forecast.loading, error: forecast.error }
    : { reason };
  const onDemand = <T,>(s: PanelState<T>, idle: string): PanelState<T> => (enabled ? (s.data || s.loading || s.error ? s : { reason: idle }) : { reason });

  return (
    <section className="section" aria-labelledby="an-optimizer">
      <h3 id="an-optimizer">{t("optimizer.title")}</h3>
      {enabled && (
        <div className="inline-form">
          <div className="field">
            <label htmlFor="opt-target">{t("optimizer.targetLabel")}</label>
            <select id="opt-target" value={target} onChange={(e) => setTarget(Number(e.target.value))}>
              {TARGET_HORIZONS.map((m) => (
                <option key={m} value={m}>
                  {formatHours(m / 60, lang, t)}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
      <div className="card-grid card-grid--wide">
        <LimitingResourceCard state={forecastState} />
        <ResourceAutonomyPanel state={forecastState} />
        <OptimizationPlanPanel
          state={onDemand(plan, t("optimizer.planIdle"))}
          consumerNames={consumerNames}
          actions={
            enabled && (
              <button type="button" disabled={plan.loading} onClick={() => void run(setPlan, () => api.getOptimizationPlan({ target_horizon_minutes: target }))}>
                {plan.data ? t("optimizer.recompute") : t("optimizer.computePlan")}
              </button>
            )
          }
        />
        <StrategyComparisonPanel
          state={onDemand(comparison, t("optimizer.compareIdle"))}
          actions={
            enabled && (
              <button type="button" disabled={comparison.loading} onClick={() => void run(setComparison, () => api.compareStrategies({ target_horizon_minutes: target }))}>
                {t("optimizer.compare")}
              </button>
            )
          }
        />
        <PlanConfirmation plan={enabled ? plan.data : null} />
      </div>
    </section>
  );
}
