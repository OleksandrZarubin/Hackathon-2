/**
 * Forecast (B3) and optimization (B4) data of the ACTIVE run, shared by the
 * Analytics section and the Demo workspace. The forecast refreshes on a slow
 * timer; plan and comparison are slow and run only on an explicit click.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api, getCapabilities } from "../api/client";
import type { PanelState } from "../components/OptimizerPanels";
import { TARGET_HORIZONS } from "../domain/optimizer";
import type { AutonomyForecastResponse, LocalizedText, OptimizationPlanResponse, RuntimeStateResponse, StrategyComparisonResponse } from "../types/api";
import { useApiQuery } from "./useApiQuery";

const FORECAST_POLL_MS = 15_000;

/** `scope` identifies the run/object: a forecast of another scope is never shown. */
export function useOptimizer(scope: string, active: boolean, runtime: RuntimeStateResponse | null) {
  const { t } = useTranslation();
  const caps = useApiQuery(getCapabilities, []);
  const enabled = !!caps.data?.optimizer && active;
  const query = useApiQuery(() => api.getForecast(), [scope], { pollMs: FORECAST_POLL_MS, enabled });

  const [target, setTarget] = useState<number>(TARGET_HORIZONS[TARGET_HORIZONS.length - 1]);
  const [plan, setPlan] = useState<PanelState<OptimizationPlanResponse>>({});
  const [comparison, setComparison] = useState<PanelState<StrategyComparisonResponse>>({});

  const reason = !caps.data ? undefined : !caps.data.optimizer ? t("optimizer.mockUnavailable") : !active ? t("optimizer.needsActiveRun") : undefined;

  const run = async <T,>(set: (s: PanelState<T>) => void, fn: () => Promise<T>) => {
    set({ loading: true });
    try {
      set({ data: await fn() });
    } catch (error) {
      set({ error });
    }
  };
  const onDemand = <T,>(s: PanelState<T>, idle: string): PanelState<T> => (enabled ? (s.data || s.loading || s.error ? s : { reason: idle }) : { reason });

  const forecast: PanelState<AutonomyForecastResponse> = enabled ? { data: query.data, loading: query.loading, error: query.error } : { reason };
  return {
    enabled,
    target,
    setTarget,
    forecast,
    plan: onDemand(plan, t("optimizer.planIdle")),
    comparison: onDemand(comparison, t("optimizer.compareIdle")),
    computePlan: () => run(setPlan, () => api.getOptimizationPlan({ target_horizon_minutes: target })),
    compare: () => run(setComparison, () => api.compareStrategies({ target_horizon_minutes: target })),
    consumerNames: Object.fromEntries((runtime?.consumers ?? []).map((c) => [c.consumer_id, c.name])) as Record<string, LocalizedText>,
  };
}
export type Optimizer = ReturnType<typeof useOptimizer>;
