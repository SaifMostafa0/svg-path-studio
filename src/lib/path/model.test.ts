import { describe, expect, it } from "vitest";
import {
  addPoint,
  clampAnchor,
  computeBounds,
  convertArcsToCubics,
  countAnchors,
  deleteAnchor,
  getAnchor,
  handlesForAnchor,
  hasArcs,
  modelFromPathData,
  moveAnchor,
  moveHandle,
  pathDataFromModel,
  setClosed,
  setSegmentKind,
  type PathModel,
} from "./index";

const model = (d: string): PathModel => {
  const r = modelFromPathData(d);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};
const d = (m: PathModel, precision = 2) => pathDataFromModel(m, precision);

describe("model conversion", () => {
  it("splits commands into subpaths with segments", () => {
    const m = model("M0 0 L10 0 Q15 5 20 0 Z M30 30 C31 31 32 32 33 33");
    expect(m.subpaths).toHaveLength(2);
    expect(m.subpaths[0]).toMatchObject({ start: { x: 0, y: 0 }, closed: true });
    expect(m.subpaths[0].segments.map((s) => s.kind)).toEqual(["line", "quad"]);
    expect(m.subpaths[1].segments[0].kind).toBe("cubic");
  });

  it("round-trips through the model", () => {
    const src = "M0 0 L10 0 Q15 5 20 0 C1 2 3 4 5 6 A5 5 0 1 1 9 9 Z M1 1";
    expect(d(model(src))).toBe(src);
  });

  it("reports an error instead of throwing on bad input", () => {
    const r = modelFromPathData("M0 0 L");
    expect(r.ok).toBe(false);
  });
});

describe("addPoint", () => {
  it("starts a new subpath on an empty model", () => {
    const r = addPoint({ subpaths: [] }, { x: 5, y: 5 }, "line", null);
    expect(d(r.model)).toBe("M5 5");
    expect(r.selection).toEqual({ subpath: 0, index: 0 });
  });

  it("appends a line to the selected open subpath", () => {
    const r = addPoint(model("M0 0 L10 0"), { x: 10, y: 10 }, "line", { subpath: 0, index: 1 });
    expect(d(r.model)).toBe("M0 0 L10 0 L10 10");
    expect(r.selection).toEqual({ subpath: 0, index: 2 });
  });

  it("creates visibly curved quadratic and cubic segments", () => {
    const first = { subpath: 0, index: 0 };
    const q = addPoint(model("M0 0"), { x: 100, y: 0 }, "quad", first).model;
    expect(q.subpaths[0].segments[0]).toEqual({ kind: "quad", c: { x: 50, y: 25 }, to: { x: 100, y: 0 } });
    const c = addPoint(model("M0 0"), { x: 90, y: 0 }, "cubic", first).model.subpaths[0].segments[0];
    expect(c.kind).toBe("cubic");
    if (c.kind === "cubic") {
      expect(c.c1.x).toBeCloseTo(30);
      expect(c.c2.x).toBeCloseTo(60);
      expect(c.c1.y).not.toBe(0);
    }
  });

  it("continues a cubic smoothly by mirroring the previous handle", () => {
    const m = model("M0 0 C0 10 10 10 10 0");
    const seg = addPoint(m, { x: 20, y: 0 }, "cubic", { subpath: 0, index: 1 }).model.subpaths[0].segments[1];
    expect(seg.kind === "cubic" && seg.c1).toEqual({ x: 10, y: -10 });
  });

  it("starts a new subpath when nothing is selected", () => {
    const r = addPoint(model("M0 0 L10 0"), { x: 50, y: 50 }, "line", null);
    expect(d(r.model)).toBe("M0 0 L10 0 M50 50");
  });

  it("appends to the end even when an inner anchor is selected", () => {
    const r = addPoint(model("M0 0 L10 0 L20 0"), { x: 30, y: 0 }, "line", { subpath: 0, index: 1 });
    expect(d(r.model)).toBe("M0 0 L10 0 L20 0 L30 0");
  });

  it("starts a new subpath when the target is closed", () => {
    const r = addPoint(model("M0 0 L10 0 L10 10 Z"), { x: 50, y: 50 }, "line", { subpath: 0, index: 1 });
    expect(r.model.subpaths).toHaveLength(2);
    expect(r.selection).toEqual({ subpath: 1, index: 0 });
  });
});

