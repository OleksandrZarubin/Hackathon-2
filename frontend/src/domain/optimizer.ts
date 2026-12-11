/**
 * View models for the Autonomy Forecast (backend B3) and Resource
 * Optimization (backend B4) panels.
 *
 * These are UI-side shapes, NOT API types: there is no contract for B3/B4
 * yet, so nothing here is requested from the backend. When
 * FRONTEND_API_HANDOFF.md arrives, the real response is mapped INTO these
 * shapes in one adapter function, and the panels stay unchanged.
 * Until then the panels receive `undefined` and say the feature is pending.
 */
import type { ConsumerState, LocalizedText, Priority } from "../types/api";

export interface ResourceAutonomy {
  resourceId: string;
  name: LocalizedText;
  /** Hours until the resource reaches its reserve level; null = not depleting / unknown. */
  hours: number | null;
}

export interface PlanAction {
  consumerId: string;
  consumerName: LocalizedText;
  action: "shed" | "restore";
  /** 1 = first to act on. */
  priorityRank: number;
  priority?: Priority;
  reason?: LocalizedText;
}

export interface Strategy {
  id: string;
  name: LocalizedText;
  /** Projected autonomy under this strategy. */
  autonomyHours: number | null;
  /** Share of critical demand served, 0..1. */
  criticalServed: number | null;
  /** The "do nothing" reference run. */
  baseline?: boolean;
}

export interface OptimizerView {
  autonomy?: ResourceAutonomy[];
  plan?: PlanAction[];
  recommendations?: LocalizedText[];
  strategies?: Strategy[];
}

/** The resource that runs out first (smallest finite autonomy), or null. */
export function limitingResource(items: readonly ResourceAutonomy[]): ResourceAutonomy | null {
  return items.reduce<ResourceAutonomy | null>((min, r) => (r.hours !== null && (min === null || r.hours < (min.hours ?? Infinity)) ? r : min), null);
}

/**
 * Safety S-2, defence in depth: never present shedding a critical or
 * non-sheddable consumer, even if a plan contained it. Returns the plan
 * sorted by rank plus the ids that were blocked.
 */
export function safePlan(plan: readonly PlanAction[], consumers: readonly ConsumerState[] | undefined): { actions: PlanAction[]; blocked: string[] } {
  const protectedIds = new Set((consumers ?? []).filter((c) => c.priority === "critical" || !c.sheddable).map((c) => c.id));
  const blocked: string[] = [];
  const actions = plan.filter((a) => {
    const unsafe = a.action === "shed" && (a.priority === "critical" || protectedIds.has(a.consumerId));
    if (unsafe) blocked.push(a.consumerId);
    return !unsafe;
  });
  return { actions: actions.sort((a, b) => a.priorityRank - b.priorityRank), blocked };
}

/** Baseline vs SEAC: the baseline strategy and the best non-baseline one by autonomy. */
export function baselineVsSeac(strategies: readonly Strategy[]): { baseline: Strategy; seac: Strategy } | null {
  const baseline = strategies.find((s) => s.baseline);
  const others = strategies.filter((s) => !s.baseline);
  if (!baseline || others.length === 0) return null;
  const seac = others.reduce((best, s) => ((s.autonomyHours ?? -1) > (best.autonomyHours ?? -1) ? s : best));
  return { baseline, seac };
}
