/**
 * API client — the only module pages and hooks use to reach data.
 *
 * Data source selection (first match wins):
 *   1. `?api=mock` / `?api=http` in the page URL (persisted to localStorage)
 *   2. localStorage `seac-api-mode`
 *   3. env `VITE_USE_MOCK=true` → mock, otherwise http
 *
 * HTTP base URL: `VITE_API_BASE` (empty = same origin, served via the Vite dev proxy).
 *
 * Every adapter implements `ApiAdapter`, so switching sources never changes
 * component code. Tests can inject an adapter with `setApiAdapter()`.
 */
import type { ApiAdapter, ApiCapabilities, ApiMode, DemoControls, EventsQuery, PlanQuery, TimeseriesQuery } from "./adapter";
import { createHttpAdapter } from "./adapters/httpAdapter";
import { getDemoToken } from "./demoToken";
import type { CommunityStatus, DynamicPlanAction, StartSimulationRequest, VirtualExecutionRequest } from "../types/api";

export const API_MODE_STORAGE_KEY = "seac-api-mode";

function isApiMode(v: unknown): v is ApiMode {
  return v === "mock" || v === "http";
}

export function resolveApiMode(env: { VITE_USE_MOCK?: string } = import.meta.env): ApiMode {
  try {
    const fromUrl = new URLSearchParams(globalThis.location?.search ?? "").get("api");
    if (isApiMode(fromUrl)) {
      globalThis.localStorage?.setItem(API_MODE_STORAGE_KEY, fromUrl);
      return fromUrl;
    }
    const stored = globalThis.localStorage?.getItem(API_MODE_STORAGE_KEY);
    if (isApiMode(stored)) return stored;
  } catch {
    /* no DOM / storage — fall through to env */
  }
  return env.VITE_USE_MOCK === "true" ? "mock" : "http";
}

export const API_BASE: string = import.meta.env.VITE_API_BASE ?? "";

let adapterPromise: Promise<ApiAdapter> | null = null;
let currentMode: ApiMode = resolveApiMode();

async function createAdapter(mode: ApiMode): Promise<ApiAdapter> {
  if (mode === "mock") {
    // Dynamic import keeps fixtures out of the main chunk.
    const { createMockAdapter } = await import("./adapters/mockAdapter");
    return createMockAdapter({ latencyMs: 150 });
  }
  return createHttpAdapter({ baseUrl: API_BASE, getDemoToken });
}

function adapter(): Promise<ApiAdapter> {
  adapterPromise ??= createAdapter(currentMode);
  return adapterPromise;
}

/**
 * Identical GETs issued while one is in flight share its promise, so several
 * components polling the same endpoint cause a single request.
 */
const inflight = new Map<string, Promise<unknown>>();
function shared<T>(key: string, run: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const p = run().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}
const read = <T>(key: string, call: (a: ApiAdapter) => Promise<T>) => shared(`${currentMode}:${key}`, async () => call(await adapter()));

/** Active data source (for the header indicator). */
export function getApiMode(): ApiMode {
  return currentMode;
}

/** Replace the active adapter (tests, or a future runtime toggle). */
export function setApiAdapter(next: ApiAdapter): void {
  currentMode = next.mode;
  adapterPromise = Promise.resolve(next);
  inflight.clear();
}

/** Capabilities of the active adapter beyond the agreed contract. */
export async function getCapabilities(): Promise<ApiCapabilities> {
  return (await adapter()).capabilities;
}

/** Mock-only demo controls; null with the real backend. */
export async function getDemoControls(): Promise<DemoControls | null> {
  return (await adapter()).demo ?? null;
}

/** Persist a data-source choice and drop the cached adapter. */
export function setApiMode(mode: ApiMode): void {
  try {
    globalThis.localStorage?.setItem(API_MODE_STORAGE_KEY, mode);
  } catch {
    /* ignore */
  }
  currentMode = mode;
  adapterPromise = null;
  inflight.clear();
}

// ---- Public API surface ------------------------------------------------

export const api = {
  health: () => read("health", (a) => a.health()),

  listObjects: () => read("objects", (a) => a.listObjects()),
  getObject: (id: string) => read(`object:${id}`, (a) => a.getObject(id)),
  getTimeseries: (id: string, query?: TimeseriesQuery) => read(`ts:${id}:${JSON.stringify(query ?? {})}`, (a) => a.getTimeseries(id, query)),
  getObjectAlerts: (id: string) => read(`alerts:${id}`, (a) => a.getObjectAlerts(id)),

  listEvents: (query?: EventsQuery) => read(`events:${JSON.stringify(query ?? {})}`, (a) => a.listEvents(query)),
  acknowledgeEvent: async (id: string) => (await adapter()).acknowledgeEvent(id),

  listScenarios: () => read("scenarios", (a) => a.listScenarios()),
  simulationStatus: () => read("sim-status", (a) => a.simulationStatus()),
  // Mutations are never shared.
  startSimulation: async (request: StartSimulationRequest) => (await adapter()).startSimulation(request),
  stopSimulation: async () => (await adapter()).stopSimulation(),
  pauseSimulation: async () => (await adapter()).pauseSimulation(),
  resumeSimulation: async () => (await adapter()).resumeSimulation(),
  setSimulationSpeed: async (speedFactor: number) => (await adapter()).setSimulationSpeed(speedFactor),
  stepSimulation: async () => (await adapter()).stepSimulation(),
  resetSimulation: async () => (await adapter()).resetSimulation(),

  getRuntimeState: () => read("runtime-state", (a) => a.getRuntimeState()),
  getMlStatus: (historyLimit?: number) => read(`ml:${historyLimit ?? ""}`, (a) => a.getMlStatus(historyLimit)),
  getForecast: (horizonMinutes?: number) => read(`forecast:${horizonMinutes ?? ""}`, (a) => a.getForecast(horizonMinutes)),
  // Slow, on-demand computations: shared while in flight, never polled.
  getOptimizationPlan: (query: PlanQuery) => read(`plan:${JSON.stringify(query)}`, (a) => a.getOptimizationPlan(query)),
  compareStrategies: (query: PlanQuery) => read(`compare:${JSON.stringify(query)}`, (a) => a.compareStrategies(query)),
  virtualExecute: async (request: VirtualExecutionRequest) => (await adapter()).virtualExecute(request),
  savePlan: async (actions: DynamicPlanAction[]) => (await adapter()).savePlan(actions),
} satisfies Omit<ApiAdapter, "mode" | "capabilities" | "demo">;

/** Derived aggregate for the Resident Dashboard. */
export async function getCommunityStatus(): Promise<CommunityStatus> {
  const objects = await api.listObjects();
  return {
    objects,
    total_alerts: objects.reduce((s, o) => s + o.alerts, 0),
    critical_count: objects.filter((o) => o.status === "critical").length,
    degraded_count: objects.filter((o) => o.status === "degraded").length,
  };
}

export type { ApiAdapter, ApiCapabilities, ApiMode, DemoControls, DemoIncident, EventsQuery, PlanQuery, TimeseriesQuery } from "./adapter";
export { getDemoToken, setDemoToken } from "./demoToken";
export { ApiError, errorMessageKey, isApiError } from "./errors";
