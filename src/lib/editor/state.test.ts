import { describe, expect, it } from "vitest";
import {
  createEditorState,
  DEFAULT_SETTINGS,
  displayedPathData,
  editorReducer,
  selectCanUndo,
  type EditorAction,
  type EditorState,
} from "./state";

const run = (state: EditorState, ...actions: EditorAction[]) => actions.reduce(editorReducer, state);
const noSnap = { ...DEFAULT_SETTINGS, snap: false, drawKind: "line" as const };

describe("editorReducer", () => {
  it("adds points and shows them in the path data", () => {
    const s = run(createEditorState("", noSnap), { type: "addPoint", at: { x: 10, y: 10 } }, { type: "addPoint", at: { x: 50, y: 20 } });
    expect(displayedPathData(s)).toBe("M10 10 L50 20");
  });

  it("snaps new points to the grid when enabled", () => {
    const s = run(createEditorState("", { ...noSnap, snap: true, gridSize: 20 }), { type: "addPoint", at: { x: 13, y: 29 } });
    expect(displayedPathData(s)).toBe("M20 20");
  });

  it("turns a whole drag into a single undo step", () => {
    let s = createEditorState("M0 0 L10 0", noSnap);
    const ref = { subpath: 0, index: 1 };
    s = run(
      s,
      { type: "select", selection: ref },
      { type: "beginGesture" },
      { type: "dragAnchor", ref, to: { x: 20, y: 0 } },
      { type: "dragAnchor", ref, to: { x: 30, y: 5 } },
      { type: "endGesture" },
    );
    expect(displayedPathData(s)).toBe("M0 0 L30 5");
    expect(s.history.past).toHaveLength(1);
    expect(displayedPathData(run(s, { type: "undo" }))).toBe("M0 0 L10 0");
  });

  it("nudges the selected point", () => {
    const s = run(
      createEditorState("M0 0 L10 0", noSnap),
      { type: "select", selection: { subpath: 0, index: 1 } },
      { type: "nudge", dx: 10, dy: -1 },
    );
    expect(displayedPathData(s)).toBe("M0 0 L20 -1");
  });

  it("keeps the last valid model while the typed text is invalid", () => {
    const s = run(createEditorState("M0 0 L10 0", noSnap), { type: "editText", text: "M0 0 L" });
    expect(s.draftError?.message).toMatch(/Expected a number/);
    expect(displayedPathData(s)).toBe("M0 0 L");
    expect(s.history.present.model.subpaths[0].segments).toHaveLength(1);
  });

  it("re-parses valid text live, keeps it verbatim while typing and reformats on blur", () => {
    let s = run(createEditorState("M0 0", noSnap), { type: "editText", text: "m0 0 h10" });
    expect(displayedPathData(s)).toBe("m0 0 h10");
    expect(s.history.present.model.subpaths[0].segments).toHaveLength(1);
    s = run(s, { type: "blurText" });
    expect(displayedPathData(s)).toBe("M0 0 L10 0");
    expect(selectCanUndo(s)).toBe(true);
    expect(displayedPathData(run(s, { type: "undo" }))).toBe("M0 0");
  });

  it("clamps the selection when edited text removes the selected point", () => {
    const s = run(
      createEditorState("M0 0 L10 0 L20 0", noSnap),
      { type: "select", selection: { subpath: 0, index: 2 } },
      { type: "editText", text: "M0 0" },
    );
    expect(s.history.present.selection).toEqual({ subpath: 0, index: 0 });
  });

  it("changes the incoming segment of the selected point", () => {
    const s = run(
      createEditorState("M0 0 L90 0", noSnap),
      { type: "select", selection: { subpath: 0, index: 1 } },
      { type: "setSegmentKind", kind: "cubic" },
    );
    expect(displayedPathData(s)).toMatch(/^M0 0 C/);
  });

  it("deletes the selected point and selects its predecessor", () => {
    const s = run(
      createEditorState("M0 0 L10 0 L20 0", noSnap),
      { type: "select", selection: { subpath: 0, index: 2 } },
      { type: "deleteSelected" },
    );
    expect(displayedPathData(s)).toBe("M0 0 L10 0");
    expect(s.history.present.selection).toEqual({ subpath: 0, index: 1 });
  });

  it("loads examples as an undoable step and rejects invalid ones with an error", () => {
    let s = run(createEditorState("M0 0", noSnap), { type: "load", d: "M5 5 L6 6" });
    expect(displayedPathData(s)).toBe("M5 5 L6 6");
    s = run(s, { type: "undo" });
    expect(displayedPathData(s)).toBe("M0 0");
    s = run(s, { type: "load", d: "nope" });
    expect(s.draftError).not.toBeNull();
  });

  it("respects the output precision setting", () => {
    const s = run(createEditorState("M0.12345 1", noSnap), { type: "updateSettings", patch: { precision: 3 } });
    expect(displayedPathData(s)).toBe("M0.123 1");
  });

  it("converts arcs so they become fully editable", () => {
    const s = run(createEditorState("M0 0 A10 10 0 0 1 20 0", noSnap), { type: "convertArcs" });
    expect(displayedPathData(s)).not.toContain("A");
  });
});

describe("pasting SVG markup", () => {
  it("imports the path data from pasted markup", () => {
    const s = run(createEditorState("M0 0", noSnap), { type: "editText", text: '<svg><path d="M1 1 L2 2"/></svg>' });
    expect(displayedPathData(s)).toBe("M1 1 L2 2");
    expect(s.draftError).toBeNull();
  });

  it("reports markup without a path", () => {
    const s = run(createEditorState("M0 0", noSnap), { type: "editText", text: "<svg></svg>" });
    expect(s.draftError?.message).toMatch(/No <path/);
  });
});

describe("undo order across mixed edits", () => {
  it("keeps a typing session and a following paste as separate, chronological steps", () => {
    let s = run(
      createEditorState("M0 0", noSnap),
      { type: "editText", text: "M0 0 L5 5" },
      { type: "editText", text: '<svg><path d="M9 9 L1 1"/></svg>' },
      { type: "blurText" },
    );
    expect(displayedPathData(s)).toBe("M9 9 L1 1");
    s = run(s, { type: "undo" });
    expect(displayedPathData(s)).toBe("M0 0 L5 5");
    s = run(s, { type: "undo" });
    expect(displayedPathData(s)).toBe("M0 0");
  });
});
