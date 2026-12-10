import { canRedo, canUndo, commit, createHistory, record, redo, replace, undo, type History } from "../history";
import {
  addPoint,
  clampAnchor,
  convertArcsToCubics,
  deleteAnchor,
  extractPathData,
  getAnchor,
  modelFromPathData,
  moveAnchor,
  moveHandle,
  pathDataFromModel,
  setClosed,
  setSegmentKind,
  snapPoint,
  type AnchorRef,
  type HandleRef,
  type PathError,
  type PathModel,
  type Point,
  type SegmentKind,
} from "../path";

export type DrawKind = Exclude<SegmentKind, "arc">;

export interface Settings {
  /** Decimal places in the generated `d` string. */
  precision: number;
  snap: boolean;
  gridSize: number;
  /** Segment type used for newly added points. */
  drawKind: DrawKind;
  stroke: string;
  strokeWidth: number;
  fillEnabled: boolean;
  fill: string;
}

export const DEFAULT_SETTINGS: Settings = {
  precision: 2,
  snap: true,
  gridSize: 20,
  drawKind: "cubic",
  stroke: "#e6e7ea",
  strokeWidth: 3,
  fillEnabled: false,
  fill: "#ff8a3d",
};

/** The undoable part of the editor: geometry plus which point is selected. */
export interface Doc {
  model: PathModel;
  selection: AnchorRef | null;
}

export interface EditorState {
  history: History<Doc>;
  settings: Settings;
  /**
   * What the user has typed into the path-data field, while it differs from the
   * canonical serialization (mid-edit or invalid). `null` means "show the model".
   */
  draft: string | null;
  draftError: PathError | null;
  /** Snapshot taken when a typing session or drag began; committed as one undo step. */
  gestureBase: Doc | null;
}

export type EditorAction =
  | { type: "addPoint"; at: Point }
  | { type: "select"; selection: AnchorRef | null }
  | { type: "beginGesture" }
  | { type: "endGesture" }
  | { type: "dragAnchor"; ref: AnchorRef; to: Point }
  | { type: "dragHandle"; ref: HandleRef; to: Point }
  | { type: "setAnchor"; ref: AnchorRef; to: Point }
  | { type: "nudge"; dx: number; dy: number }
  | { type: "deleteSelected" }
  | { type: "setSegmentKind"; kind: DrawKind }
  | { type: "setClosed"; subpath: number; closed: boolean }
  | { type: "convertArcs" }
  | { type: "load"; d: string }
  | { type: "clear" }
  | { type: "editText"; text: string }
  | { type: "blurText" }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "updateSettings"; patch: Partial<Settings> };

export function createEditorState(d: string, settings: Settings = DEFAULT_SETTINGS): EditorState {
  const parsed = modelFromPathData(d);
  const model = parsed.ok ? parsed.value : { subpaths: [] };
  return {
    history: createHistory<Doc>({ model, selection: null }),
    settings,
    draft: null,
    draftError: null,
    gestureBase: null,
  };
}

/** The text shown in the path-data field. */
export function displayedPathData(state: EditorState): string {
  return state.draft ?? pathDataFromModel(state.history.present.model, state.settings.precision);
}

export const selectCanUndo = (s: EditorState) => canUndo(s.history);
export const selectCanRedo = (s: EditorState) => canRedo(s.history);

const snapIf = (s: EditorState, p: Point) => (s.settings.snap ? snapPoint(p, s.settings.gridSize) : p);

/** Applies a recorded (undoable) change and drops any text draft. */
function apply(state: EditorState, doc: Doc): EditorState {
  if (doc.model === state.history.present.model && doc.selection === state.history.present.selection) return state;
  // Close any open gesture (e.g. a typing session) first so undo order stays chronological.
  const history = state.gestureBase ? commit(state.history, state.gestureBase) : state.history;
  return { ...state, history: record(history, doc), draft: null, draftError: null, gestureBase: null };
}

