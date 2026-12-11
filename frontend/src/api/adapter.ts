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

export interface ApiAdapter {
  readonly mode: ApiMode;

  health(): Promise<HealthResponse>;

  listObjects(): Promise<ObjectSummary[]>;
  getObject(id: string): Promise<ObjectDetail>;
  getTimeseries(id: string, query?: TimeseriesQuery): Promise<TimeSeriesChannel[]>;
  getObjectAlerts(id: string): Promise<AlertItem[]>;

  listEvents(query?: EventsQuery): Promise<EventJournalEntry[]>;

  listScenarios(): Promise<ScenarioInfo[]>;
  simulationStatus(): Promise<SimulationStatus>;
  startSimulation(scenarioId: string): Promise<StartSimulationResponse>;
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
