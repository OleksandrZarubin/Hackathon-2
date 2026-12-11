/**
 * Mock adapter — in-memory implementation of the API contract.
 *
 * Stateful where it matters for demoing the UI without a backend:
 * the simulation can be started, stepped, stopped and reset, and saved
 * plans are appended to the event journal. All returned values are deep
 * copies, so components cannot mutate fixtures.
 */
import type { ApiAdapter } from "../adapter";
import { ApiError } from "../errors";
import { generateTimeseries, mockEvents, mockObjects, mockScenarios } from "../../mocks";
import type { EventJournalEntry, ObjectDetail, ObjectSummary, SavedPlan, SimulationStatus } from "../../types/api";

export interface MockAdapterOptions {
  /** Artificial latency in ms, to exercise loading states. */
  latencyMs?: number;
  /** Clock override for tests (ms since epoch). */
  now?: () => number;
}

const STEP_MINUTES = 15;
const SPEED_FACTOR = 60; // 1 wall second = 1 simulated minute

export function toSummary(d: ObjectDetail): ObjectSummary {
  return {
    id: d.id,
    name: d.name,
    category: d.category,
    status: d.status,
    autonomy_hours: d.autonomy_hours,
    alerts: d.alerts.filter((a) => !a.acknowledged).length,
  };
}

export function createMockAdapter({ latencyMs = 0, now = () => Date.now() }: MockAdapterOptions = {}): ApiAdapter {
  const objects: ObjectDetail[] = structuredClone(mockObjects).map((o) => ({
    ...o,
    timeseries: o.timeseries.length ? o.timeseries : generateTimeseries(o),
  }));
  const events: EventJournalEntry[] = structuredClone(mockEvents);

  // Simulation state. `runningSince` is the wall-clock ms when the current run segment began.
  let sim: SimulationStatus = { scenario_id: null, running: false, sim_time: 0, real_time: 0, speed_factor: SPEED_FACTOR };
  let runningSince: number | null = null;
  let seq = 0;

  const respond = async <T>(value: T): Promise<T> => {
    if (latencyMs > 0) await new Promise((r) => setTimeout(r, latencyMs));
    return structuredClone(value);
  };

  const findObject = (id: string, path: string): ObjectDetail => {
    const o = objects.find((x) => x.id === id);
    if (!o) throw new ApiError("not_found", path, 404);
    return o;
  };

  /** Folds elapsed wall time of the running segment into sim state. */
  const settle = () => {
    if (sim.running && runningSince !== null) {
      const t = now();
      const elapsedS = (t - runningSince) / 1000;
      sim = {
        ...sim,
        real_time: sim.real_time + elapsedS,
        sim_time: sim.sim_time + (elapsedS * sim.speed_factor) / 60,
      };
      runningSince = t;
    }
  };

  const journal = (entry: Omit<EventJournalEntry, "id" | "raised_at" | "resolved_at" | "decision"> & { decision?: string | null }) => {
    events.unshift({
      id: `mock-evt-${++seq}`,
      raised_at: new Date(now()).toISOString(),
      resolved_at: null,
      decision: null,
      ...entry,
    });
  };

  return {
    mode: "mock",

    health: () => respond({ status: "ok", version: "mock", ts: new Date(now()).toISOString() }),

    listObjects: () => respond(objects.map(toSummary)),

    getObject: async (id) => respond(findObject(id, `/api/v1/objects/${id}`)),

    getTimeseries: async (id, q = {}) => {
      const o = findObject(id, `/api/v1/objects/${id}/timeseries`);
      const limit = q.limit ?? 200;
      const channels = o.timeseries
        .filter((c) => !q.resource || c.resource_id === q.resource)
        .map((c) => {
          const pts = q.since !== undefined ? c.data.filter((p) => p.ts >= q.since!) : c.data;
          return { ...c, data: pts.slice(-limit) };
        });
      return respond(channels);
    },

    getObjectAlerts: async (id) => respond(findObject(id, `/api/v1/objects/${id}/alerts`).alerts),

    listEvents: (q = {}) => {
      const offset = q.offset ?? 0;
      const limit = q.limit ?? 50;
      const filtered = events
        .filter((e) => !q.object_id || e.object_id === q.object_id)
        .filter((e) => !q.severity || e.severity === q.severity)
        .sort((a, b) => b.raised_at.localeCompare(a.raised_at));
      return respond(filtered.slice(offset, offset + limit));
    },

    listScenarios: () => respond(mockScenarios),

    simulationStatus: () => {
      settle();
      return respond(sim);
    },

    startSimulation: async (scenarioId) => {
      if (!mockScenarios.some((s) => s.id === scenarioId)) {
        throw new ApiError("http", "/api/v1/simulation/start", 422, `Unknown scenario: ${scenarioId}`);
      }
      settle();
      sim = { ...sim, scenario_id: scenarioId, running: true };
      runningSince = now();
      journal({ object_id: null, code: "simulation.started", severity: "info", message: { en: "Simulation started", uk: "Симуляцію запущено" }, params: { scenario_id: scenarioId } });
      return respond({ started: true, scenario_id: scenarioId });
    },

    stopSimulation: async () => {
      settle();
      sim = { ...sim, running: false };
      runningSince = null;
      return respond({ stopped: true });
    },

    stepSimulation: async () => {
      settle();
      sim = { ...sim, sim_time: sim.sim_time + STEP_MINUTES };
      return respond({ sim_time: sim.sim_time });
    },

    resetSimulation: async () => {
      sim = { scenario_id: null, running: false, sim_time: 0, real_time: 0, speed_factor: SPEED_FACTOR };
      runningSince = null;
      return respond({ reset: true });
    },

    // Safety rule 4: saving a plan only journals it — it never changes simulator state.
    savePlan: async (actions) => {
      const plan: SavedPlan = {
        plan_id: `mock-plan-${++seq}`,
        scenario_id: sim.scenario_id ?? "none",
        created_at: new Date(now()).toISOString(),
        actions: structuredClone(actions),
      };
      journal({
        object_id: null,
        code: "plan.saved",
        severity: "info",
        message: { en: "Operator saved a resource-saving plan", uk: "Оператор зберіг план економії ресурсів" },
        params: { plan_id: plan.plan_id, actions: actions.length },
        decision: plan.plan_id,
      });
      return respond(plan);
    },
  };
}
