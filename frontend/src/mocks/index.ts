/**
 * Mock API dispatcher.
 * Maps URL paths to static JSON fixtures in this folder.
 * Used when VITE_USE_MOCK=true.
 */
import objects from "./objects.json";
import events from "./events.json";
import simulation from "./simulation.json";

const fixtures: Record<string, unknown> = {
  "/api/v1/objects": objects,
  "/api/v1/events": events,
  "/api/v1/simulation/status": simulation.status,
  "/health": { status: "ok", version: "0.1.0-mock", ts: new Date().toISOString() },
};

export function getMock<T>(path: string): T {
  // Strip query string
  const key = path.split("?")[0];

  // Object detail  /api/v1/objects/:id
  const objectDetailMatch = key.match(/^\/api\/v1\/objects\/([^/]+)$/);
  if (objectDetailMatch) {
    const id = objectDetailMatch[1];
    const found = (objects as Array<{ id: string }>).find((o) => o.id === id);
    if (!found) throw Object.assign(new Error("Not Found"), { status: 404 });
    return found as T;
  }

  // Timeseries  /api/v1/objects/:id/timeseries
  if (key.match(/^\/api\/v1\/objects\/[^/]+\/timeseries$/)) return [] as T;
  // Object alerts  /api/v1/objects/:id/alerts
  if (key.match(/^\/api\/v1\/objects\/[^/]+\/alerts$/)) return [] as T;

  if (key in fixtures) return fixtures[key] as T;
  throw Object.assign(new Error(`No mock for path: ${key}`), { status: 404 });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function postMock<T>(path: string, _body?: unknown): T {
  const key = path.split("?")[0];
  if (key === "/api/v1/simulation/start") return { started: true, scenario_id: "mock" } as T;
  if (key === "/api/v1/simulation/stop") return { stopped: true } as T;
  if (key === "/api/v1/simulation/reset") return { reset: true } as T;
  if (key === "/api/v1/simulation/step") return { sim_time: 0 } as T;
  if (key === "/api/v1/simulation/plan/save")
    return { plan_id: "mock-plan", scenario_id: "mock", created_at: new Date().toISOString(), actions: [] } as T;
  throw Object.assign(new Error(`No mock POST for path: ${key}`), { status: 404 });
}
