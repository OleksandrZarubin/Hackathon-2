/**
 * Infrastructure scheme view model: what each component of the object is
 * doing right now, derived only from backend data (telemetry, resources,
 * runtime services, alerts). Without an active run there are no flows.
 *
 * Sign convention (backend electricity.py): battery_power_kw > 0 = discharge.
 */
import type { AlertItem, HealthStatus, ObjectDetail, RuntimeStateResponse, TimeSeriesChannel } from "../types/api";
import type { ChartGroup } from "./quantities";
import { latestValue } from "./quantities";
import { fillRatio, isEnergyStorage, resolveResourceKind } from "./resources";

export type InfraId = "grid" | "solar" | "battery" | "generator" | "water" | "heat";
/** idle = present but not delivering; unknown = no live data. */
export type InfraState = "normal" | "warning" | "critical" | "offline" | "idle" | "unknown";

export interface InfraNode {
  id: InfraId;
  state: InfraState;
  /** Main reading; null when the backend gives none. */
  value: { value: number; unit: string } | null;
  /** 0..1 for storages. */
  fill: number | null;
  /** 0 = no flow; 1..3 = relative intensity. */
  flow: 0 | 1 | 2 | 3;
  /** in = towards the building, out = away from it (battery charging). */
  direction: "in" | "out";
  /** Telemetry tab with this component's history. */
  chart: ChartGroup;
}

/** Below this, a power reading counts as "no transfer". */
const MIN_FLOW_KW = 0.05;
const intensity = (kw: number): InfraNode["flow"] => (kw < MIN_FLOW_KW ? 0 : kw < 8 ? 1 : kw < 25 ? 2 : 3);
const fromHealth = (s: HealthStatus): InfraState => (s === "ok" ? "normal" : s === "degraded" ? "warning" : s);

const hasAlert = (alerts: readonly AlertItem[], test: (a: AlertItem) => boolean) => alerts.some((a) => a.status !== "resolved" && test(a));
export const gridIsDown = (alerts: readonly AlertItem[]) => hasAlert(alerts, (a) => a.reason_code === "grid.outage");

/** Backend equipment ids carry the type ("borehole-pump"); there is no type field in runtime state. */
function service(runtime: RuntimeStateResponse | null, pattern: RegExp): boolean | null {
  const hits = Object.entries(runtime?.services ?? {}).filter(([id]) => pattern.test(id));
  return hits.length ? hits.every(([, on]) => on) : null;
}

