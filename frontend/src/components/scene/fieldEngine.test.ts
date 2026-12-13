import { describe, expect, it } from "vitest";
import { drawRing, drawWash, HUE, type Frame, type Pointer } from "./fieldEngine";

const still: Pointer = { x1: 0.5, y1: 0.5, x2: 0.5, y2: 0.5, on: 0 };
const px = (n: number) => new Uint8ClampedArray(n * n * 4);
const frame = (n = 40): Frame => ({ w: n, h: n, base: px(n), ink: [px(n), px(n), px(n)] });
const ring = (t: number, p = still, calm = 0) => {
  const f = frame();
  drawRing(f, t, p, calm);
  return f;
};
const diff = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;

describe("living colour field", () => {
  it("fades to white at the corners, so the card shows no square edge", () => {
    for (let t = 0; t < 120; t += 7) expect([...ring(t).base.slice(0, 4)]).toEqual([255, 255, 255, 255]);
  });

  it("keeps changing and does not come back to an earlier picture", () => {
    const start = ring(60).base;
    for (let t = 64; t < 360; t += 1) expect(diff(ring(t).base, start)).toBeGreaterThan(2);
  });

  it("moves without jumps between two frames", () => {
    for (let t = 60; t < 120; t += 3) expect(diff(ring(t).base, ring(t + 1 / 30).base)).toBeLessThan(1.5);
  });

  it("answers the pointer gently and is calmer on the Demo page", () => {
    const moved = diff(ring(60, { x1: 0.2, y1: 0.5, x2: 0.2, y2: 0.5, on: 1 }).base, ring(60).base);
    expect(moved).toBeGreaterThan(0.5);
    expect(moved).toBeLessThan(25);
    expect(diff(ring(60, still, 1).base, ring(61, still, 1).base)).toBeLessThan(diff(ring(60).base, ring(61).base));
  });

  it("prints no dots where there is no glow", () => {
    const { base, ink } = ring(60);
    for (let i = 0; i < base.length; i += 4) if (base[i] + base[i + 1] + base[i + 2] === 765) expect(ink?.[0][i + 3]).toBeLessThan(6);
  });

  it("draws a wash only around its colour areas", () => {
    const f = frame();
    drawWash(f, 60, still, [{ x: 0, y: 0, rx: 0.4, ry: 0.4, hue: HUE.violet, amp: 0.6 }], 0.05, 1, 0.3);
    expect(f.base[0]).toBeLessThan(250);
    expect([...f.base.slice(-4)]).toEqual([255, 255, 255, 255]);
  });
});
