/** Contract-shaped (B3/B4) test fixtures. Test-only: never used by the app. */
import type { AutonomyForecastResponse, DynamicPlanAction, ForecastMetrics, MLModelStatusResponse, OptimizationPlanResponse, ResourceAutonomy, StrategyComparisonResponse, StrategyOutcome } from "../types/api";

export const ra = (hours: number | null, extra: Partial<ResourceAutonomy> = {}): ResourceAutonomy => ({ applicable: true, hours, horizon_exceeded: false, ...extra });
export const NA: ResourceAutonomy = { applicable: false, hours: null, horizon_exceeded: false };
export const BEYOND: ResourceAutonomy = { applicable: true, hours: null, horizon_exceeded: true };

export const metrics = (extra: Partial<ForecastMetrics> = {}): ForecastMetrics => ({
  horizon_minutes: 4320,
  steps_run: 4320,
  power: ra(31.5),
  water_reserve: ra(12),
  water_availability: BEYOND,
  thermal: NA,
  fuel: ra(40),
  connectivity: NA,
  overall: ra(31.5),
  limiting_factor: "power",
  unserved_critical_kwh: 12.5,
  unserved_noncritical_kwh: 80,
  min_indoor_temp_c: 14.2,
  final_battery_energy_kwh: 0,
  final_water_volume_l: 1200,
  final_fuel_l: 10,
  shed_consumer_count: 0,
  switch_count: 3,
  compute_seconds: 0.4,
  ...extra,
});

export const forecast = (extra: Partial<ForecastMetrics> = {}): AutonomyForecastResponse => ({
  object_id: "school-a1",
  scenario_id: "extended-outage",
  computed_at_sim_time: 90,
  metrics: metrics(extra),
});

export const action = (consumer_id: string, extra: Partial<DynamicPlanAction> = {}): DynamicPlanAction => ({
  consumer_id,
  action: "shed",
  planned_sim_time: 90,
  priority: "normal",
  reason_code: "optimizer.shed_to_extend_critical_autonomy",
  reason_params: { status: "feasible" },
  estimated_power_saving_kw: 4,
  estimated_resource_effect: "extends overall critical-service autonomy toward 72.0h",
  safety_constraints: ["never-critical", "respects-reserve-level"],
  ...extra,
});

export const plan = (extra: Partial<OptimizationPlanResponse> = {}): OptimizationPlanResponse => ({
  object_id: "school-a1",
  scenario_id: "extended-outage",
  status: "feasible",
  target_horizon_minutes: 4320,
  search_method: "brute_force",
  candidates_evaluated: 16,
  compute_seconds: 2.5,
  actions: [action("gym"), action("cafeteria", { action: "restore", reason_code: "optimizer.no_shed_needed", estimated_power_saving_kw: 0 })],
  resulting_metrics: metrics({ overall: BEYOND, power: BEYOND, limiting_factor: null, unserved_critical_kwh: 0, shed_consumer_count: 1 }),
  ...extra,
});

const outcome = (strategy: StrategyOutcome["strategy"], shed: string[], unserved: number): StrategyOutcome => ({
  strategy,
  shed_consumer_ids: shed,
  metrics: metrics({ unserved_critical_kwh: unserved, shed_consumer_count: shed.length }),
});

export const comparison = (): StrategyComparisonResponse => ({
  object_id: "school-a1",
  scenario_id: "extended-outage",
  target_horizon_minutes: 4320,
  forecast_horizon_minutes: 4320,
  outcomes: [outcome("A", [], 12.5), outcome("B", ["gym", "cafeteria"], 3), outcome("C", ["gym"], 0)],
});

export const mlStatus = (extra: Partial<MLModelStatusResponse> = {}): MLModelStatusResponse => ({ status: "ready", feature_names: ["voltage_v"], threshold: 0.55, score_history: [], ...extra });
