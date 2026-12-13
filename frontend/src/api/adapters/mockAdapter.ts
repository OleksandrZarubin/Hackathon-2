/**
 * Mock adapter — contract-shaped API backed by the scripted DemoEngine.
 * All data is DEMO data (the UI shows a banner in mock mode).
 * Forecast / optimization / comparison / virtual execution / ML are NOT mocked:
 * they reject with ApiError "unsupported" (capabilities.optimizer = false),
 * so the UI never shows a fabricated forecast.
 */
import type { ApiAdapter } from "../adapter";
import { ApiError } from "../errors";
import { DemoEngine, NoActiveSimulationError, UnknownEntityError } from "../../mocks/demoEngine";
import { mockScenarios } from "../../mocks";
import type { ScenarioInfo } from "../../types/api";

export interface MockAdapterOptions {
  /** Artificial latency in ms, to exercise loading states. */
  latencyMs?: number;
  /** Clock override for tests (ms since epoch). */
  now?: () => number;
}

export function createMockAdapter({ latencyMs = 0, now = () => Date.now() }: MockAdapterOptions = {}): ApiAdapter {
  const engine = new DemoEngine(now);

  /** Runs `fn` after the simulated latency, mapping engine errors to ApiError. */
  const respond = async <T>(path: string, fn: () => T, notFoundStatus = 404): Promise<T> => {
    if (latencyMs > 0) await new Promise((r) => setTimeout(r, latencyMs));
    try {
      return structuredClone(fn());
    } catch (e) {
      if (e instanceof UnknownEntityError) throw new ApiError("not_found", path, notFoundStatus);
      if (e instanceof NoActiveSimulationError) throw new ApiError("conflict", path, 409);
      if (e instanceof RangeError) throw new ApiError("http", path, 422, e.message);
      throw e;
    }
  };

  const scenarios = (): ScenarioInfo[] =>
    mockScenarios.map(({ id, name, description, duration_minutes }) => ({ id, name, description, duration_minutes, step_seconds: 60 }));
  const unsupported = (path: string) => async (): Promise<never> => {
    if (latencyMs > 0) await new Promise((r) => setTimeout(r, latencyMs));
    throw new ApiError("unsupported", path);
  };

  return {
    mode: "mock",
    capabilities: { optimizer: false, ml: false },

    health: () => respond("/health", () => ({ status: "ok", version: "mock", ts: new Date(now()).toISOString() })),

    listObjects: () => respond("/api/v1/objects", () => engine.listObjects()),
    getObject: (id) => respond(`/api/v1/objects/${id}`, () => engine.getObject(id)),
    getTimeseries: (id, q = {}) =>
      respond(`/api/v1/objects/${id}/timeseries`, () => {
        const limit = q.limit ?? 200;
        return engine
          .getObject(id)
          .timeseries.filter((c) => !q.resource || c.resource_id === q.resource)
          .map((c) => ({ ...c, data: (q.since !== undefined ? c.data.filter((p) => p.simulation_minute >= q.since!) : c.data).slice(-limit) }));
      }),
    getObjectAlerts: (id) => respond(`/api/v1/objects/${id}/alerts`, () => engine.getObject(id).alerts),

    listEvents: (q = {}) =>
      respond("/api/v1/events", () => {
        const offset = q.offset ?? 0;
        const limit = q.limit ?? 50;
        return engine
          .listEvents()
          .filter((e) => !q.object_id || e.object_id === q.object_id)
          .filter((e) => !q.simulation_run_id || e.simulation_run_id === q.simulation_run_id)
          .filter((e) => !q.status || e.status === q.status)
          .filter((e) => !q.severity || e.severity === q.severity)
          .sort((a, b) => b.raised_at.localeCompare(a.raised_at))
          .slice(offset, offset + limit);
      }),

    acknowledgeEvent: (id) => respond(`/api/v1/events/${id}/acknowledge`, () => engine.acknowledge(id)),

    listScenarios: () => respond("/api/v1/simulation/scenarios", scenarios),
    simulationStatus: () => respond("/api/v1/simulation/status", () => engine.status()),
    startSimulation: ({ object_id, scenario_id, speed_factor }) =>
      respond("/api/v1/simulation/start", () => {
        engine.start(scenario_id, object_id, speed_factor);
        return { started: true, object_id, scenario_id };
      }),
    stopSimulation: () => respond("/api/v1/simulation/stop", () => (engine.stop(), { stopped: true })),
    pauseSimulation: () => respond("/api/v1/simulation/pause", () => (engine.pause(), { paused: true })),
    resumeSimulation: () => respond("/api/v1/simulation/resume", () => (engine.resume(), { resumed: true, auto_running: true })),
    setSimulationSpeed: (f) => respond("/api/v1/simulation/speed", () => (engine.setSpeed(f), { speed_factor: f })),
    stepSimulation: () => respond("/api/v1/simulation/step", () => engine.step()),
    resetSimulation: () => respond("/api/v1/simulation/reset", () => (engine.reset(), { reset: true })),
    savePlan: (actions) => respond("/api/v1/simulation/plan/save", () => engine.savePlan(actions)),
    getRuntimeState: () => respond("/api/v1/simulation/runtime-state", () => engine.runtimeState()),
    getMlStatus: unsupported("/api/v1/simulation/ml/status"),
    getForecast: unsupported("/api/v1/simulation/forecast"),
    getOptimizationPlan: unsupported("/api/v1/simulation/optimization/plan"),
    compareStrategies: unsupported("/api/v1/simulation/compare"),
    virtualExecute: unsupported("/api/v1/simulation/plan/virtual-execute"),

    demo: {
      setIncident: (id, incident, active) => respond("demo:incident", () => engine.setIncident(id, incident, active)),
      getIncidents: (id) => respond("demo:incidents", () => engine.incidents(id)),
      setResourceLevel: (id, rid, level) => respond("demo:level", () => engine.setResourceLevel(id, rid, level)),
      injectNotice: (id) => respond("demo:notice", () => engine.injectNotice(id)),
    },
  };
}
