/**
 * Typed mock fixtures (contract-shaped, see contracts/openapi.json).
 *
 * Edit the JSON files to try different states; the mock adapter derives
 * object summaries, alert lists and timeseries from them, so a new object
 * only needs to be added to objects.json.
 */
import type { EventJournalEntry, ObjectDetail, ScenarioInfo, TimeSeriesChannel } from "../types/api";
import eventsJson from "./events.json";
import objectsJson from "./objects.json";
import scenariosJson from "./scenarios.json";

// JSON imports widen literal unions (status, severity…); fixture shape is checked in mocks.test.ts.
export const mockObjects = objectsJson as unknown as ObjectDetail[];
export const mockEvents = eventsJson as unknown as EventJournalEntry[];
export const mockScenarios = scenariosJson as unknown as ScenarioInfo[];

/** Reference time for generated history: fixtures are anchored to this instant. */
export const MOCK_NOW_EPOCH_S = Date.UTC(2026, 11, 11, 20, 0, 0) / 1000;

/**
 * Deterministic synthetic history for each resource: `points` samples at
 * `stepS` spacing ending at MOCK_NOW_EPOCH_S, drifting toward the current
 * level according to the resource trend.
 */
export function generateTimeseries(detail: ObjectDetail, points = 48, stepS = 900): TimeSeriesChannel[] {
  return detail.resources.map((r, ri) => {
    const span = r.capacity ?? Math.max(Math.abs(r.level), 1);
    const slope = r.trend === "rising" ? -0.004 : r.trend === "falling" ? 0.004 : 0;
    const data = Array.from({ length: points }, (_, i) => {
      const stepsBack = points - 1 - i;
      const wave = Math.sin((i + ri * 7) / 4) * span * 0.02;
      const raw = r.level + slope * stepsBack * span + (stepsBack === 0 ? 0 : wave);
      const clamped = r.capacity !== null ? Math.min(Math.max(raw, 0), r.capacity) : raw;
      return { ts: MOCK_NOW_EPOCH_S - stepsBack * stepS, value: Math.round(clamped * 100) / 100 };
    });
    return { resource_id: r.resource_id, quantity: "level", unit: r.unit, data };
  });
}
