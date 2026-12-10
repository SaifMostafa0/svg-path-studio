"use client";

import { useEffect, useId, useRef, useState, type Dispatch } from "react";
import { displayedPathData, type DrawKind, type EditorAction, type EditorState } from "@/lib/editor/state";
import { EXAMPLES } from "@/lib/path/examples";
import {
  buildSvgMarkup,
  computeBounds,
  formatNumber,
  getAnchor,
  hasArcs,
  pathDataFromModel,
  type AnchorRef,
} from "@/lib/path";
import { CopyIcon, CubicIcon, DownloadIcon, LineIcon, QuadIcon } from "./icons";
import { Button, Section, Segmented, Switch } from "./ui";

const KIND_OPTIONS = [
  { value: "line" as const, label: "Line", icon: <LineIcon /> },
  { value: "quad" as const, label: "Quad", icon: <QuadIcon /> },
  { value: "cubic" as const, label: "Cubic", icon: <CubicIcon /> },
];

const fieldClass =
  "h-8 w-full rounded-md border border-ink-700 bg-ink-900 px-2 font-mono text-[13px] tabular-nums text-ink-100 hover:border-ink-600 focus:border-accent focus:outline-none";

function NumberField({ label, value, onCommit }: { label: string; value: number; onCommit: (v: number) => void }) {
  const id = useId();
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? formatNumber(value, 2);
  const commit = () => {
    if (text === null) return;
    const v = Number(text);
    if (text.trim() !== "" && Number.isFinite(v)) onCommit(v);
    setText(null);
  };
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="w-3 font-mono text-xs text-ink-400">
        {label}
      </label>
      <input
        id={id}
        inputMode="decimal"
        className={fieldClass}
        value={shown}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") setText(null);
        }}
      />
    </div>
  );
}

function SelectedPoint({ state, dispatch, selection }: { state: EditorState; dispatch: Dispatch<EditorAction>; selection: AnchorRef }) {
  const { model } = state.history.present;
  const p = getAnchor(model, selection);
  const sp = model.subpaths[selection.subpath];
  if (!p || !sp) return null;
  const incoming = selection.index > 0 ? sp.segments[selection.index - 1] : null;
  const kind: DrawKind | null = incoming && incoming.kind !== "arc" ? incoming.kind : null;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <NumberField label="X" value={p.x} onCommit={(x) => dispatch({ type: "setAnchor", ref: selection, to: { x, y: p.y } })} />
        <NumberField label="Y" value={p.y} onCommit={(y) => dispatch({ type: "setAnchor", ref: selection, to: { x: p.x, y } })} />
      </div>
      <div>
        <p className="mb-1.5 text-xs text-ink-400">
          {incoming ? "Segment into this point" : "Start of the path: no incoming segment"}
          {incoming?.kind === "arc" && " · currently an arc"}
        </p>
        <Segmented
          label="Segment into this point"
          value={kind}
          options={KIND_OPTIONS}
          disabled={!incoming}
          onChange={(k) => dispatch({ type: "setSegmentKind", kind: k })}
        />
      </div>
      <Switch
        label="Closed path"
        description={sp.segments.length === 0 ? "Add another point first" : "Join the last point back to the start"}
        checked={sp.closed}
        onChange={(closed) => dispatch({ type: "setClosed", subpath: selection.subpath, closed })}
      />
    </div>
  );
}

