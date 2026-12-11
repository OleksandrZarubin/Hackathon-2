import { describe, expect, it } from "vitest";
import i18n from "../i18n";
import type { ObjectDetail, ResourceState, TimeSeriesChannel } from "../types/api";
import { formatHours, formatQuantity, formatSimTime, unitLabel } from "./format";
import { baselineVsSeac, limitingResource, safePlan, type PlanAction } from "./optimizer";
import { buildChartSections, chartGroupOf, latestValue, timeBaseOf, withRequiredSections } from "./quantities";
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
  autonomy_hours: null, resources, timeseries: [], alerts: [], ...extra,
});

describe("resource kind resolution (works without the proposed `kind` field)", () => {
  it("prefers the explicit kind", () => {
    expect(resolveResourceKind(res("a", "L", { kind: "fuel" }))).toEqual({ kind: "fuel", inferred: false });
  });
  it("infers from id and units (B2 sends no kind)", () => {
    expect(resolveResourceKind(res("tank", "L"))).toEqual({ kind: "water", inferred: true });
    expect(resolveResourceKind(res("heat-system", "kW")).kind).toBe("heat");
    expect(resolveResourceKind(res("grid-ac", "kW")).kind).toBe("electricity");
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
    expect(indoorTemperature(detail([]), [ch("indoor_temperature_c", "indoor_temperature_c", "degC", [19, 21])])?.value).toBe(21);
    expect(indoorTemperature(detail([], { timeseries: [ch("indoor_temperature_c", "indoor_temperature_c", "degC", [18])] }))?.value).toBe(18);
    expect(indoorTemperature(detail([res("t", "°C", { level: 17, capacity: null })]))?.value).toBe(17);
    expect(indoorTemperature(detail([]))).toBeNull();
  });
  it("fillRatio is null without capacity and clamped otherwise", () => {
    expect(fillRatio({ level: 5, capacity: null })).toBeNull();
    expect(fillRatio({ level: 150, capacity: 100 })).toBe(1);
  });
});

describe("quantities", () => {
  const k = (key: string, unit: string, values?: number[]) => ch(key, key, unit, values);
  it("groups B2 telemetry keys into sections and never mixes units in one chart", () => {
    const sections = buildChartSections([
      k("grid_power_kw", "kW"),
      k("solar_power_kw", "kW"),
      k("load_power_kw", "kW"),
      k("served_power_kw", "kW"),
      k("voltage_v", "V"),
      k("mystery_x", "u"),
      k("water_remaining_l", "L"),
      k("water_remaining_l", "m³"),
      k("indoor_temperature_c", "degC"),
      k("outdoor_temperature_c", "degC"),
    ]);
    expect(sections.map((s) => `${s.group}:${s.unit}:${s.channels.length}`)).toEqual([
      "consumption:kW:2", "supply:kW:2", "water:L:1", "water:m³:1", "temperature:degC:2", "voltage:V:1", "other:u:1",
    ]);
    expect(chartGroupOf("battery_soc_percent")).toBe("battery");
    expect(chartGroupOf("battery_temperature_c")).toBe("batteryTemp");
  });
  it("adds empty required sections in display order", () => {
    const s = withRequiredSections(buildChartSections([k("voltage_v", "V")]), ["consumption", "voltage", "fuel"]);
    expect(s.map((x) => `${x.group}:${x.channels.length}`)).toEqual(["consumption:0", "fuel:0", "voltage:1"]);
  });
  it("detects simulated-minute timestamps (B2) vs epoch seconds (contract)", () => {
    expect(timeBaseOf([{ resource_id: "v", quantity: "v", unit: "V", data: [{ ts: 1, value: 1 }] }])).toBe("simMinutes");
    expect(timeBaseOf([{ resource_id: "v", quantity: "v", unit: "V", data: [{ ts: 1_765_000_000, value: 1 }] }])).toBe("epoch");
    expect(timeBaseOf([])).toBe("epoch");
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

describe("optimizer view models (UI side; no B3/B4 contract yet)", () => {
  const action = (consumerId: string, extra: Partial<PlanAction> = {}): PlanAction => ({ consumerId, consumerName: L(consumerId), action: "shed", priorityRank: 1, ...extra });
  const consumer = (id: string, priority: "critical" | "normal", sheddable: boolean) => ({ id, name: L(id), priority, sheddable, demands: [] });

  it("limitingResource picks the smallest finite autonomy", () => {
    expect(limitingResource([{ resourceId: "a", name: L("a"), hours: 5 }, { resourceId: "b", name: L("b"), hours: 2 }, { resourceId: "c", name: L("c"), hours: null }])?.resourceId).toBe("b");
    expect(limitingResource([{ resourceId: "c", name: L("c"), hours: null }])).toBeNull();
  });
  it("safePlan never presents shedding a critical or non-sheddable consumer (S-2)", () => {
    const plan = [action("fridge", { priorityRank: 2 }), action("lights", { priorityRank: 1 }), action("icu", { priority: "critical" }), action("pump"), action("pump", { action: "restore" })];
    const { actions, blocked } = safePlan(plan, [consumer("icu", "critical", false), consumer("pump", "normal", false)]);
    expect(actions.map((a) => `${a.action}:${a.consumerId}`)).toEqual(["shed:lights", "restore:pump", "shed:fridge"]);
    expect(blocked).toEqual(["icu", "pump"]);
  });
  it("baselineVsSeac pairs the baseline with the best other strategy", () => {
    const s = (id: string, h: number | null, baseline = false) => ({ id, name: L(id), autonomyHours: h, criticalServed: null, baseline });
    expect(baselineVsSeac([s("base", 4, true), s("a", 6), s("b", 9)])).toMatchObject({ baseline: { id: "base" }, seac: { id: "b" } });
    expect(baselineVsSeac([s("a", 6)])).toBeNull();
  });
});
