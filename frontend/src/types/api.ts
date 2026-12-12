/**
 * API contract types — mirrors contracts/openapi.json.
 * Keep in sync with the contract; see CLAUDE.md "When you change an API response shape".
 *
 * Types marked "frontend-local" are NOT part of the contract yet.
 */

export type Slug = string;
export type Code = string;
export type HealthStatus = "ok" | "degraded" | "critical" | "offline";
export type Severity = "info" | "warning" | "critical";
export type Priority = "critical" | "important" | "normal" | "deferrable";
export type Trend = "rising" | "stable" | "falling";

export interface LocalizedText {
  en: string;
  uk: string;
}

export interface Quantity {
  value: number;
  unit: string;
}

export interface HealthResponse {
  status: string;
  version: string;
  ts: string; // ISO-8601
}

// --- Dispatcher Dashboard ---

export interface ObjectSummary {
  id: Slug;
  name: LocalizedText;
  category: string;
  status: HealthStatus;
  /**
   * B3: real value while a simulation runs and faces a deficit within the
   * 48 h live-view horizon; null otherwise (no active run, nothing critical,
   * or no deficit within 48 h). Never substitute a number.
   */
  autonomy_hours: Quantity | null;
  alerts: number;
}

/** Lifecycle of a journal entry / alert (contract 0.3.1). */
export type EventStatus = "active" | "acknowledged" | "resolved";

/**
 * Object-scoped projection of an EventJournalEntry (same journal). Contains
 * the current run's non-resolved events (active + acknowledged).
 */
export interface AlertItem {
  id: string;
  object_id: Slug;
  /** Coarse category = first dot-segment of reason_code (grid, battery, water, …). */
  type: string;
  reason_code: Code;
  severity: Severity;
  status: EventStatus;
  /** When the alert first occurred (ISO-8601). */
  timestamp: string;
  message: LocalizedText;
  params: Record<string, string | number | boolean>;
  acknowledged_at?: string | null;
  resolved_at?: string | null;
}

// --- Object Analytics ---

export interface ResourceState {
  resource_id: Slug;
  name: LocalizedText;
  unit: string;
  level: number;
  capacity: number | null;
  status: HealthStatus;
  trend: Trend;
  /** PROPOSED (not in contract): Resource.kind from object.schema.json. */
  kind?: ResourceKind;
  /** PROPOSED (not in contract): Resource.reserve_level from the object config. */
  reserve_level?: number | null;
}

/** Real and virtual time are separate fields (contract 0.3.1). */
export interface TimeSeriesPoint {
  /** Real UNIX seconds of the sample's VIRTUAL instant (run start + simulation_minute·60). */
  ts: number;
  /** Minutes since the current run started — the chart's time axis. */
  simulation_minute: number;
  value: number;
  /** Wall-clock time the sample was recorded; audit only, never an axis. */
  created_at?: string | null;
}

export interface TimeSeriesChannel {
  /** Backend B2: equals `quantity` (a telemetry key such as "voltage_v"), not a resource id. */
  resource_id: Slug;
  quantity: Code;
  unit: string;
  data: TimeSeriesPoint[];
}

export interface ObjectDetail {
  id: Slug;
  name: LocalizedText;
  description: LocalizedText;
  category: string;
  status: HealthStatus;
  /** Same semantics as ObjectSummary.autonomy_hours. */
  autonomy_hours: Quantity | null;
  resources: ResourceState[];
  timeseries: TimeSeriesChannel[];
  alerts: AlertItem[];
  /** PROPOSED (not in contract): consumers from the object config, with runtime state. */
  consumers?: ConsumerState[];
  /** PROPOSED (not in contract): equipment from the object config, with runtime state. */
  equipment?: EquipmentState[];
  /** PROPOSED (not in contract): maintenance reminders. */
  maintenance?: MaintenanceItem[];
}

// --- PROPOSED extensions -------------------------------------------------
// Optional, additive fields the UI is prepared for. They are NOT in
// contracts/openapi.json yet; the real backend does not send them. The UI
// shows "unavailable" when absent. Names follow contracts/object.schema.json.

/** Resource.kind enum from contracts/object.schema.json. */
export type ResourceKind = "electricity" | "water" | "heat" | "fuel" | "connectivity" | "generic";

/** Equipment.type enum from contracts/object.schema.json. */
export type EquipmentType =
  | "solar_array"
  | "battery"
  | "grid_connection"
  | "generator"
  | "pump"
  | "storage_tank"
  | "heat_source"
  | "elevator"
  | "lighting"
  | "network_link"
  | "load"
  | "custom";

export interface ConsumerDemand {
  resource: Slug;
  nominal: number;
  unit: string;
  min_operational?: number | null;
}

