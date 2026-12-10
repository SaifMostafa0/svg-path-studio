import { describe, expect, it } from "vitest";
import { parsePath } from "./parse";
import { toAbsolute } from "./normalize";
import type { AbsCommand } from "./types";

const abs = (d: string): AbsCommand[] => {
  const r = parsePath(d);
  if (!r.ok) throw new Error(r.error.message);
  return toAbsolute(r.value);
};

describe("toAbsolute", () => {
  it("resolves relative coordinates against the current point", () => {
    expect(abs("M10 10 l5 5 l-10 0")).toEqual([
      { type: "M", x: 10, y: 10 },
      { type: "L", x: 15, y: 15 },
      { type: "L", x: 5, y: 15 },
    ]);
  });

  it("treats a leading relative moveto as absolute", () => {
    expect(abs("m10 20")).toEqual([{ type: "M", x: 10, y: 20 }]);
  });

  it("makes implicit linetos after a relative moveto relative", () => {
    expect(abs("m10 10 5 0 0 5")).toEqual([
      { type: "M", x: 10, y: 10 },
      { type: "L", x: 15, y: 10 },
      { type: "L", x: 15, y: 15 },
    ]);
  });

  it("folds H and V into L", () => {
    expect(abs("M1 2 H10 V20 h-5 v-5")).toEqual([
      { type: "M", x: 1, y: 2 },
      { type: "L", x: 10, y: 2 },
      { type: "L", x: 10, y: 20 },
      { type: "L", x: 5, y: 20 },
      { type: "L", x: 5, y: 15 },
    ]);
  });

  it("converts relative cubics", () => {
    expect(abs("M10 10 c1 2 3 4 5 6")[1]).toEqual({ type: "C", x1: 11, y1: 12, x2: 13, y2: 14, x: 15, y: 16 });
  });

  it("reflects the previous cubic control point for S after C", () => {
    expect(abs("M0 0 C0 10 10 10 10 0 S20 -10 20 0")[2]).toEqual({
      type: "C", x1: 10, y1: -10, x2: 20, y2: -10, x: 20, y: 0,
    });
  });

  it("uses the current point as the first control for S without a preceding cubic", () => {
    expect(abs("M0 0 L5 5 S10 10 15 5")[2]).toEqual({ type: "C", x1: 5, y1: 5, x2: 10, y2: 10, x: 15, y: 5 });
    expect(abs("M0 0 Q5 5 10 0 s5 5 10 0")[2]).toMatchObject({ x1: 10, y1: 0 });
  });

  it("reflects quadratic controls through chains of T", () => {
    const [, q1, t1, t2] = abs("M0 0 Q5 10 10 0 T20 0 T30 0");
    expect(q1).toEqual({ type: "Q", x1: 5, y1: 10, x: 10, y: 0 });
    expect(t1).toEqual({ type: "Q", x1: 15, y1: -10, x: 20, y: 0 });
    expect(t2).toEqual({ type: "Q", x1: 25, y1: 10, x: 30, y: 0 });
  });

  it("uses the current point for T without a preceding quadratic", () => {
    expect(abs("M0 0 L4 4 T10 0")[2]).toEqual({ type: "Q", x1: 4, y1: 4, x: 10, y: 0 });
    expect(abs("M0 0 C1 1 2 2 3 3 t5 5")[2]).toEqual({ type: "Q", x1: 3, y1: 3, x: 8, y: 8 });
  });

  it("converts relative arcs and normalizes negative radii and flags", () => {
    expect(abs("M10 10 a-5 5 30 1 0 10 0")[1]).toEqual({
      type: "A", rx: 5, ry: 5, rotation: 30, largeArc: true, sweep: false, x: 20, y: 10,
    });
  });

  it("returns to the subpath start after Z for following relative commands", () => {
    expect(abs("M10 10 L20 10 Z m5 5")).toEqual([
      { type: "M", x: 10, y: 10 },
      { type: "L", x: 20, y: 10 },
      { type: "Z" },
      { type: "M", x: 15, y: 15 },
    ]);
  });

  it("starts a new subpath at the old start when a drawing command follows Z", () => {
    expect(abs("M10 10 L20 10 Z L5 5")).toEqual([
      { type: "M", x: 10, y: 10 },
      { type: "L", x: 20, y: 10 },
      { type: "Z" },
      { type: "M", x: 10, y: 10 },
      { type: "L", x: 5, y: 5 },
    ]);
  });
});
