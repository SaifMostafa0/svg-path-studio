import { describe, expect, it } from "vitest";
import { canRedo, canUndo, commit, createHistory, record, redo, replace, undo } from "./history";

describe("history", () => {
  it("starts with nothing to undo or redo", () => {
    const h = createHistory(1);
    expect(h.present).toBe(1);
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);
  });

  it("records, undoes and redoes in order", () => {
    let h = createHistory("a");
    h = record(h, "b");
    h = record(h, "c");
    h = undo(h);
    expect(h.present).toBe("b");
    h = undo(h);
    expect(h.present).toBe("a");
    expect(canUndo(h)).toBe(false);
    h = redo(h);
    h = redo(h);
    expect(h.present).toBe("c");
    expect(canRedo(h)).toBe(false);
  });

  it("clears the redo stack when a new state is recorded", () => {
    let h = record(record(createHistory(0), 1), 2);
    h = undo(h);
    h = record(h, 3);
    expect(h.present).toBe(3);
    expect(canRedo(h)).toBe(false);
    expect(undo(h).present).toBe(1);
  });

  it("ignores records of the identical state", () => {
    const s = { v: 1 };
    const h = createHistory(s);
    expect(record(h, s)).toBe(h);
  });

  it("treats undo/redo at the ends as no-ops", () => {
    const h = createHistory(0);
    expect(undo(h)).toBe(h);
    expect(redo(h)).toBe(h);
  });

  it("caps the number of undo steps", () => {
    let h = createHistory(0);
    for (let i = 1; i <= 10; i++) h = record(h, i, 3);
    expect(h.past).toEqual([7, 8, 9]);
  });

  it("collapses a gesture of many replaces into one undo step via commit", () => {
    let h = record(createHistory("start"), "before-drag");
    const base = h.present;
    for (const frame of ["f1", "f2", "f3"]) h = replace(h, frame);
    expect(h.past).toEqual(["start"]);
    h = commit(h, base);
    expect(h.present).toBe("f3");
    h = undo(h);
    expect(h.present).toBe("before-drag");
    h = undo(h);
    expect(h.present).toBe("start");
  });

  it("does not create an undo step for a gesture that changed nothing", () => {
    const h = createHistory("x");
    expect(commit(h, h.present)).toBe(h);
  });
});