export function infrastructureNodes(detail: ObjectDetail, channels: readonly TimeSeriesChannel[], runtime: RuntimeStateResponse | null, live: boolean): InfraNode[] {
  const reading = (key: string) => (live ? latestValue(channels, key) : null);
  const byKind = (kind: string, match?: RegExp) => detail.resources.find((r) => resolveResourceKind(r).kind === kind && (!match || match.test(r.resource_id)));
  const alerts = detail.alerts;
  const nodes: InfraNode[] = [];

  if (byKind("electricity", /grid/i) || reading("grid_power_kw")) {
    const kw = reading("grid_power_kw");
    const down = live && gridIsDown(alerts);
    const sag = hasAlert(alerts, (a) => a.reason_code === "grid.voltage_sag" || a.reason_code === "anomaly.voltage_sag");
    nodes.push({
      id: "grid",
      state: down ? "offline" : !kw ? "unknown" : sag ? "warning" : kw.value >= MIN_FLOW_KW ? "normal" : "idle",
      value: kw,
      fill: null,
      flow: down || !kw ? 0 : intensity(kw.value),
      direction: "in",
      chart: sag ? "voltage" : "supply",
    });
  }

  const solar = byKind("electricity", /solar|pv/i);
  if (solar) {
    const kw = reading("solar_power_kw");
    nodes.push({ id: "solar", state: !kw ? "unknown" : kw.value >= MIN_FLOW_KW ? "normal" : "idle", value: kw, fill: null, flow: kw ? intensity(kw.value) : 0, direction: "in", chart: "supply" });
  }

  const battery = detail.resources.find((r) => isEnergyStorage(r, resolveResourceKind(r).kind));
  if (battery) {
    const kw = reading("battery_power_kw");
    nodes.push({
      id: "battery",
      state: fromHealth(battery.status),
      value: kw && Math.abs(kw.value) >= MIN_FLOW_KW ? { value: Math.abs(kw.value), unit: kw.unit } : null,
      fill: fillRatio(battery),
      flow: kw ? intensity(Math.abs(kw.value)) : 0,
      direction: kw && kw.value < 0 ? "out" : "in",
      chart: "battery",
    });
  }

  const fuel = byKind("fuel");
  if (fuel) {
    const kw = reading("generator_power_kw");
    const running = live ? service(runtime, /generator|(^|-)dg/i) : null;
    const failed = hasAlert(alerts, (a) => a.type === "generator");
    nodes.push({
      id: "generator",
      state: failed ? "critical" : fuel.status !== "ok" ? fromHealth(fuel.status) : running === null && !kw ? "unknown" : running || (kw && kw.value >= MIN_FLOW_KW) ? "normal" : "idle",
      value: kw,
      fill: fillRatio(fuel),
      flow: kw ? intensity(kw.value) : 0,
      direction: "in",
      chart: "fuel",
    });
  }

  const water = byKind("water");
  if (water) {
    const pump = live ? service(runtime, /pump/i) : null;
    nodes.push({ id: "water", state: pump === false ? "offline" : fromHealth(water.status), value: { value: water.level, unit: water.unit }, fill: fillRatio(water), flow: pump ? 2 : 0, direction: "in", chart: "water" });
  }

  const heat = byKind("heat");
  if (heat) {
    const on = live ? service(runtime, /boiler|heat/i) : null;
    const kw = live ? heat.level : 0;
    nodes.push({ id: "heat", state: on === false ? "offline" : !live ? "unknown" : kw >= MIN_FLOW_KW ? "normal" : "idle", value: live ? { value: heat.level, unit: heat.unit } : null, fill: null, flow: on === false ? 0 : intensity(kw), direction: "in", chart: "temperature" });
  }
  return nodes;
}

/** Share of the requested load that is actually served (0..1); null without live data. */
export function servedShare(channels: readonly TimeSeriesChannel[], live: boolean): number | null {
  if (!live) return null;
  const load = latestValue(channels, "load_power_kw");
  const served = latestValue(channels, "served_power_kw");
  if (!load || !served) return null;
  return load.value <= 0 ? 1 : Math.min(Math.max(served.value / load.value, 0), 1);
}

export type SceneState = "idle" | "normal" | "warning" | "critical" | "blackout";

/** Overall state of the object. Comes from alerts and resource health, never from the chosen scenario. */
export function sceneState(detail: ObjectDetail | null, live: boolean): SceneState {
  if (!detail || !live) return "idle";
  if (gridIsDown(detail.alerts)) return "blackout";
  if (detail.status === "critical" || hasAlert(detail.alerts, (a) => a.severity === "critical")) return "critical";
  if (detail.status !== "ok" || hasAlert(detail.alerts, (a) => a.severity === "warning")) return "warning";
  return "normal";
}

/**
 * Simulation minute of an event. Events carry wall-clock time only, so it is
 * matched to the telemetry sample recorded at (nearly) the same moment.
 */
export function eventMinute(raisedAt: string, channels: readonly TimeSeriesChannel[], toleranceMs = 3000): number | null {
  const at = Date.parse(raisedAt);
  let best: { minute: number; delta: number } | null = null;
  for (const p of channels[0]?.data ?? []) {
    if (!p.created_at) continue;
    const delta = Math.abs(Date.parse(p.created_at) - at);
    if (!best || delta < best.delta) best = { minute: p.simulation_minute, delta };
  }
  return best && best.delta <= toleranceMs ? best.minute : null;
}