export interface ConsumerState {
  id: Slug;
  name: LocalizedText;
  priority: Priority;
  sheddable: boolean;
  demands: ConsumerDemand[];
  equipment?: Slug | null;
  /** Runtime: is the consumer currently supplied? */
  powered?: boolean;
}

export interface EquipmentState {
  id: Slug;
  type: EquipmentType;
  name: LocalizedText;
  resource?: Slug | null;
  status: HealthStatus;
}

export interface MaintenanceItem {
  id: string;
  equipment_id: Slug;
  message: LocalizedText;
  due_at: string; // ISO-8601
  overdue: boolean;
}

// --- Event Journal ---

/**
 * active → acknowledged (operator, POST /events/{id}/acknowledge; never
 * resolves) → resolved (set by the backend when the condition clears; terminal).
 */
export interface EventJournalEntry {
  id: string;
  object_id: Slug | null;
  /** Ties the entry to one start()/reset() lifecycle. */
  simulation_run_id?: string | null;
  code: Code;
  severity: Severity;
  status: EventStatus;
  message: LocalizedText;
  params: Record<string, string | number | boolean>;
  raised_at: string;
  acknowledged_at?: string | null;
  resolved_at?: string | null;
  decision?: string | null;
}

// --- Demo Control Panel ---

export interface SimulationStatus {
  /** Object of the active run (one object at a time). */
  object_id: Slug | null;
  /** New on every start(); null after reset(). Filter GET /events by it for "this run". */
  simulation_run_id?: string | null;
  scenario_id: Slug | null;
  /** Scenario loaded and not finished/stopped/reset. */
  running: boolean;
  /** B4: the background auto-advance loop is stepping (POST /resume, /pause). */
  auto_running: boolean;
  sim_time: number; // simulated minutes
  real_time: number; // wall-clock seconds
  /** Virtual-time acceleration: ×60 = one virtual minute per real second. */
  speed_factor: number;
}

/** Body of POST /api/v1/simulation/start. */
export interface StartSimulationRequest {
  object_id: Slug;
  scenario_id: Slug;
  /** Virtual-time acceleration (×60 = 1 virtual min per real s). Default 1.0. */
  speed_factor?: number;
}

export interface SavedPlan {
  plan_id: string;
  scenario_id: Slug;
  created_at: string;
  actions: DynamicPlanAction[];
}

// --- Autonomy Forecast / Resource Optimization (B3/B4) -------------------
// All of these act on the ACTIVE simulation (409 when none is active).

export interface ResourceAutonomy {
  /** false = the object has no such subsystem at all. */
  applicable: boolean;
  /** null if not applicable or horizon_exceeded. */
  hours?: number | null;
  /** The subsystem exists but nothing crossed its threshold within the horizon. */
  horizon_exceeded: boolean;
}

export type LimitingFactor = "power" | "water_availability" | "thermal" | "fuel";

export interface ForecastMetrics {
  horizon_minutes: number;
  steps_run: number;
  power: ResourceAutonomy;
  /** Early warning (reserve level), NOT counted toward overall. */
  water_reserve: ResourceAutonomy;
  water_availability: ResourceAutonomy;
  thermal: ResourceAutonomy;
  fuel: ResourceAutonomy;
  /** Always applicable=false — no connectivity model yet. */
  connectivity: ResourceAutonomy;
  /** min(power, water_availability, thermal, fuel). */
  overall: ResourceAutonomy;
  limiting_factor?: LimitingFactor | null;
  unserved_critical_kwh: number;
  unserved_noncritical_kwh: number;
  min_indoor_temp_c?: number | null;
  final_battery_energy_kwh?: number | null;
  final_water_volume_l?: number | null;
  final_fuel_l?: number | null;
  shed_consumer_count: number;
  switch_count: number;
  compute_seconds: number;
}

export interface AutonomyForecastResponse {
  object_id: Slug;
  scenario_id: Slug;
  computed_at_sim_time: number;
  metrics: ForecastMetrics;
}

export interface ConsumerStateInfo {
  consumer_id: Slug;
  name: LocalizedText;
  priority: Priority;
  sheddable: boolean;
  served: boolean;
  /** null | "insufficient_supply" | "plan_shed" */
  unserved_reason?: string | null;
}

export interface RuntimeStateResponse {
  object_id: Slug;
  scenario_id: Slug;
  sim_time_minutes: number;
  consumers: ConsumerStateInfo[];
  /** equipment_id → powered/running this step. */
  services: Record<string, boolean>;
}

