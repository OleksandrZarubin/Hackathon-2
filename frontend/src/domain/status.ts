/** Ordering and aggregation helpers for contract status enums. */
import type { HealthStatus, Priority, Severity } from "../types/api";

export const HEALTH_STATUSES: readonly HealthStatus[] = ["ok", "degraded", "critical", "offline"];
export const SEVERITIES: readonly Severity[] = ["info", "warning", "critical"];
export const PRIORITIES: readonly Priority[] = ["critical", "important", "normal", "deferrable"];

/** Higher = needs attention sooner. `offline` ranks between degraded and critical. */
const HEALTH_RANK: Record<HealthStatus, number> = { ok: 0, degraded: 1, offline: 2, critical: 3 };
const SEVERITY_RANK: Record<Severity, number> = { info: 0, warning: 1, critical: 2 };
const PRIORITY_RANK: Record<Priority, number> = { critical: 0, important: 1, normal: 2, deferrable: 3 };

export const healthRank = (s: HealthStatus) => HEALTH_RANK[s];
export const severityRank = (s: Severity) => SEVERITY_RANK[s];
export const priorityRank = (p: Priority) => PRIORITY_RANK[p];

/** Worst status of a list; null for an empty list (nothing to judge). */
export function worstStatus(statuses: readonly HealthStatus[]): HealthStatus | null {
  return statuses.reduce<HealthStatus | null>((w, s) => (w === null || HEALTH_RANK[s] > HEALTH_RANK[w] ? s : w), null);
}
