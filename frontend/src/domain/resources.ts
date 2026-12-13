/**
 * Resource → service view model.
 *
 * Works with the current contract (no `kind` on ResourceState) and with the
 * proposed `kind` field. Resolution order for a resource's kind:
 *   1. `resource.kind` (proposed field, authoritative)
 *   2. resource id / unit heuristic (marked `inferred`)
 * Anything else is "generic". Absence of a resource kind means the service
 * is NOT APPLICABLE to the object — it is never shown as healthy.
 */
import type { EquipmentState, HealthStatus, ObjectDetail, ResourceKind, ResourceState, TimeSeriesChannel } from "../types/api";
import { latestValue } from "./quantities";
import { worstStatus } from "./status";

export interface ResolvedKind {
  kind: ResourceKind;
  inferred: boolean;
}

const ELECTRIC_UNITS = new Set(["kw", "kwh", "w", "wh", "v", "a", "mw", "mwh"]);
const TEMP_UNITS = new Set(["°c", "degc", "c"]);
const VOLUME_UNITS = new Set(["l", "m³", "m3"]);
const NET_UNITS = new Set(["mbps", "kbps", "gbps"]);

export function resolveResourceKind(r: ResourceState): ResolvedKind {
  if (r.kind) return { kind: r.kind, inferred: false };
  const unit = r.unit.trim().toLowerCase();
  const id = r.resource_id.toLowerCase();
  // Heating is measured in kW like electricity; the id is the only hint without `kind`.
  if (/heat|thermal|boiler/.test(id)) return { kind: "heat", inferred: true };
  if (ELECTRIC_UNITS.has(unit)) return { kind: "electricity", inferred: true };
  if (TEMP_UNITS.has(unit)) return { kind: "heat", inferred: true };
  if (NET_UNITS.has(unit)) return { kind: "connectivity", inferred: true };
  if (VOLUME_UNITS.has(unit)) return { kind: /fuel|diesel|petrol|gas/.test(id) ? "fuel" : "water", inferred: true };
  return { kind: "generic", inferred: true };
}

/** Battery-like storage: an electricity resource with a capacity measured in energy units. */
export function isEnergyStorage(r: ResourceState, kind: ResourceKind): boolean {
  return kind === "electricity" && r.capacity !== null && r.capacity > 0 && /wh$/i.test(r.unit.trim());
}

/** Fill ratio 0..1, or null when the resource has no capacity. */
export function fillRatio(r: Pick<ResourceState, "level" | "capacity">): number | null {
  if (r.capacity === null || r.capacity <= 0) return null;
  return Math.min(Math.max(r.level / r.capacity, 0), 1);
}

export type ServiceId = "electricity" | "water" | "heat" | "connectivity" | "elevator";
export const RESIDENT_SERVICES: readonly ServiceId[] = ["electricity", "water", "heat", "connectivity", "elevator"];

/** "not_applicable": object has no such subsystem. "unknown": API does not provide the data. */
export type ServiceStatus = HealthStatus | "not_applicable" | "unknown";

export interface ServiceView {
  id: ServiceId;
  status: ServiceStatus;
  resources: ResourceState[];
  equipment: EquipmentState[];
}

export function resourcesByKind(detail: ObjectDetail): Map<ResourceKind, ResourceState[]> {
  const map = new Map<ResourceKind, ResourceState[]>();
  for (const r of detail.resources) {
    const { kind } = resolveResourceKind(r);
    map.set(kind, [...(map.get(kind) ?? []), r]);
  }
  return map;
}

/**
 * `services` = RuntimeStateResponse.services of the active run (equipment id →
 * powered). Used for the elevator when the object detail has no equipment.
 */
export function serviceView(detail: ObjectDetail, id: ServiceId, services?: Record<string, boolean> | null): ServiceView {
  if (id === "elevator") {
    if (!detail.equipment) {
      const lifts = Object.entries(services ?? {}).filter(([k]) => /elevator|lift/i.test(k));
      if (lifts.length) return { id, status: lifts.every(([, on]) => on) ? "ok" : "offline", resources: [], equipment: [] };
      return { id, status: "unknown", resources: [], equipment: [] };
    }
    const lifts = detail.equipment.filter((e) => e.type === "elevator");
    return { id, status: worstStatus(lifts.map((e) => e.status)) ?? "not_applicable", resources: [], equipment: lifts };
  }
  const resources = resourcesByKind(detail).get(id) ?? [];
  return { id, status: worstStatus(resources.map((r) => r.status)) ?? "not_applicable", resources, equipment: [] };
}

export interface EnergyReserve {
  /** Stored energy, summed over storage resources. */
  level: number;
  capacity: number;
  unit: string;
  ratio: number;
  status: HealthStatus;
}

/** Sum of battery-like storage; null when the object has none (not applicable). */
export function energyReserve(detail: ObjectDetail): EnergyReserve | null {
  const stores = detail.resources.filter((r) => isEnergyStorage(r, resolveResourceKind(r).kind));
  if (stores.length === 0) return null;
  const unit = stores[0].unit;
  const same = stores.filter((r) => r.unit === unit);
  const level = same.reduce((s, r) => s + r.level, 0);
  const capacity = same.reduce((s, r) => s + (r.capacity ?? 0), 0);
  return { level, capacity, unit, ratio: capacity > 0 ? level / capacity : 0, status: worstStatus(same.map((r) => r.status)) ?? "ok" };
}

/**
 * Indoor temperature: latest "indoor_temperature_c" telemetry (pass the
 * timeseries endpoint's channels — B2 live detail has none), else a
 * resource measured in °C. Null = not available.
 */
export function indoorTemperature(detail: ObjectDetail, channels: readonly TimeSeriesChannel[] = detail.timeseries): { value: number; unit: string; status: HealthStatus | null } | null {
  const fromTelemetry = latestValue(channels, "indoor_temperature_c");
  if (fromTelemetry) return { value: fromTelemetry.value, unit: fromTelemetry.unit, status: null };
  const r = detail.resources.find((x) => TEMP_UNITS.has(x.unit.trim().toLowerCase()));
  return r ? { value: r.level, unit: r.unit, status: r.status } : null;
}
