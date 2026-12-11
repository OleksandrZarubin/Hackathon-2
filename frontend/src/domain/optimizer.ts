/**
 * Helpers for the Autonomy Forecast (B3) and Resource Optimization (B4)
 * responses. Pure functions over the contract types; nothing is computed
 * that the backend did not send.
 */
import type { DynamicPlanAction, ForecastMetrics, LimitingFactor, ResourceAutonomy, StrategyOutcome } from "../types/api";

/** Forecast subsystems in display order. water_reserve is an early warning, not part of `overall`. */
export const FORECAST_SUBSYSTEMS = ["power", "water_availability", "thermal", "fuel", "water_reserve", "connectivity"] as const;
export type ForecastSubsystem = (typeof FORECAST_SUBSYSTEMS)[number];

export type AutonomyView =
  | { kind: "notApplicable" }
  /** Exists, but nothing crossed its threshold within the forecast horizon. */
  | { kind: "beyondHorizon"; horizonHours: number }
  | { kind: "hours"; hours: number }
  /** Applicable, not exceeded, yet no number: shown as unavailable, never guessed. */
  | { kind: "unknown" };

export function autonomyView(a: ResourceAutonomy, horizonMinutes: number): AutonomyView {
  if (!a.applicable) return { kind: "notApplicable" };
  if (a.horizon_exceeded) return { kind: "beyondHorizon", horizonHours: horizonMinutes / 60 };
  return typeof a.hours === "number" ? { kind: "hours", hours: a.hours } : { kind: "unknown" };
}

export function limitingFactor(m: ForecastMetrics): LimitingFactor | null {
  return m.limiting_factor ?? null;
}

/**
 * Safety S-2, defence in depth: the backend never plans to shed a critical
 * consumer; if a response ever did, the UI hides that action and reports it.
 * Shed actions first (the recommendation), then "restore" (no change needed).
 */
export function safePlan(actions: readonly DynamicPlanAction[]): { actions: DynamicPlanAction[]; blocked: string[] } {
  const blocked = actions.filter((a) => a.action === "shed" && a.priority === "critical").map((a) => a.consumer_id);
  const safe = actions.filter((a) => !(a.action === "shed" && a.priority === "critical"));
  return { actions: [...safe.filter((a) => a.action === "shed"), ...safe.filter((a) => a.action === "restore")], blocked };
}

/** Consumer ids a plan sheds (for virtual execution). */
export const shedIds = (actions: readonly DynamicPlanAction[]) => safePlan(actions).actions.filter((a) => a.action === "shed").map((a) => a.consumer_id);

/** Baseline (strategy A, no action) vs SEAC (strategy C, optimizer). */
export function baselineVsSeac(outcomes: readonly StrategyOutcome[]): { baseline: StrategyOutcome; seac: StrategyOutcome } | null {
  const baseline = outcomes.find((o) => o.strategy === "A");
  const seac = outcomes.find((o) => o.strategy === "C");
  return baseline && seac ? { baseline, seac } : null;
}

/** Target horizons offered for plan/compare (minutes). */
export const TARGET_HORIZONS = [24 * 60, 48 * 60, 72 * 60] as const;
