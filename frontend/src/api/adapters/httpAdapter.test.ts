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

  it("reports B2 capabilities: speed only at start, no autoplay", () => {
    const api = createHttpAdapter({ baseUrl: "", fetchImpl: vi.fn() });
    expect(api.capabilities).toEqual({ scenarioCatalog: false, runtimeSpeed: false, autoAdvance: false });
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

  it("serves the built-in scenario catalogue until the contract has an endpoint", async () => {
    const fetchImpl = vi.fn();
    const api = createHttpAdapter({ baseUrl: "", fetchImpl });
    expect((await api.listScenarios()).map((s) => s.id)).toEqual(["normal-day", "voltage-sag", "extended-outage"]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
