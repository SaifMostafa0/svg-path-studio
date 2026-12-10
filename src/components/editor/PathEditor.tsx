"use client";

import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import { Canvas } from "./Canvas";
import { Sidebar } from "./Sidebar";
import { Toolbar } from "./Toolbar";
import {
  createEditorState,
  DEFAULT_SETTINGS,
  editorReducer,
  type EditorState,
} from "@/lib/editor/state";
import { loadPersisted, savePersisted } from "@/lib/editor/persistence";
import { ARTBOARD, fitView, zoomAt, type Size, type View } from "@/lib/editor/view";
import { DEFAULT_PATH } from "@/lib/path/examples";
import { computeBounds, countAnchors, formatNumber, pathDataFromModel, type Point } from "@/lib/path";

function initState(): EditorState {
  const saved = typeof window === "undefined" ? null : loadPersisted(window.localStorage);
  return saved ? createEditorState(saved.d, saved.settings) : createEditorState(DEFAULT_PATH, DEFAULT_SETTINGS);
}

/** True when keyboard shortcuts should be left to a focused form control. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLInputElement && !["checkbox", "radio", "button", "color", "range"].includes(target.type))
  );
}

export default function PathEditor() {
  const [state, dispatch] = useReducer(editorReducer, undefined, initState);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [view, setView] = useState<View | null>(null);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [cursor, setCursor] = useState<Point | null>(null);

  const { model, selection } = state.history.present;
  const hasSelection = selection !== null;

  // Fit the artboard into the canvas the first time we learn its size.
  const onSizeChange = useCallback((next: Size) => {
    setSize(next);
    setView((v) => v ?? fitView(ARTBOARD, next));
  }, []);
  const onViewChange = useCallback((v: View) => setView(v), []);

  // Persist geometry and settings (debounced). Four decimals keeps edits lossless
  // in practice without bloating storage.
  useEffect(() => {
    const id = window.setTimeout(() => {
      savePersisted(window.localStorage, { d: pathDataFromModel(model, 4), settings: state.settings });
    }, 250);
    return () => window.clearTimeout(id);
  }, [model, state.settings]);

  // Global shortcuts.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === "z") {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? "redo" : "undo" });
        return;
      }
      if (mod && key === "y") {
        e.preventDefault();
        dispatch({ type: "redo" });
        return;
      }
      if (mod || e.altKey) return;

      // Buttons, switches, sliders and pickers keep their native Space/arrow behaviour.
      const onControl = e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement;

      if (e.key === " ") {
        if (onControl) return;
        e.preventDefault();
        setSpaceHeld(true);
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (!hasSelection) return;
        e.preventDefault();
        dispatch({ type: "deleteSelected" });
        return;
      }
      if (e.key === "Escape") {
        dispatch({ type: "select", selection: null });
        if (document.activeElement instanceof SVGElement) (document.activeElement as SVGElement).blur();
        return;
      }
      const step = e.shiftKey ? 10 : 1;
      const arrows: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      if (e.key in arrows) {
        if (onControl || !hasSelection) return;
        e.preventDefault();
        const [dx, dy] = arrows[e.key];
        dispatch({ type: "nudge", dx, dy });
        return;
      }
      if (key === "l" || key === "q" || key === "c") {
        dispatch({ type: "updateSettings", patch: { drawKind: key === "l" ? "line" : key === "q" ? "quad" : "cubic" } });
        return;
      }
      if (key === "g") {
        dispatch({ type: "updateSettings", patch: { snap: !state.settings.snap } });
        return;
      }
      if (e.key === "=" || e.key === "+" || e.key === "-") {
        setView((v) => (v ? zoomAt(v, { x: size.width / 2, y: size.height / 2 }, e.key === "-" ? 1 / 1.25 : 1.25) : v));
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === " ") setSpaceHeld(false);
    };
    const onBlur = () => setSpaceHeld(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [state.settings.snap, size, hasSelection]);

  const zoomBy = (factor: number) =>
    setView((v) => (v ? zoomAt(v, { x: size.width / 2, y: size.height / 2 }, factor) : v));
  const fit = () => {
    const b = computeBounds(model);
    const padded = b && { minX: b.minX - 20, minY: b.minY - 20, maxX: b.maxX + 20, maxY: b.maxY + 20 };
    setView(fitView(padded ?? ARTBOARD, size));
  };

  const anchorCount = useMemo(() => countAnchors(model), [model]);
  const activeView = view ?? { x: 0, y: 0, scale: 1 };

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-h-0 flex-col border-ink-800 lg:border-r">
        <Toolbar
          state={state}
          dispatch={dispatch}
          zoom={activeView.scale}
          onZoomIn={() => zoomBy(1.25)}
          onZoomOut={() => zoomBy(1 / 1.25)}
          onFit={fit}
        />
        <div className="relative h-[62svh] min-h-[320px] bg-ink-950 lg:h-auto lg:flex-1" data-testid="canvas-container">
          <Canvas
            doc={state.history.present}
            settings={state.settings}
            dispatch={dispatch}
            view={activeView}
            size={size}
            onViewChange={onViewChange}
            onSizeChange={onSizeChange}
            spaceHeld={spaceHeld}
            onCursorMove={setCursor}
          />
          {anchorCount === 0 && (
            <p className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-ink-400">
              Click anywhere on the canvas to place the first point.
            </p>
          )}
        </div>
        <footer className="flex h-8 shrink-0 items-center gap-4 border-t border-ink-800 px-4 font-mono text-[11px] text-ink-400">
          <span aria-hidden="true" className="w-28 tabular-nums">
            {cursor ? `${formatNumber(cursor.x, 0)}, ${formatNumber(cursor.y, 0)}` : "—"}
          </span>
          <span>
            {anchorCount} {anchorCount === 1 ? "point" : "points"} · {model.subpaths.length}{" "}
            {model.subpaths.length === 1 ? "subpath" : "subpaths"}
          </span>
          <span className="ml-auto hidden truncate md:inline">
            Click to add · Drag to move · Space-drag or drag empty canvas to pan · Esc ends a path
          </span>
        </footer>
      </div>
      <Sidebar state={state} dispatch={dispatch} selection={selection} />
    </div>
  );
}