describe("moveAnchor", () => {
  it("moves the start point", () => {
    expect(d(moveAnchor(model("M0 0 L10 0"), { subpath: 0, index: 0 }, { x: 5, y: 5 }))).toBe("M5 5 L10 0");
  });

  it("carries attached cubic handles with the anchor", () => {
    const m = model("M0 0 C0 10 10 10 10 0 C10 -10 20 -10 20 0");
    const moved = moveAnchor(m, { subpath: 0, index: 1 }, { x: 12, y: 3 });
    expect(d(moved)).toBe("M0 0 C0 10 12 13 12 3 C12 -7 20 -10 20 0");
  });

  it("leaves quadratic controls in place", () => {
    expect(d(moveAnchor(model("M0 0 Q5 5 10 0"), { subpath: 0, index: 1 }, { x: 20, y: 0 }))).toBe("M0 0 Q5 5 20 0");
  });

  it("keeps a coincident closing anchor glued to the start", () => {
    const m = model("M0 0 C10 0 10 10 0 10 C-10 10 -10 0 0 0 Z");
    expect(d(moveAnchor(m, { subpath: 0, index: 0 }, { x: 1, y: 1 }))).toBe(
      "M1 1 C11 1 10 10 0 10 C-10 10 -9 1 1 1 Z",
    );
  });

  it("returns the same model for an invalid reference", () => {
    const m = model("M0 0");
    expect(moveAnchor(m, { subpath: 3, index: 0 }, { x: 1, y: 1 })).toBe(m);
  });

  it("does not mutate its input", () => {
    const m = model("M0 0 L10 0");
    const before = JSON.stringify(m);
    moveAnchor(m, { subpath: 0, index: 1 }, { x: 99, y: 99 });
    expect(JSON.stringify(m)).toBe(before);
  });
});

describe("moveHandle and handlesForAnchor", () => {
  it("lists incoming and outgoing handles for an anchor", () => {
    const m = model("M0 0 C1 1 2 2 3 3 Q4 4 5 5");
    const hs = handlesForAnchor(m, { subpath: 0, index: 1 });
    expect(hs.map((h) => h.ref.handle)).toEqual(["c2", "c"]);
  });

  it("gives the start of a closed, coincident subpath its incoming handle", () => {
    const m = model("M0 0 C10 0 10 10 0 10 C-10 10 -10 0 0 0 Z");
    expect(handlesForAnchor(m, { subpath: 0, index: 0 }).map((h) => `${h.ref.segment}${h.ref.handle}`)).toEqual([
      "1c2",
      "0c1",
    ]);
  });

  it("moves a control point", () => {
    const m = moveHandle(model("M0 0 C1 1 2 2 3 3"), { subpath: 0, segment: 0, handle: "c1" }, { x: 9, y: 9 });
    expect(d(m)).toBe("M0 0 C9 9 2 2 3 3");
  });

  it("ignores handles that do not exist", () => {
    const m = model("M0 0 L5 5");
    expect(moveHandle(m, { subpath: 0, segment: 0, handle: "c1" }, { x: 1, y: 1 })).toBe(m);
  });
});

describe("deleteAnchor", () => {
  it("removes an inner anchor and joins its neighbours", () => {
    const r = deleteAnchor(model("M0 0 L10 0 L20 0"), { subpath: 0, index: 1 });
    expect(d(r.model)).toBe("M0 0 L20 0");
    expect(r.selection).toEqual({ subpath: 0, index: 0 });
  });

  it("promotes the next anchor when deleting the start", () => {
    expect(d(deleteAnchor(model("M0 0 L10 0 L20 0"), { subpath: 0, index: 0 }).model)).toBe("M10 0 L20 0");
  });

  it("removes the last anchor", () => {
    expect(d(deleteAnchor(model("M0 0 L10 0 L20 0"), { subpath: 0, index: 2 }).model)).toBe("M0 0 L10 0");
  });

  it("removes a subpath once its only point is deleted", () => {
    const r = deleteAnchor(model("M0 0 M5 5 L6 6"), { subpath: 0, index: 0 });
    expect(d(r.model)).toBe("M5 5 L6 6");
  });

  it("re-closes a coincident closed shape onto the new start", () => {
    const r = deleteAnchor(model("M0 0 L10 0 L10 10 L0 0 Z"), { subpath: 0, index: 0 });
    expect(d(r.model)).toBe("M10 0 L10 10 L10 0 Z");
  });

  it("opens a subpath that is reduced to a single point", () => {
    const r = deleteAnchor(model("M0 0 L10 0 Z"), { subpath: 0, index: 1 });
    expect(r.model.subpaths[0]).toMatchObject({ closed: false, segments: [] });
  });
});