/** Applies a transient change (mid-gesture) without an undo step. */
function preview(state: EditorState, doc: Doc): EditorState {
  return { ...state, history: replace(state.history, doc), draft: null, draftError: null };
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  const doc = state.history.present;
  const { model, selection } = doc;

  switch (action.type) {
    case "addPoint": {
      const r = addPoint(model, snapIf(state, action.at), state.settings.drawKind, selection);
      return apply(state, { model: r.model, selection: r.selection });
    }

    case "select": {
      const next = clampAnchor(model, action.selection);
      if (
        next === selection ||
        (next && selection && next.subpath === selection.subpath && next.index === selection.index)
      ) {
        return state;
      }
      // Selection changes are not worth an undo step of their own.
      return { ...state, history: replace(state.history, { model, selection: next }) };
    }

    case "beginGesture":
      return state.gestureBase ? state : { ...state, gestureBase: doc };

    case "endGesture": {
      if (!state.gestureBase) return state;
      const base = state.gestureBase;
      const changed = base.model !== model;
      return {
        ...state,
        gestureBase: null,
        history: changed ? commit(state.history, base) : state.history,
      };
    }

    case "dragAnchor":
      return preview(state, { model: moveAnchor(model, action.ref, snapIf(state, action.to)), selection });

    case "dragHandle":
      return preview(state, { model: moveHandle(model, action.ref, snapIf(state, action.to)), selection });

    case "setAnchor":
      return apply(state, { model: moveAnchor(model, action.ref, action.to), selection });

    case "nudge": {
      if (!selection) return state;
      const p = getAnchor(model, selection);
      if (!p) return state;
      return apply(state, {
        model: moveAnchor(model, selection, { x: p.x + action.dx, y: p.y + action.dy }),
        selection,
      });
    }

    case "deleteSelected": {
      if (!selection) return state;
      const r = deleteAnchor(model, selection);
      return apply(state, { model: r.model, selection: r.selection });
    }

    case "setSegmentKind": {
      if (!selection || selection.index === 0) return state;
      const next = setSegmentKind(model, selection.subpath, selection.index - 1, action.kind);
      // Converting an arc can split it into several segments; keep the same end anchor selected.
      const added = next.subpaths[selection.subpath].segments.length - model.subpaths[selection.subpath].segments.length;
      return apply(state, { model: next, selection: { subpath: selection.subpath, index: selection.index + added } });
    }

    case "setClosed":
      return apply(state, { model: setClosed(model, action.subpath, action.closed), selection });

    case "convertArcs": {
      const next = convertArcsToCubics(model);
      return apply(state, { model: next, selection: null });
    }

    case "load": {
      const parsed = modelFromPathData(action.d);
      if (!parsed.ok) return { ...state, draft: action.d, draftError: parsed.error };
      return apply(state, { model: parsed.value, selection: null });
    }

    case "clear":
      return apply(state, { model: { subpaths: [] }, selection: null });

    case "editText": {
      // Pasted SVG markup is imported in one go rather than treated as typing.
      if (action.text.trim().startsWith("<")) {
        const extracted = extractPathData(action.text);
        if (extracted === null) {
          return { ...state, draft: action.text, draftError: { message: "No <path d=…> found in the pasted markup", index: 0 } };
        }
        return editorReducer(state, { type: "load", d: extracted });
      }
      const parsed = modelFromPathData(action.text);
      if (!parsed.ok) {
        return { ...state, draft: action.text, draftError: parsed.error };
      }
      // A typing session is one undo step: remember where it started, replace as we go.
      const base = state.gestureBase ?? doc;
      return {
        ...state,
        gestureBase: base,
        history: replace(state.history, {
          model: parsed.value,
          selection: clampAnchor(parsed.value, selection),
        }),
        draft: action.text,
        draftError: null,
      };
    }

    case "blurText": {
      const ended = editorReducer(state, { type: "endGesture" });
      // Valid text is reformatted to the canonical serialization; invalid text stays put
      // so the user can fix it.
      return ended.draftError ? ended : { ...ended, draft: null };
    }

    case "undo":
      return { ...state, history: undo(state.history), draft: null, draftError: null, gestureBase: null };

    case "redo":
      return { ...state, history: redo(state.history), draft: null, draftError: null, gestureBase: null };

    case "updateSettings":
      return { ...state, settings: { ...state.settings, ...action.patch } };
  }
}
