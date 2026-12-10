"use client";

import type { Dispatch } from "react";
import { selectCanRedo, selectCanUndo, type DrawKind, type EditorAction, type EditorState } from "@/lib/editor/state";
import { CubicIcon, FitIcon, LineIcon, MagnetIcon, MinusIcon, PlusIcon, QuadIcon, RedoIcon, TrashIcon, UndoIcon } from "./icons";
import { IconButton } from "./ui";

const DRAW_KINDS: { value: DrawKind; label: string; key: string; Icon: typeof LineIcon }[] = [
  { value: "line", label: "Line", key: "L", Icon: LineIcon },
  { value: "quad", label: "Quadratic", key: "Q", Icon: QuadIcon },
  { value: "cubic", label: "Cubic", key: "C", Icon: CubicIcon },
];

const Divider = () => <span aria-hidden="true" className="mx-1 h-5 w-px bg-ink-700" />;

export function Toolbar({
  state,
  dispatch,
  zoom,
  onZoomIn,
  onZoomOut,
  onFit,
}: {
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
}) {
  const { settings } = state;
  const hasSelection = state.history.present.selection !== null;

  return (
    <div
      role="toolbar"
      aria-label="Editor tools"
      className="flex h-12 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-ink-800 px-2"
    >
      <span className="sr-only" id="draw-kind-label">
        Segment type for new points
      </span>
      <div role="group" aria-labelledby="draw-kind-label" className="flex items-center gap-0.5">
        {DRAW_KINDS.map(({ value, label, key, Icon }) => (
          <IconButton
            key={value}
            label={`Draw ${label.toLowerCase()} segments`}
            shortcut={key}
            active={settings.drawKind === value}
            onClick={() => dispatch({ type: "updateSettings", patch: { drawKind: value } })}
          >
            <Icon />
            <span className="hidden text-xs sm:inline">{label}</span>
          </IconButton>
        ))}
      </div>
      <Divider />
      <IconButton label="Undo" shortcut="Ctrl+Z" disabled={!selectCanUndo(state)} onClick={() => dispatch({ type: "undo" })}>
        <UndoIcon />
      </IconButton>
      <IconButton label="Redo" shortcut="Ctrl+Shift+Z" disabled={!selectCanRedo(state)} onClick={() => dispatch({ type: "redo" })}>
        <RedoIcon />
      </IconButton>
      <IconButton label="Delete point" shortcut="Delete" disabled={!hasSelection} onClick={() => dispatch({ type: "deleteSelected" })}>
        <TrashIcon />
      </IconButton>
      <Divider />
      <IconButton
        label="Snap to grid"
        shortcut="G"
        active={settings.snap}
        onClick={() => dispatch({ type: "updateSettings", patch: { snap: !settings.snap } })}
      >
        <MagnetIcon />
        <span className="hidden text-xs sm:inline">Snap</span>
      </IconButton>
      <div className="ml-auto flex items-center gap-0.5">
        <IconButton label="Zoom out" shortcut="-" onClick={onZoomOut}>
          <MinusIcon />
        </IconButton>
        <output aria-live="polite" aria-label="Zoom level" className="hidden w-12 text-center font-mono sm:block text-xs tabular-nums text-ink-300">
          {Math.round(zoom * 100)}%
        </output>
        <IconButton label="Zoom in" shortcut="+" onClick={onZoomIn}>
          <PlusIcon />
        </IconButton>
        <IconButton label="Fit path to view" onClick={onFit}>
          <FitIcon />
        </IconButton>
      </div>
    </div>
  );
}
