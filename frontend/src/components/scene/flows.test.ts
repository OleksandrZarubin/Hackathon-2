import { describe, expect, it } from "vitest";
import type { InfraNode } from "../../domain/infrastructure";
import { anchorPoint, containRect, FLOW_LAYOUT, flowLook, flowPath } from "./flows";

const node = (patch: Partial<InfraNode>): InfraNode => ({ id: "battery", state: "normal", value: null, fill: null, flow: 2, direction: "in", chart: "battery", ...patch });

describe("flow layout", () => {
  it("places all six connections of each building inside its image, each on one side", () => {
    for (const layout of Object.values(FLOW_LAYOUT)) {
      expect([...layout.left, ...layout.right].sort()).toEqual(["battery", "generator", "grid", "heat", "solar", "water"]);
      for (const [x, y] of Object.values(layout.anchors)) {
        expect(x > 0 && x < 1 && y > 0 && y < 1).toBe(true);
      }
    }
    expect(FLOW_LAYOUT.school.anchors).not.toEqual(FLOW_LAYOUT.hospital.anchors);
  });

  it("follows object-fit: contain when the box is resized", () => {
    expect(containRect({ x: 10, y: 0, width: 400, height: 100 }, [200, 100])).toEqual({ x: 110, y: 0, width: 200, height: 100 });
    expect(containRect({ x: 0, y: 0, width: 100, height: 400 }, [200, 100])).toEqual({ x: 0, y: 175, width: 100, height: 50 });
    expect(anchorPoint({ x: 0, y: 0, width: 200, height: 100 }, [200, 100], [0.25, 0.5])).toEqual([50, 50]);
  });

  it("starts at the equipment and ends at the card", () => {
    expect(flowPath([100, 30], [10, 20])).toBe("M100,30 C55,30 55,20 10,20");
  });

  it("leaves upwards when it has to climb, away from the neighbouring equipment", () => {
    expect(flowPath([100, 200], [160, 20])).toBe("M100,200 C100,110 130,20 160,20");
  });
});

describe("flowLook", () => {
  it("moves power from the equipment, and back into a charging battery", () => {
    expect(flowLook(node({}))).toEqual({ tone: "active", pulse: 2, reverse: false });
    expect(flowLook(node({ direction: "out" }))).toMatchObject({ reverse: true });
    expect(flowLook(node({ id: "generator" }))).toMatchObject({ reverse: false });
  });

  it("brings grid power towards the building", () => {
    expect(flowLook(node({ id: "grid" }))).toMatchObject({ reverse: true });
  });

  it("colours by state and never animates without a transfer", () => {
    expect(flowLook(node({ state: "warning" }))).toMatchObject({ tone: "warning", pulse: 2 });
    expect(flowLook(node({ state: "offline", flow: 0 }))).toMatchObject({ tone: "critical", pulse: 0 });
    expect(flowLook(node({ state: "critical", flow: 0 }))).toMatchObject({ tone: "critical" });
    expect(flowLook(node({ flow: 0 }))).toMatchObject({ tone: "off", pulse: 0 });
    expect(flowLook(node({ state: "idle", flow: 0 }))).toMatchObject({ tone: "off" });
    expect(flowLook(node({ state: "unknown", flow: 0 }))).toMatchObject({ tone: "off" });
    expect(flowLook(undefined)).toEqual({ tone: "off", pulse: 0, reverse: false });
  });
});
