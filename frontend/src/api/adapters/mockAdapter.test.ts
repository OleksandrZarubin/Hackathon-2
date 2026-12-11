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
    expect(list.find((o) => o.id === "hospital-b2")?.alerts).toBe(2);
  });

  it("returns object detail with generated timeseries for every resource", async () => {
    const api = createMockAdapter();
    const d = await api.getObject("school-a1");
    expect(d.timeseries.map((c) => c.resource_id)).toEqual(d.resources.map((r) => r.resource_id));
    const battery = d.timeseries.find((c) => c.resource_id === "battery-dc");
    expect(battery?.data.at(-1)?.value).toBe(85);
  });

  it("throws a not_found ApiError for unknown objects", async () => {
    const api = createMockAdapter();
    await expect(api.getObject("nope")).rejects.toMatchObject({ kind: "not_found", status: 404 });
    await expect(api.getObjectAlerts("nope")).rejects.toBeInstanceOf(ApiError);
  });

  it("filters timeseries by resource and limit", async () => {
    const api = createMockAdapter();
    const ch = await api.getTimeseries("school-a1", { resource: "water-tank", limit: 5 });
    expect(ch).toHaveLength(1);
    expect(ch[0].data).toHaveLength(5);
  });

  it("filters and paginates events newest-first", async () => {
    const api = createMockAdapter();
    const crit = await api.listEvents({ severity: "critical" });
    expect(crit.length).toBeGreaterThan(0);
    expect(crit.every((e) => e.severity === "critical")).toBe(true);
    const all = await api.listEvents();
    const sorted = [...all].sort((a, b) => b.raised_at.localeCompare(a.raised_at));
    expect(all).toEqual(sorted);
    expect(await api.listEvents({ offset: 1, limit: 1 })).toEqual([all[1]]);
  });

  it("returns copies so callers cannot mutate state", async () => {
    const api = createMockAdapter();
    const a = await api.getObject("school-a1");
    a.resources.length = 0;
    expect((await api.getObject("school-a1")).resources.length).toBeGreaterThan(0);
  });

  it("drives the simulation lifecycle", async () => {
    let t = 1_000_000;
    const api = createMockAdapter({ now: () => t });
    const scenarios = await api.listScenarios();
    expect(scenarios.length).toBeGreaterThanOrEqual(3);

    await api.startSimulation("extended-outage");
    t += 10_000; // 10 wall seconds at speed 60 → 10 sim minutes
    let s = await api.simulationStatus();
    expect(s).toMatchObject({ running: true, scenario_id: "extended-outage" });
    expect(s.sim_time).toBeCloseTo(10);
    expect(s.real_time).toBeCloseTo(10);

    await api.stopSimulation();
    t += 10_000;
    expect((await api.stepSimulation()).sim_time).toBeCloseTo(25);
    s = await api.simulationStatus();
    expect(s.running).toBe(false);

    await api.resetSimulation();
    expect(await api.simulationStatus()).toMatchObject({ running: false, sim_time: 0, scenario_id: null });
  });

  it("rejects unknown scenarios", async () => {
    await expect(createMockAdapter().startSimulation("bogus")).rejects.toMatchObject({ kind: "http", status: 422 });
  });

  it("savePlan only journals and leaves the simulation untouched", async () => {
    const api = createMockAdapter();
    await api.startSimulation("normal-day");
    const before = await api.simulationStatus();
    const plan = await api.savePlan([{ consumer: "gym-lighting", action: "shed" }]);
    expect(plan.scenario_id).toBe("normal-day");
    const after = await api.simulationStatus();
    expect(after.scenario_id).toBe(before.scenario_id);
    expect(after.running).toBe(before.running);
    const [latest] = await api.listEvents({ limit: 1 });
    expect(latest).toMatchObject({ code: "plan.saved", decision: plan.plan_id });
  });
});
