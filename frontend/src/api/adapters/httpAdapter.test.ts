import { describe, expect, it, vi } from "vitest";
import { createHttpAdapter } from "./httpAdapter";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("http adapter", () => {
  it("builds contract URLs and query strings", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse([]));
    const api = createHttpAdapter({ baseUrl: "http://backend:8000/", fetchImpl });

    await api.listObjects();
    await api.getTimeseries("school a1", { resource: "battery-dc", limit: 10 });
    await api.listEvents({ severity: "warning", object_id: "school-a1", offset: 0 });
    await api.getObjectAlerts("school-a1");

    const urls = fetchImpl.mock.calls.map((c) => (c as unknown[])[0]);
    expect(urls).toEqual([
      "http://backend:8000/api/v1/objects",
      "http://backend:8000/api/v1/objects/school%20a1/timeseries?resource=battery-dc&limit=10",
      "http://backend:8000/api/v1/events?object_id=school-a1&severity=warning&offset=0",
      "http://backend:8000/api/v1/objects/school-a1/alerts",
    ]);
  });

  it("POSTs JSON bodies for simulation control", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ started: true, object_id: "school-a1", scenario_id: "normal-day" }));
    const api = createHttpAdapter({ baseUrl: "", fetchImpl });
    await api.startSimulation({ object_id: "school-a1", scenario_id: "normal-day", speed_factor: 60 });
    await api.startSimulation({ object_id: "school-a1", scenario_id: "normal-day" });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/simulation/start");
    expect(init.method).toBe("POST");
    // B2 contract: object_id + scenario_id required, speed_factor optional.
    expect(JSON.parse(String(init.body))).toEqual({ object_id: "school-a1", scenario_id: "normal-day", speed_factor: 60 });
    const second = fetchImpl.mock.calls[1] as unknown as [string, RequestInit];
    expect(JSON.parse(String(second[1].body))).toEqual({ object_id: "school-a1", scenario_id: "normal-day" });
  });

  it("reports optimizer capability (backend B3/B4)", () => {
    const api = createHttpAdapter({ baseUrl: "", fetchImpl: vi.fn() });
    expect(api.capabilities).toEqual({ optimizer: true, ml: true });
  });

  it("returns the journal newest first (the backend sends it oldest first)", async () => {
    const rows = ["2026-12-12T10:00:00Z", "2026-12-12T10:05:00Z"].map((raised_at) => ({ raised_at }));
    const api = createHttpAdapter({ baseUrl: "", fetchImpl: async () => jsonResponse(rows) });
    expect((await api.listEvents()).map((e) => e.raised_at)).toEqual([rows[1].raised_at, rows[0].raised_at]);
  });

  it("maps 404, HTTP errors and network failures to ApiError kinds", async () => {
    const notFound = createHttpAdapter({ baseUrl: "", fetchImpl: async () => new Response("", { status: 404 }) });
    await expect(notFound.getObject("x")).rejects.toMatchObject({ kind: "not_found", status: 404 });

    const serverErr = createHttpAdapter({ baseUrl: "", fetchImpl: async () => new Response("", { status: 503 }) });
    await expect(serverErr.listObjects()).rejects.toMatchObject({ kind: "http", status: 503 });

    const offline = createHttpAdapter({ baseUrl: "", fetchImpl: async () => { throw new TypeError("Failed to fetch"); } });
    await expect(offline.health()).rejects.toMatchObject({ kind: "network" });

    const badJson = createHttpAdapter({ baseUrl: "", fetchImpl: async () => new Response("not json", { status: 200 }) });
    await expect(badJson.health()).rejects.toMatchObject({ kind: "parse" });
  });

  it("times out slow requests", async () => {
    const hang: typeof fetch = (_url, init) =>
      new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
    const api = createHttpAdapter({ baseUrl: "", fetchImpl: hang, timeoutMs: 10 });
    await expect(api.listObjects()).rejects.toMatchObject({ kind: "timeout" });
  });

  it("calls the B3/B4 endpoints with contract paths and bodies", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse([]));
    const api = createHttpAdapter({ baseUrl: "", fetchImpl });
    await api.listScenarios();
    await api.pauseSimulation();
    await api.resumeSimulation();
    await api.setSimulationSpeed(10);
    await api.getRuntimeState();
    await api.getForecast(2880);
    await api.getOptimizationPlan({ target_horizon_minutes: 4320 });
    await api.compareStrategies({ target_horizon_minutes: 1440, forecast_horizon_minutes: 2880 });
    await api.virtualExecute({ shed_consumer_ids: ["gym"], horizon_minutes: 4320 });
    await api.savePlan([]);
    await api.listEvents({ simulation_run_id: "run-1", status: "active" });
    await api.acknowledgeEvent("e/1");
    await api.getMlStatus(120);
    const calls = fetchImpl.mock.calls.map((c) => {
      const [url, init] = c as unknown as [string, RequestInit];
      return `${init.method} ${url}${init.body ? ` ${String(init.body)}` : ""}`;
    });
    expect(calls).toEqual([
      "GET /api/v1/simulation/scenarios",
      "POST /api/v1/simulation/pause",
      "POST /api/v1/simulation/resume",
      'POST /api/v1/simulation/speed {"speed_factor":10}',
      "GET /api/v1/simulation/runtime-state",
      "GET /api/v1/simulation/forecast?horizon_minutes=2880",
      "GET /api/v1/simulation/optimization/plan?target_horizon_minutes=4320",
      "GET /api/v1/simulation/compare?target_horizon_minutes=1440&forecast_horizon_minutes=2880",
      'POST /api/v1/simulation/plan/virtual-execute {"shed_consumer_ids":["gym"],"horizon_minutes":4320}',
      "POST /api/v1/simulation/plan/save []",
      "GET /api/v1/events?simulation_run_id=run-1&status=active",
      "POST /api/v1/events/e%2F1/acknowledge",
      "GET /api/v1/simulation/ml/status?history_limit=120",
    ]);
  });

  it("maps 401/409 and sends X-Demo-Token only on mutating requests when set", async () => {
    const seen: Array<string | null> = [];
    const fetchImpl = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => {
      seen.push(new Headers(init?.headers).get("X-Demo-Token"));
      return jsonResponse({});
    });
    const api = createHttpAdapter({ baseUrl: "", fetchImpl, getDemoToken: () => "secret" });
    await api.simulationStatus();
    await api.stepSimulation();
    expect(seen).toEqual([null, "secret"]);

    const unauth = createHttpAdapter({ baseUrl: "", fetchImpl: async () => new Response("", { status: 401 }) });
    await expect(unauth.stepSimulation()).rejects.toMatchObject({ kind: "unauthorized", status: 401 });
    const conflict = createHttpAdapter({ baseUrl: "", fetchImpl: async () => new Response("", { status: 409 }) });
    await expect(conflict.getForecast()).rejects.toMatchObject({ kind: "conflict", status: 409 });
  });

});
