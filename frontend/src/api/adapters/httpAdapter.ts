/**
 * HTTP adapter — talks to the FastAPI backend described in contracts/openapi.json (0.4.0).
 */
import { buildQuery, type ApiAdapter } from "../adapter";
import type { EventJournalEntry } from "../../types/api";
import { ApiError } from "../errors";

export interface HttpAdapterOptions {
  /** Base URL, e.g. "http://localhost:8000". Empty string = same origin (Vite proxy). */
  baseUrl: string;
  timeoutMs?: number;
  /** Optimizer endpoints can take tens of seconds (strategy comparison observed at 16 s+). */
  slowTimeoutMs?: number;
  fetchImpl?: typeof fetch;
  /** Operator token sent as X-Demo-Token on mutating requests (see api/demoToken.ts). */
  getDemoToken?: () => string | null;
}

export function createHttpAdapter({ baseUrl, timeoutMs = 10_000, slowTimeoutMs = 120_000, fetchImpl, getDemoToken = () => null }: HttpAdapterOptions): ApiAdapter {
  const base = baseUrl.replace(/\/+$/, "");
  const doFetch: typeof fetch = fetchImpl ?? ((...args) => globalThis.fetch(...args));

  async function request<T>(method: "GET" | "POST", path: string, body?: unknown, timeout = timeoutMs): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const headers: Record<string, string> = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const token = method === "POST" ? getDemoToken() : null;
    if (token) headers["X-Demo-Token"] = token;
    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: controller.signal });
    } catch (e) {
      if (controller.signal.aborted) throw new ApiError("timeout", path);
      throw new ApiError("network", path, null, e instanceof Error ? e.message : undefined);
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 404) throw new ApiError("not_found", path, 404);
    if (res.status === 401) throw new ApiError("unauthorized", path, 401);
    if (res.status === 409) throw new ApiError("conflict", path, 409);
    if (!res.ok) throw new ApiError("http", path, res.status, `${res.status} ${res.statusText}: ${path}`);
    try {
      return (await res.json()) as T;
    } catch {
      throw new ApiError("parse", path, res.status);
    }
  }

  const get = <T>(path: string, timeout?: number) => request<T>("GET", path, undefined, timeout);
  const post = <T>(path: string, body?: unknown, timeout?: number) => request<T>("POST", path, body, timeout);
  const enc = encodeURIComponent;
  const sim = "/api/v1/simulation";

  return {
    mode: "http",
    capabilities: { optimizer: true, ml: true },
    health: () => get("/health"),

    listObjects: () => get("/api/v1/objects"),
    getObject: (id) => get(`/api/v1/objects/${enc(id)}`),
    getTimeseries: (id, q = {}) =>
      get(`/api/v1/objects/${enc(id)}/timeseries${buildQuery({ resource: q.resource, since: q.since, limit: q.limit })}`),
    getObjectAlerts: (id) => get(`/api/v1/objects/${enc(id)}/alerts`),

    // The backend returns the journal oldest first (backend/app/journal.py); the UI needs the newest on top.
    listEvents: async (q = {}) => {
      const list = await get<EventJournalEntry[]>(
        `/api/v1/events${buildQuery({ object_id: q.object_id, simulation_run_id: q.simulation_run_id, status: q.status, severity: q.severity, limit: q.limit, offset: q.offset })}`,
      );
      return list.sort((a, b) => b.raised_at.localeCompare(a.raised_at));
    },
    acknowledgeEvent: (id) => post(`/api/v1/events/${enc(id)}/acknowledge`),

    listScenarios: () => get(`${sim}/scenarios`),
    simulationStatus: () => get(`${sim}/status`),
    startSimulation: ({ object_id, scenario_id, speed_factor }) => post(`${sim}/start`, { object_id, scenario_id, ...(speed_factor !== undefined ? { speed_factor } : {}) }),
    stopSimulation: () => post(`${sim}/stop`),
    pauseSimulation: () => post(`${sim}/pause`),
    resumeSimulation: () => post(`${sim}/resume`),
    setSimulationSpeed: (speed_factor) => post(`${sim}/speed`, { speed_factor }),
    stepSimulation: () => post(`${sim}/step`),
    resetSimulation: () => post(`${sim}/reset`),

    getRuntimeState: () => get(`${sim}/runtime-state`),
    getMlStatus: (historyLimit) => get(`${sim}/ml/status${buildQuery({ history_limit: historyLimit })}`),
    getForecast: (horizon) => get(`${sim}/forecast${buildQuery({ horizon_minutes: horizon })}`, slowTimeoutMs),
    getOptimizationPlan: (q) => get(`${sim}/optimization/plan${buildQuery({ target_horizon_minutes: q.target_horizon_minutes, forecast_horizon_minutes: q.forecast_horizon_minutes })}`, slowTimeoutMs),
    compareStrategies: (q) => get(`${sim}/compare${buildQuery({ target_horizon_minutes: q.target_horizon_minutes, forecast_horizon_minutes: q.forecast_horizon_minutes })}`, slowTimeoutMs),
    virtualExecute: (req) => post(`${sim}/plan/virtual-execute`, req, slowTimeoutMs),
    savePlan: (actions) => post(`${sim}/plan/save`, actions),
  };
}
