/**
 * Telemetry quantity catalogue.
 *
 * `TimeSeriesChannel.quantity` carries the sensor quantity codes used in
 * object configs (`<kind>.<measure>`, e.g. "electricity.voltage"). The UI
 * groups channels into charts by quantity — one chart per quantity+unit,
 * never two y-scales. Unknown codes still render, labelled by their code.
 */
import type { ResourceKind, TimeSeriesChannel } from "../types/api";

/** Chart sections on the analytics page, in display order. */
export const CHART_GROUPS = ["power", "battery", "water", "temperature", "fuel", "voltage", "current", "heat", "connectivity"] as const;
export type ChartGroup = (typeof CHART_GROUPS)[number] | "other";

/** Known quantity codes → chart section. */
const QUANTITY_GROUP: Record<string, ChartGroup> = {
  "electricity.power": "power",
  "electricity.load": "power",
  "electricity.generation": "power",
  "electricity.soc": "battery",
  "electricity.voltage": "voltage",
  "electricity.current": "current",
  "water.tank_level": "water",
  "water.flow": "water",
  "water.consumption": "water",
  "heat.indoor_temperature": "temperature",
  "heat.power": "heat",
  "fuel.tank_level": "fuel",
  "connectivity.throughput": "connectivity",
  "connectivity.availability": "connectivity",
};

export function chartGroupOf(quantity: string): ChartGroup {
  return QUANTITY_GROUP[quantity] ?? "other";
}

/** i18n key suffix under `quantity.*` for known codes ("electricity.soc" → "electricity_soc"). */
export function quantityKey(quantity: string): string | null {
  return quantity in QUANTITY_GROUP ? quantity.replace(".", "_") : null;
}

/** Resource kind implied by a quantity code prefix, if it is a known kind. */
export function kindOfQuantity(quantity: string): ResourceKind | null {
  const prefix = quantity.split(".")[0];
  return (["electricity", "water", "heat", "fuel", "connectivity"] as const).find((k) => k === prefix) ?? null;
}

/** Identity of a telemetry series (one line in a chart). */
export const channelKey = (c: { resource_id: string; quantity: string }) => `${c.resource_id}|${c.quantity}`;

/** Latest point of the first channel with this quantity (optionally for one resource). */
export function latestValue(channels: readonly TimeSeriesChannel[], quantity: string, resourceId?: string): { value: number; ts: number; unit: string } | null {
  const ch = channels.find((c) => c.quantity === quantity && (!resourceId || c.resource_id === resourceId) && c.data.length > 0);
  const last = ch?.data[ch.data.length - 1];
  return ch && last ? { value: last.value, ts: last.ts, unit: ch.unit } : null;
}

export interface ChartSection {
  group: ChartGroup;
  /** All channels in one section share a unit (split otherwise). */
  unit: string;
  channels: TimeSeriesChannel[];
}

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
  const order = (g: ChartGroup) => (g === "other" ? CHART_GROUPS.length : CHART_GROUPS.indexOf(g));
  return [...map.values()].sort((a, b) => order(a.group) - order(b.group));
}
