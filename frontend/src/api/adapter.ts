/**
 * ApiAdapter — the single interface every data source implements.
 *
 * Pages and hooks only ever talk to `api` from `client.ts`, which delegates
 * to whichever adapter is active (mock or HTTP). Swapping the data source
 * therefore never requires touching components.
 */
import type {
  AlertItem,
  AutonomyForecastResponse,
  DynamicPlanAction,
  EventJournalEntry,
  EventStatus,
  HealthResponse,
  MLModelStatusResponse,
  ObjectDetail,
  ObjectSummary,
  OptimizationPlanResponse,
  PauseSimulationResponse,
  ResetSimulationResponse,
  ResumeSimulationResponse,
  RuntimeStateResponse,
  SavedPlan,
  ScenarioInfo,
  Severity,
  SimulationStatus,
  SpeedSimulationResponse,
  StartSimulationRequest,
  StartSimulationResponse,
  StepSimulationResponse,
  StopSimulationResponse,
  StrategyComparisonResponse,
  TimeSeriesChannel,
  VirtualExecutionRequest,
  VirtualExecutionResponse,
} from "../types/api";

export type ApiMode = "mock" | "http";

export interface TimeseriesQuery {
  /** Telemetry channel key, e.g. "battery_soc_percent". */
  resource?: string;
  /** Lower bound in SIMULATED MINUTES (`TimeSeriesPoint.simulation_minute`), inclusive. */
  since?: number;
  limit?: number;
}

export interface EventsQuery {
  object_id?: string;
  /** Only this run (id from SimulationStatus); omit for all history. */
  simulation_run_id?: string;
  status?: EventStatus;
  severity?: Severity;
  limit?: number;
  offset?: number;
}

export interface PlanQuery {
  /** Required by the backend. */
  target_horizon_minutes: number;
  forecast_horizon_minutes?: number;
}

/** What the active data source supports. The UI only calls what is supported. */
export interface ApiCapabilities {
  /**
   * Autonomy forecast, optimization plan, strategy comparison and virtual
   * execution (backend B3/B4). False for the mock: the frontend never
   * fabricates forecasts.
   */
  optimizer: boolean;
  /** Isolation Forest status and scores (contract 0.4.0). False for the mock: no invented ML results. */
  ml: boolean;
}

export type DemoIncident = "grid_outage" | "connectivity_loss" | "water_supply_loss";

/** Mock-only demo controls (absent on the HTTP adapter). */
export interface DemoControls {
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

  /** Newest first, whatever order the source uses. */
  listEvents(query?: EventsQuery): Promise<EventJournalEntry[]>;
  /** Operator action active → acknowledged; never resolves (404 if unknown or resolved). */
  acknowledgeEvent(id: string): Promise<EventJournalEntry>;

  listScenarios(): Promise<ScenarioInfo[]>;
  simulationStatus(): Promise<SimulationStatus>;
  startSimulation(request: StartSimulationRequest): Promise<StartSimulationResponse>;
  stopSimulation(): Promise<StopSimulationResponse>;
  /** Stop the auto-advance loop, keep the run loaded. */
  pauseSimulation(): Promise<PauseSimulationResponse>;
  /** Start/continue the auto-advance loop (409 when no run is loaded). */
  resumeSimulation(): Promise<ResumeSimulationResponse>;
  setSimulationSpeed(speedFactor: number): Promise<SpeedSimulationResponse>;
  stepSimulation(): Promise<StepSimulationResponse>;
  resetSimulation(): Promise<ResetSimulationResponse>;

  /** Active run only (409 otherwise). */
  getRuntimeState(): Promise<RuntimeStateResponse>;
  /** Isolation Forest status, current score and history; never 404s. Read-only, advisory. */
  getMlStatus(historyLimit?: number): Promise<MLModelStatusResponse>;
  getForecast(horizonMinutes?: number): Promise<AutonomyForecastResponse>;
  /** Slow (seconds): call on demand, never poll. */
  getOptimizationPlan(query: PlanQuery): Promise<OptimizationPlanResponse>;
  /** Slowest endpoint: explicit user action only. */
  compareStrategies(query: PlanQuery): Promise<StrategyComparisonResponse>;
  /** Applies a shed set to a COPY of the twin; changes nothing live. */
  virtualExecute(request: VirtualExecutionRequest): Promise<VirtualExecutionResponse>;
  /** Journal only (safety S-4). */
  savePlan(actions: DynamicPlanAction[]): Promise<SavedPlan>;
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
