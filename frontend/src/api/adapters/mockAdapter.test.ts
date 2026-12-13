import { describe, expect, it } from "vitest";
import { ApiError } from "../errors";
import { createMockAdapter } from "./mockAdapter";
import { mockObjects } from "../../mocks";

describe("mock adapter", () => {
  it("lists every fixture object as a contract-shaped summary", async () => {
    const api = createMockAdapter();
    const list = await api.listObjects();
    expect(list.map((o) => o.id)).toEqual(mockObjects.map((o) => o.id));
    for (const o of list) {
      expect(Object.keys(o).sort()).toEqual(["alerts", "autonomy_hours", "category", "id", "name", "status"]);
      expect(typeof o.alerts).toBe("number");
    }
  });

  it("advertises capabilities and demo controls", () => {
    const api = createMockAdapter();
    expect(api.capabilities).toEqual({ optimizer: false, ml: false });
    expect(api.demo).toBeDefined();
  });

  it("maps unknown ids to ApiError not_found / 404", async () => {
    const api = createMockAdapter();
    await expect(api.getObject("nope")).rejects.toMatchObject({ kind: "not_found", status: 404 });
    await expect(api.getObjectAlerts("nope")).rejects.toBeInstanceOf(ApiError);
    await expect(api.startSimulation({ object_id: "school-a1", scenario_id: "bogus" })).rejects.toMatchObject({ kind: "not_found", status: 404 });
    await expect(api.startSimulation({ object_id: "nope", scenario_id: "normal-day" })).rejects.toMatchObject({ kind: "not_found", status: 404 });
    await expect(api.setSimulationSpeed(-1)).rejects.toMatchObject({ kind: "http", status: 422 });
    await expect(api.resumeSimulation()).rejects.toMatchObject({ kind: "conflict", status: 409 });
    await expect(api.getRuntimeState()).rejects.toMatchObject({ kind: "conflict", status: 409 });
  });

  it("filters timeseries by resource, since and limit", async () => {
    const api = createMockAdapter();
    const ch = await api.getTimeseries("school-a1", { resource: "water_remaining_l", limit: 5 });
    expect(ch).toHaveLength(1);
    expect(ch[0].data).toHaveLength(5);
    const last = ch[0].data.at(-1)!.simulation_minute;
    const since = await api.getTimeseries("school-a1", { resource: "water_remaining_l", since: last });
    expect(since[0].data).toHaveLength(1);
  });

  it("filters and paginates events newest-first", async () => {
    const api = createMockAdapter();
    const crit = await api.listEvents({ severity: "critical" });
    expect(crit.every((e) => e.severity === "critical")).toBe(true);
    const byObject = await api.listEvents({ object_id: "hospital-b2" });
    expect(byObject.every((e) => e.object_id === "hospital-b2")).toBe(true);
    const all = await api.listEvents();
    expect(all).toEqual([...all].sort((a, b) => b.raised_at.localeCompare(a.raised_at)));
    expect(await api.listEvents({ offset: 1, limit: 1 })).toEqual([all[1]]);
  });

  it("returns copies so callers cannot mutate state", async () => {
    const api = createMockAdapter();
    const a = await api.getObject("school-a1");
    a.resources.length = 0;
    expect((await api.getObject("school-a1")).resources.length).toBeGreaterThan(0);
  });

  it("drives the simulation through the contract endpoints", async () => {
    let t = Date.UTC(2026, 11, 12);
    const api = createMockAdapter({ now: () => t });
    expect((await api.listScenarios()).map((s) => s.id)).toEqual(["normal-day", "voltage-sag", "extended-outage"]);
    expect((await api.listScenarios())[0].step_seconds).toBe(60);
    expect(await api.startSimulation({ object_id: "school-a1", scenario_id: "extended-outage", speed_factor: 60 })).toEqual({ started: true, object_id: "school-a1", scenario_id: "extended-outage" });
    expect(await api.resumeSimulation()).toEqual({ resumed: true, auto_running: true });
    t += 10_000;
    expect(await api.simulationStatus()).toMatchObject({ running: true, auto_running: true, scenario_id: "extended-outage", object_id: "school-a1", sim_time: 10 });
    expect(await api.pauseSimulation()).toEqual({ paused: true });
    expect(await api.stepSimulation()).toEqual({ sim_time: 11, running: true });
    expect(await api.setSimulationSpeed(5)).toEqual({ speed_factor: 5 });
    expect((await api.getRuntimeState()).object_id).toBe("school-a1");
    await expect(api.getForecast()).rejects.toMatchObject({ kind: "unsupported" });
    await expect(api.getOptimizationPlan({ target_horizon_minutes: 4320 })).rejects.toMatchObject({ kind: "unsupported" });
    await api.stopSimulation();
    expect(await api.stepSimulation()).toEqual({ sim_time: 11, running: false });
    await api.resetSimulation();
    expect(await api.simulationStatus()).toMatchObject({ running: false, sim_time: 0, scenario_id: null });
  });
});
