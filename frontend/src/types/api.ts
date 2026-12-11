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
  /** null until the backend Autonomy Forecast Engine (B3) exists — never substitute a number. */
  autonomy_hours: Quantity | null;
  alerts: number;
}

export interface AlertItem {
  id: string;
  object_id: Slug;
  code: Code;
  severity: Severity;
  message: LocalizedText;
  raised_at: string; // ISO-8601
  acknowledged: boolean;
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

export interface TimeSeriesPoint {
  /**
   * Contract: Unix epoch seconds. Backend B2 live telemetry sends SIMULATED
   * MINUTES since scenario start instead (reported to Developer 1);
   * `domain/quantities.ts#timeBaseOf` tells the two apart.
   */
  ts: number;
  value: number;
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
  /** null until the backend Autonomy Forecast Engine (B3) exists. */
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
  /** PROPOSED (not in contract): advisory ML anomaly score, 0..1 (ADR-003). */
  anomaly_score?: number | null;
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

export interface EventJournalEntry {
  id: string;
  object_id: Slug | null;
  code: Code;
  severity: Severity;
  message: LocalizedText;
  params: Record<string, string | number | boolean>;
  raised_at: string;
  resolved_at: string | null;
  decision: string | null;
}

// --- Demo Control Panel ---

export interface SimulationStatus {
  /** Object of the active run (one object at a time since B2). */
  object_id: Slug | null;
  scenario_id: Slug | null;
  running: boolean;
  sim_time: number; // simulated minutes
  real_time: number; // wall-clock seconds
  speed_factor: number;
}

/** Body of POST /api/v1/simulation/start (B2). */
export interface StartSimulationRequest {
  object_id: Slug;
  scenario_id: Slug;
  /** Default 1.0. B2: informational — the backend has no autoplay loop. */
  speed_factor?: number;
}

export interface SavedPlan {
  plan_id: string;
  scenario_id: Slug;
  created_at: string;
  actions: Record<string, unknown>[];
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
export interface ResetSimulationResponse {
  reset: boolean;
}

/**
 * Scenario catalogue entry.
 * frontend-local: no `GET /api/v1/scenarios` endpoint in the contract yet
 * (proposal pending with Developer 1). The HTTP adapter falls back to a
 * built-in catalogue until it exists.
 */
export interface ScenarioInfo {
  id: Slug;
  name: LocalizedText;
  description: LocalizedText;
  duration_minutes: number;
}

// --- Resident Dashboard (derived from ObjectSummary list) ---

export interface CommunityStatus {
  objects: ObjectSummary[];
  total_alerts: number;
  critical_count: number;
  degraded_count: number;
}
