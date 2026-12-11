import { describe, expect, it } from "vitest";
import i18n from "../i18n";
import type { ObjectDetail, ResourceState, TimeSeriesChannel } from "../types/api";
import { formatHours, formatQuantity, formatSimTime, unitLabel } from "./format";
import { buildChartSections, chartGroupOf, latestValue } from "./quantities";
import { energyReserve, fillRatio, indoorTemperature, resolveResourceKind, serviceView } from "./resources";
import { worstStatus } from "./status";

const L = (s: string) => ({ en: s, uk: s });
const res = (id: string, unit: string, extra: Partial<ResourceState> = {}): ResourceState => ({
  resource_id: id, name: L(id), unit, level: 50, capacity: 100, status: "ok", trend: "stable", ...extra,
});
const ch = (rid: string, quantity: string, unit: string, values: number[] = [1]): TimeSeriesChannel => ({
  resource_id: rid, quantity, unit, data: values.map((value, i) => ({ ts: 1000 + i * 60, value })),
});
const detail = (resources: ResourceState[], extra: Partial<ObjectDetail> = {}): ObjectDetail => ({
  id: "x", name: L("x"), description: L("x"), category: "school", status: "ok",
  autonomy_hours: { value: 10, unit: "h" }, resources, timeseries: [], alerts: [], ...extra,
});

describe("resource kind resolution (works without the proposed `kind` field)", () => {
  it("prefers the explicit kind", () => {
    expect(resolveResourceKind(res("a", "L", { kind: "fuel" }))).toEqual({ kind: "fuel", inferred: false });
  });
  it("infers from telemetry quantity prefix, then from units", () => {
    expect(resolveResourceKind(res("tank", "L"), [ch("tank", "water.tank_level", "L")])).toEqual({ kind: "water", inferred: true });
    expect(resolveResourceKind(res("diesel-tank", "L")).kind).toBe("fuel");
    expect(resolveResourceKind(res("battery", "kWh")).kind).toBe("electricity");
    expect(resolveResourceKind(res("t", "degC")).kind).toBe("heat");
    expect(resolveResourceKind(res("link", "Mbps")).kind).toBe("connectivity");
    expect(resolveResourceKind(res("x", "bananas")).kind).toBe("generic");
  });
});

describe("service views never show missing systems as healthy", () => {
  it("returns not_applicable when the object has no resource of that kind", () => {
    const d = detail([res("battery", "kWh", { kind: "electricity" })]);
    expect(serviceView(d, "water").status).toBe("not_applicable");
    expect(serviceView(d, "electricity").status).toBe("ok");
  });
  it("aggregates the worst status of matching resources", () => {
    const d = detail([res("a", "L", { kind: "water" }), res("b", "L", { kind: "water", status: "critical" })]);
    expect(serviceView(d, "water").status).toBe("critical");
  });
  it("elevator: unknown without equipment data, not_applicable without an elevator", () => {
    expect(serviceView(detail([]), "elevator").status).toBe("unknown");
    expect(serviceView(detail([], { equipment: [] }), "elevator").status).toBe("not_applicable");
    expect(serviceView(detail([], { equipment: [{ id: "e", type: "elevator", name: L("e"), status: "offline" }] }), "elevator").status).toBe("offline");
  });
});

describe("energy reserve and temperature", () => {
  it("sums battery-like storage; null without storage", () => {
    const d = detail([res("b1", "kWh", { level: 30, capacity: 100 }), res("b2", "kWh", { level: 50, capacity: 100 }), res("grid", "kW", { capacity: null })]);
    expect(energyReserve(d)).toMatchObject({ level: 80, capacity: 200, ratio: 0.4 });
    expect(energyReserve(detail([res("grid", "kW", { capacity: null })]))).toBeNull();
  });
  it("prefers indoor temperature telemetry, falls back to a °C resource, else null", () => {
    expect(indoorTemperature(detail([], { timeseries: [ch("h", "heat.indoor_temperature", "°C", [19, 21])] }))?.value).toBe(21);
    expect(indoorTemperature(detail([res("t", "°C", { level: 17, capacity: null })]))?.value).toBe(17);
    expect(indoorTemperature(detail([]))).toBeNull();
  });
  it("fillRatio is null without capacity and clamped otherwise", () => {
    expect(fillRatio({ level: 5, capacity: null })).toBeNull();
    expect(fillRatio({ level: 150, capacity: 100 })).toBe(1);
  });
});

describe("quantities", () => {
  it("groups channels into sections and never mixes units in one chart", () => {
    const sections = buildChartSections([
      ch("grid", "electricity.power", "kW"),
      ch("solar", "electricity.power", "kW"),
      ch("grid", "electricity.voltage", "V"),
      ch("x", "custom.thing", "u"),
      ch("tank", "water.tank_level", "L"),
      ch("res", "water.tank_level", "m³"),
    ]);
    expect(sections.map((s) => `${s.group}:${s.unit}:${s.channels.length}`)).toEqual(["power:kW:2", "water:L:1", "water:m³:1", "voltage:V:1", "other:u:1"]);
    expect(chartGroupOf("electricity.soc")).toBe("battery");
  });
  it("latestValue returns the newest point", () => {
    expect(latestValue([ch("a", "q", "u", [1, 2, 3])], "q")).toMatchObject({ value: 3 });
    expect(latestValue([], "q")).toBeNull();
  });
  it("worstStatus ranks critical > offline > degraded > ok", () => {
    expect(worstStatus(["ok", "degraded", "offline"])).toBe("offline");
    expect(worstStatus(["offline", "critical"])).toBe("critical");
    expect(worstStatus([])).toBeNull();
  });
});

describe("formatting", () => {
  it("localizes units and numbers", async () => {
    await i18n.changeLanguage("uk");
    expect(unitLabel("kWh", i18n.t)).toBe("кВт·год");
    expect(unitLabel("weird", i18n.t)).toBe("weird");
    expect(formatQuantity(28.5, "h", "uk", i18n.t)).toBe("28,5 год");
    expect(formatQuantity(85, "%", "uk", i18n.t)).toBe("85%");
    await i18n.changeLanguage("en");
    expect(formatQuantity(1234.5, "L", "en", i18n.t)).toBe("1,234.5 L");
    expect(formatHours(72, "en", i18n.t)).toBe("72 h (3 d)");
    expect(formatSimTime(1505, i18n.t)).toBe("1 d 01:05");
    expect(formatSimTime(65, i18n.t)).toBe("01:05");
  });
});
