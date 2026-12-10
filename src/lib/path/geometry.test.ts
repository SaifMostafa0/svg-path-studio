import { describe, expect, it } from "vitest";
import { arcToCubics, cubicExtrema, snapPoint } from "./geometry";

describe("snapPoint", () => {
  it("rounds to the nearest grid line", () => {
    expect(snapPoint({ x: 14, y: 26 }, 10)).toEqual({ x: 10, y: 30 });
    expect(snapPoint({ x: -14, y: 5 }, 10)).toEqual({ x: -10, y: 10 });
  });

  it("is a no-op for a non-positive grid", () => {
    expect(snapPoint({ x: 1.3, y: 2.7 }, 0)).toEqual({ x: 1.3, y: 2.7 });
  });
});

describe("arcToCubics", () => {
  it("splits a full-ish arc into quarter segments ending at the target", () => {
    const parts = arcToCubics({ x: 0, y: 0 }, { rx: 10, ry: 10, rotation: 0, largeArc: true, sweep: true }, { x: 0, y: 1 });
    expect(parts.length).toBe(4);
    expect(parts.at(-1)?.[2]).toEqual({ x: 0, y: 1 });
  });

  it("scales up radii that are too small to reach the endpoint", () => {
    const parts = arcToCubics({ x: 0, y: 0 }, { rx: 1, ry: 1, rotation: 0, largeArc: false, sweep: true }, { x: 20, y: 0 });
    // Becomes a semicircle of radius 10: the midpoint is 10 units off the chord.
    const mid = parts[0][2];
    expect(Math.abs(mid.y)).toBeCloseTo(10, 5);
  });

  it("returns nothing for a zero-length arc and a straight cubic for zero radii", () => {
    expect(arcToCubics({ x: 1, y: 1 }, { rx: 5, ry: 5, rotation: 0, largeArc: false, sweep: false }, { x: 1, y: 1 })).toEqual([]);
    expect(arcToCubics({ x: 0, y: 0 }, { rx: 0, ry: 5, rotation: 0, largeArc: false, sweep: false }, { x: 3, y: 0 })).toHaveLength(1);
  });

  it("respects the sweep flag", () => {
    const up = arcToCubics({ x: 0, y: 0 }, { rx: 10, ry: 10, rotation: 0, largeArc: false, sweep: false }, { x: 20, y: 0 });
    const down = arcToCubics({ x: 0, y: 0 }, { rx: 10, ry: 10, rotation: 0, largeArc: false, sweep: true }, { x: 20, y: 0 });
    expect(Math.sign(up[0][2].y)).toBe(-Math.sign(down[0][2].y));
  });
});

describe("cubicExtrema", () => {
  it("finds the apex of a symmetric curve", () => {
    const pts = cubicExtrema({ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 100, y: 100 }, { x: 100, y: 0 });
    expect(Math.max(...pts.map((p) => p.y))).toBeCloseTo(75);
  });
});
