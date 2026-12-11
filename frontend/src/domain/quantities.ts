/**
 * Telemetry catalogue.
 *
 * Backend B2 (`GET /objects/{id}/timeseries`) sends one channel per
 * telemetry key — `resource_id` and `quantity` both equal the key, e.g.
 * "voltage_v", "battery_soc_percent" (backend/app/modules/view.py). The UI
 * groups channels into charts by physical meaning; a chart only ever has one
 * unit (a group with mixed units is split), never two y-scales. Unknown keys
 * still render, in an "other" chart per unit, labelled by their key.
 */
import type { TimeSeriesChannel } from "../types/api";

/** Chart sections on the analytics page, in display order. */
export const CHART_GROUPS = ["consumption", "supply", "battery", "batteryTemp", "water", "fuel", "temperature", "voltage", "current", "connectivity"] as const;
export type ChartGroup = (typeof CHART_GROUPS)[number] | "other";

/** Known telemetry keys → chart section. Labels live under `telemetry.<key>` in i18n. */
export const TELEMETRY_KEYS = {
  load_power_kw: "consumption",
  served_power_kw: "consumption",
  grid_power_kw: "supply",
  solar_power_kw: "supply",
  battery_power_kw: "supply",
  battery_soc_percent: "battery",
  battery_temperature_c: "batteryTemp",
  water_remaining_l: "water",
  fuel_remaining_l: "fuel",
  indoor_temperature_c: "temperature",
  outdoor_temperature_c: "temperature",
  voltage_v: "voltage",
  current_a: "current",
  // Mock-only extras (objects without a backend equivalent yet).
  connectivity_throughput_mbps: "connectivity",
  connectivity_availability_percent: "connectivity",
} as const satisfies Record<string, ChartGroup>;
export type TelemetryKey = keyof typeof TELEMETRY_KEYS;

export const isTelemetryKey = (q: string): q is TelemetryKey => Object.hasOwn(TELEMETRY_KEYS, q);

export function chartGroupOf(quantity: string): ChartGroup {
  return isTelemetryKey(quantity) ? TELEMETRY_KEYS[quantity] : "other";
}

/** Identity of a telemetry series (one line in a chart). */
export const channelKey = (c: { resource_id: string; quantity: string }) => `${c.resource_id}|${c.quantity}`;

/** Latest point of the first non-empty channel with this telemetry key. */
export function latestValue(channels: readonly TimeSeriesChannel[], quantity: string): { value: number; ts: number; unit: string } | null {
  const ch = channels.find((c) => c.quantity === quantity && c.data.length > 0);
  const last = ch?.data[ch.data.length - 1];
  return ch && last ? { value: last.value, ts: last.ts, unit: ch.unit } : null;
}

/**
 * What `TimeSeriesPoint.ts` means. The contract says Unix epoch seconds; B2
 * live telemetry sends simulated minutes since scenario start. Any epoch
 * timestamp is > 1e9, any plausible simulated minute count is far below 1e8.
 */
export type TimeBase = "epoch" | "simMinutes";
export function timeBaseOf(channels: readonly TimeSeriesChannel[]): TimeBase {
  const first = channels.find((c) => c.data.length > 0)?.data[0];
  return first && first.ts < 1e8 ? "simMinutes" : "epoch";
}

export interface ChartSection {
  group: ChartGroup;
  /** All channels in one section share a unit (split otherwise). */
  unit: string;
  channels: TimeSeriesChannel[];
}

const groupOrder = (g: ChartGroup) => (g === "other" ? CHART_GROUPS.length : CHART_GROUPS.indexOf(g));

/** Groups channels into chart sections; a group with mixed units is split per unit. */
export function buildChartSections(channels: readonly TimeSeriesChannel[]): ChartSection[] {
  const map = new Map<string, ChartSection>();
  for (const c of channels) {
    const group = chartGroupOf(c.quantity);
    const key = `${group}|${c.unit}`;
    const section = map.get(key) ?? { group, unit: c.unit, channels: [] };
    section.channels.push(c);
    map.set(key, section);
  }
  return [...map.values()].sort((a, b) => groupOrder(a.group) - groupOrder(b.group));
}

/** Adds an empty section for each `required` group without data, so the page can say "unavailable". */
export function withRequiredSections(sections: readonly ChartSection[], required: readonly ChartGroup[]): ChartSection[] {
  const present = new Set(sections.map((s) => s.group));
  const missing = required.filter((g) => !present.has(g)).map((g): ChartSection => ({ group: g, unit: "", channels: [] }));
  return [...sections, ...missing].sort((a, b) => groupOrder(a.group) - groupOrder(b.group));
}
