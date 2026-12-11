/**
 * Axios client — switches between real backend and mock server
 * based on VITE_API_BASE env variable.
 *
 * During frontend-only development set:
 *   VITE_API_BASE=http://localhost:4000   (json-server mock)
 *   VITE_USE_MOCK=true                    (bypass axios, use mocks/ directly)
 */
import type {
  AlertItem,
  CommunityStatus,
  EventJournalEntry,
  ObjectDetail,
  ObjectSummary,
  SavedPlan,
  SimulationStatus,
  TimeSeriesChannel,
} from "../types/api";

// When VITE_USE_MOCK=true the functions return mock data directly.
const USE_MOCK = import.meta.env.VITE_USE_MOCK === "true";
const BASE = import.meta.env.VITE_API_BASE ?? "http://localhost:8000";

async function get<T>(path: string): Promise<T> {
  if (USE_MOCK) {
    // Dynamic import keeps mock data tree-shakeable in production
    const { getMock } = await import("../mocks/index");
    return getMock<T>(path);
  }
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${path}`);
  return res.json() as Promise<T>;
}

async function post<T>(path: string, body?: unknown): Promise<T> {
  if (USE_MOCK) {
    const { postMock } = await import("../mocks/index");
    return postMock<T>(path, body);
  }
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${path}`);
  return res.json() as Promise<T>;
}

// ---- Public API surface ------------------------------------------------

export const api = {
  // Health
  health: () => get<{ status: string; version: string; ts: string }>("/health"),

  // Objects
  listObjects: () => get<ObjectSummary[]>("/api/v1/objects"),
  getObject: (id: string) => get<ObjectDetail>(`/api/v1/objects/${id}`),
  getTimeseries: (id: string, resource?: string, since?: number) => {
    const params = new URLSearchParams();
    if (resource) params.set("resource", resource);
    if (since !== undefined) params.set("since", String(since));
    const qs = params.toString();
    return get<TimeSeriesChannel[]>(`/api/v1/objects/${id}/timeseries${qs ? `?${qs}` : ""}`);
  },
  getObjectAlerts: (id: string) => get<AlertItem[]>(`/api/v1/objects/${id}/alerts`),

  // Events
  listEvents: (params?: { object_id?: string; severity?: string; limit?: number; offset?: number }) => {
    const qs = new URLSearchParams();
    if (params?.object_id) qs.set("object_id", params.object_id);
    if (params?.severity) qs.set("severity", params.severity);
    if (params?.limit !== undefined) qs.set("limit", String(params.limit));
    if (params?.offset !== undefined) qs.set("offset", String(params.offset));
    return get<EventJournalEntry[]>(`/api/v1/events${qs.toString() ? `?${qs}` : ""}`);
  },

  // Simulation
  simulationStatus: () => get<SimulationStatus>("/api/v1/simulation/status"),
  startSimulation: (scenario_id: string) => post<{ started: boolean; scenario_id: string }>("/api/v1/simulation/start", { scenario_id }),
  stopSimulation: () => post<{ stopped: boolean }>("/api/v1/simulation/stop"),
  stepSimulation: () => post<{ sim_time: number }>("/api/v1/simulation/step"),
  resetSimulation: () => post<{ reset: boolean }>("/api/v1/simulation/reset"),
  savePlan: (actions: Record<string, unknown>[]) => post<SavedPlan>("/api/v1/simulation/plan/save", actions),
};

// Derived aggregate for Resident Dashboard
export async function getCommunityStatus(): Promise<CommunityStatus> {
  const objects = await api.listObjects();
  return {
    objects,
    total_alerts: objects.reduce((s, o) => s + o.alerts, 0),
    critical_count: objects.filter((o) => o.status === "critical").length,
    degraded_count: objects.filter((o) => o.status === "degraded").length,
  };
}
