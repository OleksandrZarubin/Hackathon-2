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
  autonomy_hours: Quantity;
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
}

export interface TimeSeriesPoint {
  ts: number; // Unix epoch seconds
  value: number;
}

export interface TimeSeriesChannel {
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
  autonomy_hours: Quantity;
  resources: ResourceState[];
  timeseries: TimeSeriesChannel[];
  alerts: AlertItem[];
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
  scenario_id: Slug | null;
  running: boolean;
  sim_time: number; // simulated minutes
  real_time: number; // wall-clock seconds
  speed_factor: number;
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
 * shapes mirror the current backend skeleton.
 */
export interface StartSimulationResponse {
  started: boolean;
  scenario_id: Slug;
}
export interface StopSimulationResponse {
  stopped: boolean;
}
export interface StepSimulationResponse {
  sim_time: number;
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