export interface DynamicPlanAction {
  consumer_id: Slug;
  action: "shed" | "restore";
  /** Simulated minutes from scenario start. */
  planned_sim_time: number;
  priority: Priority;
  /** Structured code, translated client-side (`reasonCode.*`). */
  reason_code: string;
  reason_params?: Record<string, string | number | boolean>;
  estimated_power_saving_kw: number;
  /** Free English text from the backend — not shown (not localized). */
  estimated_resource_effect: string;
  safety_constraints?: string[];
}

export type PlanStatus = "feasible" | "partial_solution" | "infeasible" | "no_action_needed";

export interface OptimizationPlanResponse {
  object_id: Slug;
  scenario_id: Slug;
  status: PlanStatus;
  target_horizon_minutes: number;
  search_method: "brute_force" | "beam_search";
  candidates_evaluated: number;
  compute_seconds: number;
  actions: DynamicPlanAction[];
  resulting_metrics: ForecastMetrics;
}

export interface StrategyOutcome {
  /** A = no action (baseline), B = fixed priority order, C = SEAC optimizer. */
  strategy: "A" | "B" | "C";
  shed_consumer_ids: Slug[];
  metrics: ForecastMetrics;
}

export interface StrategyComparisonResponse {
  object_id: Slug;
  scenario_id: Slug;
  target_horizon_minutes: number;
  forecast_horizon_minutes: number;
  outcomes: StrategyOutcome[];
}

export interface VirtualExecutionRequest {
  shed_consumer_ids: Slug[];
  horizon_minutes?: number | null;
}

export interface VirtualExecutionResponse {
  object_id: Slug;
  scenario_id: Slug;
  shed_consumer_ids: Slug[];
  metrics: ForecastMetrics;
}

/**
 * Response bodies of simulation control endpoints.
 * frontend-local: openapi.json declares these as 200 without a schema;
 * shapes mirror backend/app/api/simulation.py (B2).
 */
export interface StartSimulationResponse {
  started: boolean;
  object_id: Slug;
  scenario_id: Slug;
}
export interface StopSimulationResponse {
  stopped: boolean;
}
export interface StepSimulationResponse {
  sim_time: number;
  running: boolean;
}
export interface PauseSimulationResponse {
  paused: boolean;
}
export interface ResumeSimulationResponse {
  resumed: boolean;
  auto_running: boolean;
}
export interface SpeedSimulationResponse {
  speed_factor: number;
}
export interface ResetSimulationResponse {
  reset: boolean;
}

// --- Isolation Forest (contract 0.4.0, GET /simulation/ml/status) ---------

export interface MLScoreHistoryPoint {
  ts_minute?: number | null;
  /** Higher = more anomalous. NOT a probability of failure. */
  score: number;
  is_anomaly: boolean;
}

export interface MLEvaluationMetrics {
  precision: number;
  recall: number;
  f1: number;
  false_positive_rate: number;
  confusion_matrix: Record<string, number>;
  n_normal: number;
  n_anomalous: number;
  inference_seconds_per_sample: number;
  note?: string | null;
}

export interface MLEvaluationSummary {
  isolation_forest: MLEvaluationMetrics;
  isolation_forest_scenario_fault_only: MLEvaluationMetrics;
  isolation_forest_synthetic_combination_only: MLEvaluationMetrics;
  rule_based_comparison: MLEvaluationMetrics;
  target_val_fpr: number;
  train_seconds: number;
}

export interface MLTrainingDatasetInfo {
  object_config: Slug;
  generator_rng_seed: number;
  num_normal_runs: number;
  steps_per_run: number;
  n_train: number;
  n_val: number;
  n_test: number;
  n_scenario_anomalous: number;
  n_synthetic_combination_anomalous: number;
  split_method: string;
  generation_seconds: number;
  note: string;
}

export interface MLModelStatusResponse {
  /** "not_trained" is a normal state: the rule-based detector keeps running. */
  status: "ready" | "not_trained";
  load_error?: string | null;
  version?: string | null;
  trained_at?: string | null;
  feature_names: string[];
  threshold?: number | null;
  training_dataset?: MLTrainingDatasetInfo | null;
  evaluation?: MLEvaluationSummary | null;
  active_object_id?: Slug | null;
  /** null when no simulation is active. */
  active_object_compatible?: boolean | null;
  current_score?: number | null;
  current_is_anomaly?: boolean | null;
  score_history: MLScoreHistoryPoint[];
}

/** GET /api/v1/simulation/scenarios item (contract: ScenarioSummary). */
export interface ScenarioInfo {
  id: Slug;
  name: LocalizedText;
  description: LocalizedText;
  duration_minutes: number;
  step_seconds: number;
}

// --- Resident Dashboard (derived from ObjectSummary list) ---

export interface CommunityStatus {
  objects: ObjectSummary[];
  total_alerts: number;
  critical_count: number;
  degraded_count: number;
}