export function Sidebar({
  state,
  dispatch,
  selection,
}: {
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
  selection: AnchorRef | null;
}) {
  const { settings } = state;
  const { model } = state.history.present;
  const text = displayedPathData(state);
  const error = state.draftError;
  const [status, setStatus] = useState("");
  const statusTimer = useRef<number | undefined>(undefined);
  const textareaId = useId();
  const errorId = useId();
  const precisionId = useId();
  const strokeWidthId = useId();

  useEffect(() => () => window.clearTimeout(statusTimer.current), []);

  const announce = (message: string) => {
    setStatus(message);
    window.clearTimeout(statusTimer.current);
    statusTimer.current = window.setTimeout(() => setStatus(""), 2400);
  };

  const exportD = () => pathDataFromModel(model, settings.precision);
  const svgMarkup = () =>
    buildSvgMarkup(
      exportD(),
      computeBounds(model),
      { stroke: settings.stroke, strokeWidth: settings.strokeWidth, fill: settings.fillEnabled ? settings.fill : null },
      settings.precision,
    );

  const copy = async (value: string, what: string) => {
    try {
      await navigator.clipboard.writeText(value);
      announce(`Copied ${what} to the clipboard`);
    } catch {
      announce("Copy failed. Select the text and copy it manually.");
    }
  };

  const download = () => {
    const blob = new Blob([svgMarkup()], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "path.svg";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce("Downloaded path.svg");
  };

  const arcs = hasArcs(model);
  const empty = model.subpaths.length === 0;

  return (
    <aside aria-label="Inspector" className="min-h-0 overflow-y-auto border-t border-ink-800 bg-ink-850/40 lg:border-t-0">
      <Section title="Selected point">
        {selection ? (
          <SelectedPoint state={state} dispatch={dispatch} selection={selection} />
        ) : (
          <p className="text-[13px] leading-relaxed text-ink-400">
            Select a point to edit its position and segment type. Points are keyboard focusable: Tab through them and nudge with
            the arrow keys (hold Shift for 10px).
          </p>
        )}
      </Section>

      <Section
        title="Path data"
        aside={
          <label htmlFor={precisionId} className="flex items-center gap-2 text-xs text-ink-400">
            Precision
            <select
              id={precisionId}
              className="h-7 rounded-md border border-ink-700 bg-ink-900 px-1.5 font-mono text-xs text-ink-100 focus:border-accent focus:outline-none"
              value={settings.precision}
              onChange={(e) => dispatch({ type: "updateSettings", patch: { precision: Number(e.target.value) } })}
            >
              {[0, 1, 2, 3, 4].map((p) => (
                <option key={p} value={p}>
                  {p === 0 ? "0 (integers)" : `${p} dp`}
                </option>
              ))}
            </select>
          </label>
        }
      >
        <label htmlFor={textareaId} className="sr-only">
          SVG path data (the d attribute). Edit or paste to update the canvas.
        </label>
        <textarea
          id={textareaId}
          data-testid="path-data"
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
          rows={7}
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          placeholder="Paste path data such as M10 10 C 20 20, 40 20, 50 10 — or a whole <svg>"
          className={`block w-full resize-y rounded-lg border bg-ink-900 p-3 font-mono text-[12.5px] leading-relaxed text-ink-100 placeholder:text-ink-400 focus:outline-none ${
            error ? "border-danger focus:border-danger" : "border-ink-700 focus:border-accent"
          }`}
          value={text}
          onChange={(e) => dispatch({ type: "editText", text: e.target.value })}
          onBlur={() => dispatch({ type: "blurText" })}
        />
        <div className="mt-2 min-h-5 text-xs">
          {error ? (
            <p id={errorId} role="alert" className="text-danger">
              {error.message}. The canvas shows the last valid path.
            </p>
          ) : (
            <p className="text-ink-400">Edits here redraw the canvas as you type. Pasting SVG markup imports its paths.</p>
          )}
        </div>
        {arcs && (
          <div className="mt-3 rounded-lg border border-ink-700 bg-ink-900 p-3 text-xs leading-relaxed text-ink-300">
            <p>
              This path contains elliptical arcs (<code className="font-mono text-ink-100">A</code>). Their end points can be
              moved and their radii and flags are kept, but arcs have no draggable handles.
            </p>
            <Button className="mt-2" onClick={() => dispatch({ type: "convertArcs" })}>
              Convert arcs to curves
            </Button>
          </div>
        )}
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Button disabled={empty} onClick={() => copy(exportD(), "path data")}>
            <CopyIcon /> d
          </Button>
          <Button disabled={empty} onClick={() => copy(svgMarkup(), "SVG markup")}>
            <CopyIcon /> SVG
          </Button>
          <Button variant="primary" disabled={empty} onClick={download}>
            <DownloadIcon /> .svg
          </Button>
        </div>
        <p role="status" className="mt-2 min-h-4 text-xs text-accent">
          {status}
        </p>
      </Section>

      <Section title="Appearance">
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-[13px] text-ink-100">
              <input
                type="color"
                aria-label="Stroke colour"
                value={settings.stroke}
                onChange={(e) => dispatch({ type: "updateSettings", patch: { stroke: e.target.value } })}
                className="size-7 cursor-pointer rounded border border-ink-700 bg-transparent"
              />
              Stroke
            </label>
            <input
              id={strokeWidthId}
              type="range"
              min={0}
              max={24}
              step={0.5}
              aria-label="Stroke width"
              value={settings.strokeWidth}
              onChange={(e) => dispatch({ type: "updateSettings", patch: { strokeWidth: Number(e.target.value) } })}
              className="flex-1 accent-[var(--accent)]"
            />
            <output htmlFor={strokeWidthId} className="w-10 text-right font-mono text-xs tabular-nums text-ink-300">
              {settings.strokeWidth}px
            </output>
          </div>
          <div className="flex items-center gap-3">
            <input
              type="color"
              aria-label="Fill colour"
              value={settings.fill}
              disabled={!settings.fillEnabled}
              onChange={(e) => dispatch({ type: "updateSettings", patch: { fill: e.target.value } })}
              className="size-7 cursor-pointer rounded border border-ink-700 bg-transparent disabled:opacity-40"
            />
            <div className="flex-1">
              <Switch
                label="Fill"
                checked={settings.fillEnabled}
                onChange={(fillEnabled) => dispatch({ type: "updateSettings", patch: { fillEnabled } })}
              />
            </div>
          </div>
        </div>
      </Section>

      <Section title="Examples">
        <ul className="space-y-1">
          {EXAMPLES.map((ex) => (
            <li key={ex.id}>
              <button
                type="button"
                onClick={() => dispatch({ type: "load", d: ex.d })}
                className="w-full rounded-md px-2 py-1.5 text-left transition-colors hover:bg-ink-800"
              >
                <span className="block text-[13px] text-ink-100">{ex.name}</span>
                <span className="block text-xs text-ink-400">{ex.description}</span>
              </button>
            </li>
          ))}
        </ul>
        <Button variant="ghost" className="mt-2 -ml-1" disabled={empty} onClick={() => dispatch({ type: "clear" })}>
          Clear canvas
        </Button>
      </Section>
    </aside>
  );
}
