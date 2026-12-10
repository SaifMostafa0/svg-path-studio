import { describe, expect, it } from "vitest";
import { clampScale, fitView, MAX_SCALE, MIN_SCALE, screenToWorld, viewBoxFor, zoomAt } from "./view";

describe("view math", () => {
  it("maps screen pixels to world coordinates", () => {
    expect(screenToWorld({ x: 100, y: 50, scale: 2 }, { x: 20, y: 40 })).toEqual({ x: 110, y: 70 });
  });

  it("keeps the point under the cursor fixed while zooming", () => {
    const view = { x: 0, y: 0, scale: 1 };
    const px = { x: 200, y: 150 };
    const before = screenToWorld(view, px);
    const after = screenToWorld(zoomAt(view, px, 2.5), px);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("clamps zoom", () => {
    expect(clampScale(1000)).toBe(MAX_SCALE);
    expect(clampScale(0)).toBe(MIN_SCALE);
  });

  it("fits and centres bounds", () => {
    const v = fitView({ minX: 0, minY: 0, maxX: 100, maxY: 50 }, { width: 300, height: 300 }, 50);
    expect(v.scale).toBe(2);
    expect(screenToWorld(v, { x: 150, y: 150 })).toEqual({ x: 50, y: 25 });
  });

  it("builds a viewBox string", () => {
    expect(viewBoxFor({ x: 10, y: 20, scale: 2 }, { width: 400, height: 200 })).toBe("10 20 200 100");
  });
});
