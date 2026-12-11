/**
 * Typed mock fixtures — DEMO DATA, not produced by the simulator.
 *
 * objects.json = contract-shaped `ObjectDetail` (+ PROPOSED optional fields,
 * see types/api.ts) with a mock-only `mock` block that drives the demo
 * engine (demoEngine.ts). The `mock` block is stripped before data leaves
 * the mock adapter. scenarios.json mirrors configs/scenarios/*.json with a
 * mock-only `mock_events` script. Shape is guarded by mocks.test.ts.
 */
import type { EventJournalEntry, ObjectDetail, ScenarioInfo } from "../types/api";
import eventsJson from "./events.json";
import objectsJson from "./objects.json";
import scenariosJson from "./scenarios.json";

/** How a telemetry channel's value is produced by the demo engine. */
export interface MockChannelSpec {
  /** Backend B2 telemetry key emitted as the channel's resource_id and quantity (e.g. "voltage_v"). */
  key: string;
  /** Resource whose level drives the value (and whose outage zeroes it). */
  resource_id: string;
  unit: string;
  /** Multiplier for level-based values (e.g. m³ resource → litres channel). */
  scale?: number;
  /** level: resource level · percent: level/capacity×100 · fixed: base ± amplitude wobble */
  source: "level" | "percent" | "fixed";
  base?: number;
  amplitude?: number;
  /** Report 0 while the resource is offline (grid voltage/current/import). */
  zero_when_offline?: boolean;
}

export interface MockBehaviour {
  /** Resource that goes offline during a grid outage (null = no grid feed). */
  grid_resource: string | null;
  /** Equipment that stops during a grid outage. */
  grid_dependent_equipment: string[];
  /** Demo drift per simulated minute, by resource id. Not a physical model. */
  drift: { normal: Record<string, number>; outage: Record<string, number> };
  channels: MockChannelSpec[];
}

export type MockObjectFixture = Omit<ObjectDetail, "timeseries"> & { mock: MockBehaviour };

export interface MockScenarioEvent {
  at_minute: number;
  duration_minutes: number;
  type: "grid.outage" | "grid.voltage_sag";
}

export type MockScenarioFixture = ScenarioInfo & { mock_events: MockScenarioEvent[] };

// JSON imports widen literal unions (status, severity…); shape is checked in mocks.test.ts.
export const mockObjects = objectsJson as unknown as MockObjectFixture[];
export const mockEvents = eventsJson as unknown as EventJournalEntry[];
export const mockScenarios = scenariosJson as unknown as MockScenarioFixture[];