describe("setSegmentKind", () => {
  it("converts a line into curves and back", () => {
    const m = model("M0 0 L90 0");
    expect(setSegmentKind(m, 0, 0, "cubic").subpaths[0].segments[0].kind).toBe("cubic");
    expect(d(setSegmentKind(setSegmentKind(m, 0, 0, "quad"), 0, 0, "line"))).toBe("M0 0 L90 0");
  });

  it("elevates a quadratic to an exactly equivalent cubic", () => {
    expect(d(setSegmentKind(model("M0 0 Q30 60 60 0"), 0, 0, "cubic"))).toBe("M0 0 C20 40 40 40 60 0");
  });

  it("recovers the original quadratic from an elevated cubic", () => {
    expect(d(setSegmentKind(model("M0 0 C20 40 40 40 60 0"), 0, 0, "quad"))).toBe("M0 0 Q30 60 60 0");
  });

  it("converts an arc into cubic segments with the same endpoints", () => {
    const m = setSegmentKind(model("M0 0 A10 10 0 0 1 20 0"), 0, 0, "cubic");
    const segs = m.subpaths[0].segments;
    expect(segs.every((s) => s.kind === "cubic")).toBe(true);
    expect(segs.at(-1)?.to).toEqual({ x: 20, y: 0 });
  });
});

describe("convertArcsToCubics", () => {
  it("replaces arcs and keeps other segments", () => {
    const m = convertArcsToCubics(model("M0 0 L10 0 A10 10 0 0 1 30 0 L40 0"));
    expect(hasArcs(m)).toBe(false);
    expect(m.subpaths[0].segments[0].kind).toBe("line");
    expect(m.subpaths[0].segments.at(-1)?.kind).toBe("line");
    expect(getAnchor(m, { subpath: 0, index: m.subpaths[0].segments.length })).toEqual({ x: 40, y: 0 });
  });

  it("approximates a semicircle closely", () => {
    const m = convertArcsToCubics(model("M0 0 A10 10 0 0 1 20 0"));
    const b = computeBounds(m)!;
    expect(b.minY).toBeCloseTo(-10, 1);
  });
});

describe("setClosed / counts / clamp", () => {
  it("toggles closed state but never closes a lone point", () => {
    expect(d(setClosed(model("M0 0 L5 5"), 0, true))).toBe("M0 0 L5 5 Z");
    expect(d(setClosed(model("M0 0 L5 5 Z"), 0, false))).toBe("M0 0 L5 5");
    const lone = model("M0 0");
    expect(setClosed(lone, 0, true)).toBe(lone);
  });

  it("counts visible anchors, not duplicated closing anchors", () => {
    expect(countAnchors(model("M0 0 L10 0 L10 10 L0 0 Z"))).toBe(3);
    expect(countAnchors(model("M0 0 L10 0 L10 10 Z"))).toBe(3);
  });

  it("clamps stale selections after the model shrinks", () => {
    const m = model("M0 0 L10 0");
    expect(clampAnchor(m, { subpath: 0, index: 5 })).toEqual({ subpath: 0, index: 1 });
    expect(clampAnchor(m, { subpath: 4, index: 0 })).toEqual({ subpath: 0, index: 0 });
    expect(clampAnchor({ subpaths: [] }, { subpath: 0, index: 0 })).toBeNull();
  });
});

describe("computeBounds", () => {
  it("uses curve extrema rather than control points", () => {
    const b = computeBounds(model("M0 0 C0 100 100 100 100 0"))!;
    expect(b.maxY).toBeCloseTo(75);
    expect(b).toMatchObject({ minX: 0, maxX: 100, minY: 0 });
  });

  it("returns null for an empty model", () => {
    expect(computeBounds({ subpaths: [] })).toBeNull();
  });
});
