/**
 * Event / alert helpers for the contract 0.3.1 lifecycle
 * (active → acknowledged → resolved) and reason-code categories.
 */
import type { EventStatus } from "../types/api";

export const EVENT_STATUSES: readonly EventStatus[] = ["active", "acknowledged", "resolved"];

/** Categories with a dedicated icon; anything else falls back to "other". */
export const EVENT_TYPES = ["grid", "battery", "water", "fuel", "generator", "power", "infrastructure", "connectivity", "plan", "simulation", "fault", "dep", "anomaly", "other"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** Coarse category = first segment of the code (as AlertItem.type does server-side). */
export function eventTypeOf(codeOrType: string): EventType {
  const head = codeOrType.split(/[.:]/)[0];
  return (EVENT_TYPES as readonly string[]).includes(head) ? (head as EventType) : "other";
}

/** Decorative glyph per category; always paired with a text label. */
export const EVENT_ICON: Record<EventType, string> = {
  grid: "⚡",
  battery: "🔋",
  water: "💧",
  fuel: "⛽",
  generator: "⚙️",
  power: "🔌",
  infrastructure: "🛗",
  connectivity: "📶",
  plan: "📝",
  simulation: "▶️",
  fault: "⚠️",
  dep: "🔗",
  anomaly: "📈",
  other: "•",
};

/** The only event raised by the ML detector; every other anomaly.* comes from deterministic rules. */
export const ML_EVENT_CODE = "anomaly.ml_detected";

/** Only active entries can be acknowledged (resolved is terminal; acknowledged is idempotent). */
export const canAcknowledge = (status: EventStatus) => status === "active";
