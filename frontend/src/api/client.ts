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
import type { ApiAdapter, ApiMode, EventsQuery, PlanAction, TimeseriesQuery } from "./adapter";
import { createHttpAdapter } from "./adapters/httpAdapter";
import type { CommunityStatus } from "../types/api";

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
  return createHttpAdapter({ baseUrl: API_BASE });
}

function adapter(): Promise<ApiAdapter> {
  adapterPromise ??= createAdapter(currentMode);
  return adapterPromise;
}

/** Active data source (for the header indicator). */
export function getApiMode(): ApiMode {
  return currentMode;
}

/** Replace the active adapter (tests, or a future runtime toggle). */
export function setApiAdapter(next: ApiAdapter): void {
  currentMode = next.mode;
  adapterPromise = Promise.resolve(next);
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
}

// ---- Public API surface ------------------------------------------------

export const api = {
  health: async () => (await adapter()).health(),

  listObjects: async () => (await adapter()).listObjects(),
  getObject: async (id: string) => (await adapter()).getObject(id),
  getTimeseries: async (id: string, query?: TimeseriesQuery) => (await adapter()).getTimeseries(id, query),
  getObjectAlerts: async (id: string) => (await adapter()).getObjectAlerts(id),

  listEvents: async (query?: EventsQuery) => (await adapter()).listEvents(query),

  listScenarios: async () => (await adapter()).listScenarios(),
  simulationStatus: async () => (await adapter()).simulationStatus(),
  startSimulation: async (scenarioId: string) => (await adapter()).startSimulation(scenarioId),
  stopSimulation: async () => (await adapter()).stopSimulation(),
  stepSimulation: async () => (await adapter()).stepSimulation(),
  resetSimulation: async () => (await adapter()).resetSimulation(),
  savePlan: async (actions: PlanAction[]) => (await adapter()).savePlan(actions),
} satisfies Omit<ApiAdapter, "mode">;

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

export type { ApiAdapter, ApiMode, EventsQuery, PlanAction, TimeseriesQuery } from "./adapter";
export { ApiError, errorMessageKey, isApiError } from "./errors";
