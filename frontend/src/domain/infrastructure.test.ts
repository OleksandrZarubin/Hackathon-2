import { describe, expect, it } from "vitest";
import type { AlertItem, ObjectDetail, RuntimeStateResponse, TimeSeriesChannel } from "../types/api";
import { eventMinute, infrastructureNodes, sceneState } from "./infrastructure";

const L = (s: string) => ({ en: s, uk: s });
const ch = (key: string, value: number, unit = "kW"): TimeSeriesChannel => ({ resource_id: key, quantity: key, unit, data: [{ ts: 0, simulation_minute: 20, value, created_at: "2026-12-12T10:00:00Z" }] });
const res = (resource_id: string, unit: string, level: number, capacity: number | null) => ({ resource_id, name: L(resource_id), unit, level, capacity, status: "ok" as const, trend: "stable" as const });
const alert = (reason_code: string, extra: Partial<AlertItem> = {}) => ({ id: "a", object_id: "o", type: reason_code.split(".")[0], reason_code, severity: "warning", status: "active", timestamp: "", message: L(""), params: {}, ...extra }) as AlertItem;
const detail = (alerts: AlertItem[] = []): ObjectDetail =>
  ({
    id: "o", name: L("o"), description: L(""), category: "school", status: "ok", autonomy_hours: null, timeseries: [], alerts,
    resources: [res("grid-ac", "kW", 0, null), res("battery-dc", "kWh", 60, 100), res("solar-dc", "kW", 0, 20), res("fuel-tank", "L", 400, 500), res("water-tank", "L", 4000, 5000), res("heat-system", "kW", 30, 60)],
  }) as unknown as ObjectDetail;
const runtime = { consumers: [], services: { "borehole-pump": true, "heat-boiler": true, "generator-dg1": true } } as unknown as RuntimeStateResponse;
const node = (id: string, ...args: Parameters<typeof infrastructureNodes>) => infrastructureNodes(...args).find((n) => n.id === id)!;

describe("infrastructureNodes", () => {
  it("no run → no flows and no invented readings", () => {
    const nodes = infrastructureNodes(detail(), [ch("grid_power_kw", 40), ch("battery_power_kw", 5)], runtime, false);
    expect(nodes).toHaveLength(6);
    expect(nodes.every((n) => n.flow === 0)).toBe(true);
    expect(nodes.find((n) => n.id === "grid")).toMatchObject({ state: "unknown", value: null });
  });

  it("battery direction follows the backend sign: positive = discharge", () => {
    expect(node("battery", detail(), [ch("battery_power_kw", 25)], runtime, true)).toMatchObject({ direction: "in", value: { value: 25 } });
    expect(node("battery", detail(), [ch("battery_power_kw", -10)], runtime, true)).toMatchObject({ direction: "out", value: { value: 10 } });
  });

  it("outage: grid offline without flow, generator feeds the building", () => {
    const d = detail([alert("grid.outage")]);
    const series = [ch("grid_power_kw", 0), ch("generator_power_kw", 16.2)];
    expect(node("grid", d, series, runtime, true)).toMatchObject({ state: "offline", flow: 0 });
    expect(node("generator", d, series, runtime, true)).toMatchObject({ state: "normal", flow: 2 });
  });

  it("storages show live telemetry during a run, the configured level otherwise", () => {
    const series = [ch("battery_soc_percent", 42, "%"), ch("water_remaining_l", 3100, "L")];
    expect(node("battery", detail(), series, runtime, true).fill).toBeCloseTo(0.42);
    expect(node("water", detail(), series, runtime, true).value).toEqual({ value: 3100, unit: "L" });
    expect(node("battery", detail(), series, runtime, false).fill).toBeCloseTo(0.6);
    expect(node("water", detail(), series, runtime, false).value).toEqual({ value: 4000, unit: "L" });
  });

  it("stopped pump → water offline without flow", () => {
    const off = { ...runtime, services: { "borehole-pump": false } };
    expect(node("water", detail(), [], off, true)).toMatchObject({ state: "offline", flow: 0 });
  });
});

describe("sceneState", () => {
  it("comes from alerts, not from the scenario; resolved alerts do not count", () => {
    expect(sceneState(detail(), false)).toBe("idle");
    expect(sceneState(detail(), true)).toBe("normal");
    expect(sceneState(detail([alert("grid.outage")]), true)).toBe("blackout");
    expect(sceneState(detail([alert("grid.outage", { status: "resolved" })]), true)).toBe("normal");
    expect(sceneState(detail([alert("battery.depleted", { severity: "critical" })]), true)).toBe("critical");
  });
});

it("eventMinute matches a nearby sample only", () => {
  const s = [ch("load_power_kw", 1)];
  expect(eventMinute("2026-12-12T10:00:01Z", s)).toBe(20);
  expect(eventMinute("2026-12-12T11:00:00Z", s)).toBeNull();
});
