import { action } from "../test/b4Fixtures";
import { describe, expect, it } from "vitest";
import { DemoEngine, NoActiveSimulationError, UnknownEntityError } from "./demoEngine";

function clock(start = Date.UTC(2026, 11, 12, 10, 0, 0)) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe("DemoEngine (scripted mock, not physics)", () => {
  it("starts idle with seeded history and contract-shaped objects", () => {
    const c = clock();
    const e = new DemoEngine(c.now);
    expect(e.status()).toMatchObject({ running: false, sim_time: 0, scenario_id: null });
    const school = e.getObject("school-a1");
    expect(school.status).toBe("ok");
    expect(school.timeseries.length).toBeGreaterThan(0);
    expect(school.timeseries.every((ch) => ch.data.length > 100)).toBe(true);
    expect(school.anomaly_score).toBeNull();
    expect("mock" in school).toBe(false);
  });

  it("advances by wall clock at speed_factor and is independent of read frequency", () => {
    const a = clock();
    const b = clock();
    const fast = new DemoEngine(a.now);
    const slow = new DemoEngine(b.now);
    fast.start("extended-outage", "school-a1");
    slow.start("extended-outage", "school-a1");
    fast.resume();
    slow.resume();
    for (let i = 0; i < 30; i++) {
      a.advance(1000);
      fast.status(); // polled every second
    }
    b.advance(30_000); // read once
    expect(fast.status().sim_time).toBe(30);
    expect(slow.status().sim_time).toBe(30);
    expect(fast.getObject("school-a1").resources).toEqual(slow.getObject("school-a1").resources);
  });

  it("extended outage takes the grid offline, drains storage and raises alerts", () => {
    const c = clock();
    const e = new DemoEngine(c.now);
    const before = e.getObject("school-a1").resources.find((r) => r.resource_id === "battery-dc")!.level;
    e.start("extended-outage", "school-a1");
    e.resume();
    c.advance(60_000); // 60 simulated minutes (outage from minute 10)
    const school = e.getObject("school-a1");
    const grid = school.resources.find((r) => r.resource_id === "grid-ac")!;
    const battery = school.resources.find((r) => r.resource_id === "battery-dc")!;
    expect(grid.status).toBe("offline");
    expect(battery.level).toBeLessThan(before);
    expect(battery.trend).toBe("falling");
    expect(school.status).not.toBe("ok");
    expect(school.alerts.map((a) => a.reason_code)).toContain("grid.outage");
    expect(school.equipment?.find((x) => x.id === "elevator-1")?.status).toBe("offline");
    expect(school.consumers?.find((x) => x.id === "elevator")?.powered).toBe(false);
    const voltage = school.timeseries.find((ch) => ch.quantity === "voltage_v")!;
    expect(voltage.data.at(-1)!.value).toBe(0);
    expect(e.listEvents().some((ev) => ev.code === "grid.outage" && ev.object_id === "school-a1" && ev.status === "active" && !ev.resolved_at)).toBe(true);
  });

  it("simulates only the run's object; the others keep their snapshot (as in B2)", () => {
    const c = clock();
    const e = new DemoEngine(c.now);
    const schoolBefore = e.getObject("school-a1");
    e.start("extended-outage", "hospital-b2");
    e.resume();
    c.advance(30_000);
    expect(e.getObject("hospital-b2").alerts.some((a) => a.reason_code === "grid.outage")).toBe(true);
    const school = e.getObject("school-a1");
    expect(school.alerts).toEqual([]);
    expect(school.resources).toEqual(schoolBefore.resources);
    expect(school.timeseries).toEqual(schoolBefore.timeseries);
    expect(e.status().object_id).toBe("hospital-b2");
  });

  it("mirrors the B2 shapes: telemetry keys, null autonomy", () => {
    const e = new DemoEngine(clock().now);
    const school = e.getObject("school-a1");
    expect(school.autonomy_hours).toBeNull();
    expect(e.listObjects().every((o) => o.autonomy_hours === null)).toBe(true);
    const keys = school.timeseries.map((ch) => ch.quantity);
    for (const k of ["voltage_v", "current_a", "load_power_kw", "served_power_kw", "grid_power_kw", "solar_power_kw", "battery_power_kw", "battery_soc_percent", "battery_temperature_c", "fuel_remaining_l", "water_remaining_l", "indoor_temperature_c", "outdoor_temperature_c"]) {
      expect(keys).toContain(k);
    }
    expect(school.timeseries.every((ch) => ch.resource_id === ch.quantity)).toBe(true);
  });

  it("mirrors the B4 loop: start loads, resume/pause drive time, step while loaded, ×60 = 1 virtual min/s", () => {
    const c = clock();
    const e = new DemoEngine(c.now);
    e.start("normal-day", "school-a1");
    c.advance(5000);
    expect(e.status()).toMatchObject({ running: true, auto_running: false, sim_time: 0 });
    e.resume();
    c.advance(5000);
    expect(e.status()).toMatchObject({ running: true, auto_running: true, sim_time: 5 });
    e.pause();
    c.advance(60_000);
    expect(e.status()).toMatchObject({ running: true, auto_running: false, sim_time: 5 });
    expect(e.step()).toEqual({ sim_time: 6, running: true });
    e.setSpeed(600); // ×600 = 10 virtual minutes per real second
    e.resume();
    c.advance(1000);
    expect(e.status().sim_time).toBe(16);
    e.stop();
    expect(e.status()).toMatchObject({ running: false, auto_running: false });
    expect(e.step()).toEqual({ sim_time: 16, running: false });
    expect(() => e.setSpeed(0)).toThrow(RangeError);
    expect(() => e.start("normal-day", "school-a1", 0)).toThrow(RangeError);
  });

  it("runtime state lists served consumers of the active run only", () => {
    const e = new DemoEngine(clock().now);
    expect(() => e.runtimeState()).toThrow(NoActiveSimulationError);
    e.start("normal-day", "school-a1");
    const rt = e.runtimeState();
    expect(rt).toMatchObject({ object_id: "school-a1", scenario_id: "normal-day", sim_time_minutes: 0 });
    expect(rt.consumers.length).toBeGreaterThan(0);
    expect(rt.consumers.every((c) => typeof c.served === "boolean")).toBe(true);
  });


  it("auto-stops at the scenario duration", () => {
    const c = clock();
    const e = new DemoEngine(c.now);
    e.start("voltage-sag", "school-a1"); // 60 min
    e.resume();
    c.advance(120_000);
    expect(e.status()).toMatchObject({ running: false, sim_time: 60 });
    expect(e.listEvents()[0].code).toBe("simulation.finished");
  });

  it("voltage sag shows in telemetry and resolves afterwards", () => {
    const c = clock();
    const e = new DemoEngine(c.now);
    e.start("voltage-sag", "school-a1"); // sag at minute 5 for 2 minutes
    e.resume();
    c.advance(6000);
    const v = () => e.getObject("school-a1").timeseries.find((ch) => ch.quantity === "voltage_v")!.data.at(-1)!.value;
    expect(v()).toBe(198);
    c.advance(5000);
    expect(v()).toBeGreaterThan(220);
    const sag = e.listEvents().find((ev) => ev.code === "grid.voltage_sag" && ev.object_id === "school-a1");
    expect(sag?.resolved_at).not.toBeNull();
  });

  it("demo controls inject incidents, change levels and add notices", () => {
    const e = new DemoEngine(clock().now);
    e.setIncident("water-station-d4", "connectivity_loss", true);
    expect(e.incidents("water-station-d4").connectivity_loss).toBe(true);
    const st = e.getObject("water-station-d4");
    expect(st.resources.find((r) => r.kind === "connectivity")!.status).toBe("offline");
    expect(st.alerts.map((a) => a.reason_code)).toContain("connectivity.loss");

    e.setResourceLevel("school-a1", "battery-dc", 10);
    const school = e.getObject("school-a1");
    expect(school.resources.find((r) => r.resource_id === "battery-dc")).toMatchObject({ level: 10, status: "critical" });
    expect(school.alerts.map((a) => a.reason_code)).toContain("resource.below_reserve");

    e.injectNotice(null);
    expect(e.listEvents()[0].code).toBe("demo.notice");
    expect(() => e.setResourceLevel("school-a1", "nope", 1)).toThrow(UnknownEntityError);
  });

  it("journals one entry per occurrence: active → acknowledged → resolved, tagged with the run id", () => {
    const c = clock();
    const e = new DemoEngine(c.now);
    e.start("voltage-sag", "school-a1"); // sag at minute 5 for 2 minutes
    const runId = e.status().simulation_run_id;
    expect(runId).toMatch(/^mock-run-/);
    e.resume();
    c.advance(6000);
    const sag = e.listEvents().find((ev) => ev.code === "grid.voltage_sag")!;
    expect(sag).toMatchObject({ status: "active", simulation_run_id: runId });
    expect(e.getObject("school-a1").alerts[0]).toMatchObject({ type: "grid", reason_code: "grid.voltage_sag", status: "active" });
    expect(e.acknowledge(sag.id)).toMatchObject({ status: "acknowledged" });
    expect(e.getObject("school-a1").alerts[0].status).toBe("acknowledged");
    c.advance(5000);
    const after = e.listEvents().filter((ev) => ev.code === "grid.voltage_sag" && ev.simulation_run_id === runId);
    expect(after).toHaveLength(1);
    expect(after[0].status).toBe("resolved");
    expect(after[0].resolved_at).toBeTruthy();
    expect(() => e.acknowledge(sag.id)).toThrow(UnknownEntityError);
    // Telemetry keeps real (ts) and virtual (simulation_minute) time apart.
    const p = e.getObject("school-a1").timeseries[0].data.at(-1)!;
    expect(p.ts - p.simulation_minute * 60).toBe(e.getObject("school-a1").timeseries[0].data[0].ts - e.getObject("school-a1").timeseries[0].data[0].simulation_minute * 60);
    e.reset();
    expect(e.status().simulation_run_id).toBeNull();
    expect(e.listEvents().some((ev) => ev.simulation_run_id === runId)).toBe(true); // history kept
  });

  it("savePlan only journals (safety rule 4)", () => {
    const c = clock();
    const e = new DemoEngine(c.now);
    e.start("normal-day", "school-a1");
    c.advance(3000);
    const before = { status: e.status(), obj: e.getObject("school-a1") };
    const plan = e.savePlan([action("cafeteria")]);
    expect(e.status()).toEqual(before.status);
    expect(e.getObject("school-a1").resources).toEqual(before.obj.resources);
    expect(e.listEvents()[0]).toMatchObject({ code: "plan.saved", decision: plan.plan_id });
  });

  it("reset restores fixtures and resolves open events", () => {
    const c = clock();
    const e = new DemoEngine(c.now);
    e.start("extended-outage", "school-a1");
    e.resume();
    c.advance(30_000);
    e.reset();
    expect(e.status()).toMatchObject({ running: false, sim_time: 0, scenario_id: null });
    expect(e.getObject("school-a1").alerts).toEqual([]);
    expect(e.listEvents().filter((ev) => ev.severity !== "info" && ev.resolved_at === null)).toEqual([]);
  });

  it("rejects unknown scenarios and objects", () => {
    const e = new DemoEngine(clock().now);
    expect(() => e.start("bogus", "school-a1")).toThrow(UnknownEntityError);
    expect(() => e.start("normal-day", "nope")).toThrow(UnknownEntityError);
    expect(() => e.getObject("nope")).toThrow(UnknownEntityError);
  });
});
