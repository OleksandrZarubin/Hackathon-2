/**
 * HTTP adapter — talks to the FastAPI backend described in contracts/openapi.json.
 */
import { buildQuery, type ApiAdapter } from "../adapter";
import { ApiError } from "../errors";
import { BUILTIN_SCENARIOS } from "../scenarioCatalog";
import type { ScenarioInfo } from "../../types/api";

export interface HttpAdapterOptions {
  /** Base URL, e.g. "http://localhost:8000". Empty string = same origin (Vite proxy). */
  baseUrl: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export function createHttpAdapter({ baseUrl, timeoutMs = 10_000, fetchImpl }: HttpAdapterOptions): ApiAdapter {
  const base = baseUrl.replace(/\/+$/, "");
  const doFetch: typeof fetch = fetchImpl ?? ((...args) => globalThis.fetch(...args));

  async function request<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, {
        method,
        headers: body !== undefined ? { "Content-Type": "application/json", Accept: "application/json" } : { Accept: "application/json" },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch (e) {
      if (controller.signal.aborted) throw new ApiError("timeout", path);
      throw new ApiError("network", path, null, e instanceof Error ? e.message : undefined);
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 404) throw new ApiError("not_found", path, 404);
    if (!res.ok) throw new ApiError("http", path, res.status, `${res.status} ${res.statusText}: ${path}`);
    try {
      return (await res.json()) as T;
    } catch {
      throw new ApiError("parse", path, res.status);
    }
  }

  const get = <T>(path: string) => request<T>("GET", path);
  const post = <T>(path: string, body?: unknown) => request<T>("POST", path, body);
  const enc = encodeURIComponent;

  return {
    mode: "http",
    // Flip a flag once the matching contract change is agreed (see FRONTEND_NEXT.md).
    // B2: no scenario list endpoint, speed only at start, no autoplay loop.
    capabilities: { scenarioCatalog: false, runtimeSpeed: false, autoAdvance: false },
    health: () => get("/health"),

    listObjects: () => get("/api/v1/objects"),
    getObject: (id) => get(`/api/v1/objects/${enc(id)}`),
    getTimeseries: (id, q = {}) =>
      get(`/api/v1/objects/${enc(id)}/timeseries${buildQuery({ resource: q.resource, since: q.since, limit: q.limit })}`),
    getObjectAlerts: (id) => get(`/api/v1/objects/${enc(id)}/alerts`),

    listEvents: (q = {}) =>
      get(`/api/v1/events${buildQuery({ object_id: q.object_id, severity: q.severity, limit: q.limit, offset: q.offset })}`),

    // TODO(contract): switch to GET /api/v1/scenarios once it is added to openapi.json.
    listScenarios: async (): Promise<ScenarioInfo[]> => structuredClone([...BUILTIN_SCENARIOS]),
    simulationStatus: () => get("/api/v1/simulation/status"),
    // B2 contract: { object_id, scenario_id, speed_factor? }; 404 for an unknown id.
    startSimulation: ({ object_id, scenario_id, speed_factor }) => post("/api/v1/simulation/start", { object_id, scenario_id, ...(speed_factor !== undefined ? { speed_factor } : {}) }),
    stopSimulation: () => post("/api/v1/simulation/stop"),
    stepSimulation: () => post("/api/v1/simulation/step"),
    resetSimulation: () => post("/api/v1/simulation/reset"),
    savePlan: (actions) => post("/api/v1/simulation/plan/save", actions),
  };
}
