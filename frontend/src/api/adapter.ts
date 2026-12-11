/**
 * ApiAdapter — the single interface every data source implements.
 *
 * Pages and hooks only ever talk to `api` from `client.ts`, which delegates
 * to whichever adapter is active (mock or HTTP). Swapping the data source
 * therefore never requires touching components.
 */
import type {
  AlertItem,
  EventJournalEntry,
  HealthResponse,
  ObjectDetail,
  ObjectSummary,
  ResetSimulationResponse,
  SavedPlan,
  ScenarioInfo,
  Severity,
  SimulationStatus,
  StartSimulationRequest,
  StartSimulationResponse,
  StepSimulationResponse,
  StopSimulationResponse,
  TimeSeriesChannel,
} from "../types/api";

export type ApiMode = "mock" | "http";

export interface TimeseriesQuery {
  resource?: string;
  /** Unix epoch seconds (inclusive lower bound). */
  since?: number;
  limit?: number;
}

export interface EventsQuery {
  object_id?: string;
  severity?: Severity;
  limit?: number;
  offset?: number;
}

export type PlanAction = Record<string, unknown>;

/**
 * What the active data source supports beyond the agreed contract. The UI
 * enables the matching controls only when a flag is true, so it never calls
 * an endpoint the backend has not agreed to.
 */
export interface ApiCapabilities {
  /** Scenario list comes from the API (false = built-in catalogue). */
  scenarioCatalog: boolean;
  /** `speed_factor` can be changed while a run is active (start-time speed is always sent). */
  runtimeSpeed: boolean;
  /**
   * Simulated time advances on its own while running. False for backend B2:
   * time moves only on POST /simulation/step, i.e. when the operator steps.
   */
  autoAdvance: boolean;
}

export type DemoIncident = "grid_outage" | "connectivity_loss" | "water_supply_loss";

/** Mock-only demo controls (absent on the HTTP adapter). */
export interface DemoControls {
  setSpeed(factor: number): Promise<void>;
  setIncident(objectId: string, incident: DemoIncident, active: boolean): Promise<void>;
  getIncidents(objectId: string): Promise<Record<DemoIncident, boolean>>;
  setResourceLevel(objectId: string, resourceId: string, level: number): Promise<void>;
  injectNotice(objectId: string | null): Promise<void>;
}

export interface ApiAdapter {
  readonly mode: ApiMode;
  readonly capabilities: ApiCapabilities;
  /** Present only on the mock adapter. */
  readonly demo?: DemoControls;

  health(): Promise<HealthResponse>;

  listObjects(): Promise<ObjectSummary[]>;
  getObject(id: string): Promise<ObjectDetail>;
  getTimeseries(id: string, query?: TimeseriesQuery): Promise<TimeSeriesChannel[]>;
  getObjectAlerts(id: string): Promise<AlertItem[]>;

  listEvents(query?: EventsQuery): Promise<EventJournalEntry[]>;

  listScenarios(): Promise<ScenarioInfo[]>;
  simulationStatus(): Promise<SimulationStatus>;
  startSimulation(request: StartSimulationRequest): Promise<StartSimulationResponse>;
  stopSimulation(): Promise<StopSimulationResponse>;
  stepSimulation(): Promise<StepSimulationResponse>;
  resetSimulation(): Promise<ResetSimulationResponse>;
  savePlan(actions: PlanAction[]): Promise<SavedPlan>;
}

/** Builds `?a=1&b=2` from defined values only; returns "" when empty. */
export function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `?${s}` : "";
}
