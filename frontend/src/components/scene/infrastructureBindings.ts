/**
 * What the backend says about each model component. Only real telemetry,
 * resource levels and runtime services; parts the contract does not describe
 * (HVAC, communications, medical unit, service core) stay "unavailable".
 * Sign convention: battery_power_kw > 0 = discharge.
 */
import { latestValue } from "../../domain/quantities";
import { fillRatio, isEnergyStorage, resolveResourceKind } from "../../domain/resources";
import type { HealthStatus, ObjectDetail, ResourceState, RuntimeStateResponse, TimeSeriesChannel } from "../../types/api";
import type { ComponentId } from "./modelRegistry";

export type ComponentStatus = "normal" | "warning" | "critical" | "unavailable";
export type RowKey = "power" | "charge" | "temperature" | "water" | "fuel" | "capacity";

export interface ComponentInfo {
  rows: { key: RowKey; value: number; unit: string }[];
  status: ComponentStatus;
  /** Runtime service state; null = the backend does not say. */
  on: boolean | null;
  direction: "charging" | "discharging" | null;
  /** Numbers are the configured state, not live telemetry. */
  configured: boolean;
}

const health = (s: HealthStatus): ComponentStatus => (s === "ok" ? "normal" : s === "degraded" ? "warning" : "critical");

export function componentInfo(id: ComponentId, detail: ObjectDetail | null, channels: readonly TimeSeriesChannel[], runtime: RuntimeStateResponse | null, live: boolean): ComponentInfo {
  const info: ComponentInfo = { rows: [], status: "unavailable", on: null, direction: null, configured: false };
  if (!detail) return info;

  const add = (key: RowKey, value: number, unit: string) => info.rows.push({ key, value, unit });
  const reading = (key: string) => (live ? latestValue(channels, key) : null);
  const addReading = (row: RowKey, channel: string) => {
    const r = reading(channel);
    if (r) add(row, r.value, r.unit);
    return r;
  };
  const service = (pattern: RegExp) => {
    const hits = live ? Object.entries(runtime?.services ?? {}).filter(([name]) => pattern.test(name)) : [];
    return hits.length ? hits.every(([, on]) => on) : null;
  };
  const byKind = (kind: string) => detail.resources.find((r) => resolveResourceKind(r).kind === kind);
  const storage = (r: ResourceState, row: "water" | "fuel", channel: string) => {
    if (!addReading(row, channel)) {
      add(row, r.level, r.unit);
      info.configured = true;
    }
    if (r.capacity !== null) add("capacity", r.capacity, r.unit);
    info.status = health(r.status);
  };

  switch (id) {
    case "solar_panels":
      if (addReading("power", "solar_power_kw")) info.status = "normal";
      break;
    case "generator": {
      addReading("power", "generator_power_kw");
      info.on = service(/generator|(^|-)dg/i);
      const fuel = byKind("fuel");
      if (fuel) storage(fuel, "fuel", "fuel_remaining_l");
      const alerts = detail.alerts.filter((a) => a.status !== "resolved" && a.type === "generator");
      if (alerts.some((a) => a.severity === "critical")) info.status = "critical";
      else if (alerts.some((a) => a.severity === "warning") && info.status !== "critical") info.status = "warning";
      break;
    }
    case "battery_room": {
      const battery = detail.resources.find((r) => isEnergyStorage(r, resolveResourceKind(r).kind));
      if (!battery) break;
      if (!addReading("charge", "battery_soc_percent")) {
        const fill = fillRatio(battery);
        if (fill !== null) add("charge", fill * 100, "%");
        info.configured = true;
      }
      addReading("temperature", "battery_temperature_c");
      const power = reading("battery_power_kw");
      if (power) {
        add("power", Math.abs(power.value), power.unit);
        if (Math.abs(power.value) >= 0.05) info.direction = power.value > 0 ? "discharging" : "charging";
      }
      info.status = health(battery.status);
      break;
    }
    case "water_tank": {
      const water = byKind("water");
      if (water) storage(water, "water", "water_remaining_l");
      break;
    }
    case "pump_unit":
    case "elevator_core":
      info.on = service(id === "pump_unit" ? /pump/i : /elevator/i);
      if (info.on !== null) info.status = info.on ? "normal" : id === "pump_unit" ? "critical" : "warning";
      break;
  }
  return info;
}
