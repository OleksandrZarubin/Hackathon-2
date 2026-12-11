import { describe, expect, it } from "vitest";
import { mockEvents, mockObjects, mockScenarios } from "./index";

const STATUS = ["ok", "degraded", "critical", "offline"];
const SEVERITY = ["info", "warning", "critical"];
const TREND = ["rising", "stable", "falling"];
const isLocalized = (v: unknown) =>
  typeof v === "object" && v !== null && typeof (v as { en: unknown }).en === "string" && typeof (v as { uk: unknown }).uk === "string";

/** Guards the `as unknown as` casts in index.ts against contract drift. */
describe("mock fixtures match contracts/openapi.json", () => {
  it("objects are valid ObjectDetail", () => {
    const ids = new Set<string>();
    for (const o of mockObjects) {
      expect(ids.has(o.id), `duplicate id ${o.id}`).toBe(false);
      ids.add(o.id);
      expect(isLocalized(o.name) && isLocalized(o.description)).toBe(true);
      expect(STATUS).toContain(o.status);
      expect(typeof o.autonomy_hours.value).toBe("number");
      expect(Array.isArray(o.alerts) && Array.isArray(o.timeseries)).toBe(true);
      for (const r of o.resources) {
        expect(isLocalized(r.name)).toBe(true);
        expect(STATUS).toContain(r.status);
        expect(TREND).toContain(r.trend);
        expect(r.capacity === null || typeof r.capacity === "number").toBe(true);
      }
      for (const a of o.alerts) {
        expect(a.object_id).toBe(o.id);
        expect(SEVERITY).toContain(a.severity);
      }
    }
  });

  it("events are valid EventJournalEntry", () => {
    for (const e of mockEvents) {
      expect(SEVERITY).toContain(e.severity);
      expect(isLocalized(e.message)).toBe(true);
      expect(Number.isNaN(Date.parse(e.raised_at))).toBe(false);
      expect(e.object_id === null || mockObjects.some((o) => o.id === e.object_id)).toBe(true);
    }
  });

  it("scenarios are well formed", () => {
    for (const s of mockScenarios) {
      expect(isLocalized(s.name) && isLocalized(s.description)).toBe(true);
      expect(s.duration_minutes).toBeGreaterThan(0);
    }
  });
});
