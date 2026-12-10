"use client";

import { useEffect, useRef, useState, type Dispatch, type PointerEvent as ReactPointerEvent } from "react";
import type { Doc, EditorAction, Settings } from "@/lib/editor/state";
import { ARTBOARD, screenToWorld, viewBoxFor, zoomAt, type Size, type View } from "@/lib/editor/view";
import {
  countAnchors,
  getAnchor,
  handlesForAnchor,
  isMergedClosingAnchor,
  pathDataFromModel,
  type AnchorRef,
  type HandleRef,
  type Point,
} from "@/lib/path";

type Drag =
  | { kind: "anchor"; ref: AnchorRef; offset: Point }
  | { kind: "handle"; ref: HandleRef; offset: Point }
  | { kind: "pan"; start: Point; origin: View }
  | { kind: "pending"; start: Point; origin: View };

/** Pixels the pointer may travel before a click on empty canvas turns into a pan. */
const CLICK_SLOP = 5;

interface CanvasProps {
  doc: Doc;
  settings: Settings;
  dispatch: Dispatch<EditorAction>;
  view: View;
  size: Size;
  onViewChange: (view: View) => void;
  onSizeChange: (size: Size) => void;
  spaceHeld: boolean;
  onCursorMove: (p: Point | null) => void;
}

const sameRef = (a: AnchorRef | null, b: AnchorRef | null) =>
  !!a && !!b && a.subpath === b.subpath && a.index === b.index;

export function Canvas({ doc, settings, dispatch, view, size, onViewChange, onSizeChange, spaceHeld, onCursorMove }: CanvasProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const viewRef = useRef(view);
  const [panning, setPanning] = useState(false);
  const [focused, setFocused] = useState<AnchorRef | null>(null);
  // Focus that arrives from a pointer press should not draw the keyboard focus ring.
  const pointerFocusRef = useRef(false);
  // Whether a point had keyboard focus when it was last removed/replaced (e.g. by Delete).
  const anchorHadFocusRef = useRef(false);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  // Track the canvas size so the viewBox maps 1:1 to CSS pixels at scale 1.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) onSizeChange({ width, height });
    });
    ro.observe(svg);
    return () => ro.disconnect();
  }, [onSizeChange]);

  // Wheel zoom must be a non-passive native listener, or the page scrolls instead.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      const px = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const v = viewRef.current;
      if (e.shiftKey) {
        onViewChange({ ...v, x: v.x + e.deltaY / v.scale, y: v.y + e.deltaX / v.scale });
        return;
      }
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      onViewChange(zoomAt(v, px, Math.exp(-delta * 0.0015)));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [onViewChange]);

  const { model, selection } = doc;

  // Keep keyboard focus on the selected point after keyboard edits (e.g. delete) so
  // the user can keep working without reaching for the mouse.
  const selectionKey = selection ? `${selection.subpath}:${selection.index}` : "";
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !selectionKey) return;
    const active = document.activeElement;
    const inCanvas = active !== null && svg.contains(active);
    const orphaned = (active === null || active === document.body) && anchorHadFocusRef.current;
    if (!inCanvas && !orphaned) return;
    const el = svg.querySelector<SVGGElement>(`[data-anchor="${selectionKey}"]`);
    if (el && el !== active) el.focus({ preventScroll: true });
  }, [selectionKey]);

  const localPoint = (e: { clientX: number; clientY: number }): Point => {
    const rect = svgRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  const worldPoint = (e: { clientX: number; clientY: number }) => screenToWorld(view, localPoint(e));

  const startDrag = (e: ReactPointerEvent, drag: Drag) => {
    dragRef.current = drag;
    svgRef.current?.setPointerCapture(e.pointerId);
  };

  const onBackgroundDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button === 2) return;
    const start = localPoint(e);
    if (e.button === 1 || spaceHeld) {
      e.preventDefault();
      setPanning(true);
      startDrag(e, { kind: "pan", start, origin: view });
    } else {
      startDrag(e, { kind: "pending", start, origin: view });
    }
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const world = worldPoint(e);
    onCursorMove(world);
    const drag = dragRef.current;
    if (!drag) return;
    switch (drag.kind) {
      case "anchor":
        dispatch({ type: "dragAnchor", ref: drag.ref, to: { x: world.x + drag.offset.x, y: world.y + drag.offset.y } });
        break;
      case "handle":
        dispatch({ type: "dragHandle", ref: drag.ref, to: { x: world.x + drag.offset.x, y: world.y + drag.offset.y } });
        break;
      case "pending":
      case "pan": {
        const p = localPoint(e);
        const dx = p.x - drag.start.x;
        const dy = p.y - drag.start.y;
        if (drag.kind === "pending") {
          if (Math.hypot(dx, dy) < CLICK_SLOP) return;
          dragRef.current = { ...drag, kind: "pan" };
          setPanning(true);
        }
        onViewChange({ ...drag.origin, x: drag.origin.x - dx / drag.origin.scale, y: drag.origin.y - dy / drag.origin.scale });
        break;
      }
    }
  };

  const endDrag = (e: ReactPointerEvent<SVGSVGElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    dragRef.current = null;
    setPanning(false);
    if (svgRef.current?.hasPointerCapture(e.pointerId)) svgRef.current.releasePointerCapture(e.pointerId);
    if (!drag) return;
    if (drag.kind === "anchor" || drag.kind === "handle") dispatch({ type: "endGesture" });
    if (drag.kind === "pending" && !cancelled) dispatch({ type: "addPoint", at: worldPoint(e) });
  };

  const onAnchorDown = (e: ReactPointerEvent, ref: AnchorRef) => {
    if (e.button !== 0 || spaceHeld) return;
    e.stopPropagation();
    pointerFocusRef.current = true;
    const p = getAnchor(model, ref)!;
    const w = worldPoint(e);
    dispatch({ type: "select", selection: ref });
    dispatch({ type: "beginGesture" });
    startDrag(e, { kind: "anchor", ref, offset: { x: p.x - w.x, y: p.y - w.y } });
  };

  const onHandleDown = (e: ReactPointerEvent, ref: HandleRef, p: Point) => {
    if (e.button !== 0 || spaceHeld) return;
    e.stopPropagation();
    e.preventDefault();
    const w = worldPoint(e);
    dispatch({ type: "beginGesture" });
    startDrag(e, { kind: "handle", ref, offset: { x: p.x - w.x, y: p.y - w.y } });
  };

  const u = 1 / view.scale; // one screen pixel in world units
  const d = pathDataFromModel(model, 6);
  const grid = settings.gridSize;
  const handles = selection ? handlesForAnchor(model, selection) : [];
  const totalAnchors = countAnchors(model);
  const anchors: { ref: AnchorRef; p: Point; ordinal: number }[] = [];
  model.subpaths.forEach((sp, s) => {
    [sp.start, ...sp.segments.map((seg) => seg.to)].forEach((p, i) => {
      if (!isMergedClosingAnchor(sp, i)) anchors.push({ ref: { subpath: s, index: i }, p, ordinal: anchors.length + 1 });
    });
  });

  const cursor = panning ? "grabbing" : spaceHeld ? "grab" : "crosshair";

  return (
    <svg
      ref={svgRef}
      role="application"
      aria-label="Path canvas. Click to add a point. Points are focusable; use arrow keys to nudge the selected point."
      aria-roledescription="drawing canvas"
      className="block h-full w-full touch-none select-none"
      style={{ cursor }}
      viewBox={size.width > 0 ? viewBoxFor(view, size) : undefined}
      onPointerDown={onBackgroundDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endDrag(e, false)}
      onPointerCancel={(e) => endDrag(e, true)}
      onPointerLeave={() => onCursorMove(null)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <defs>
        <pattern id="grid-minor" width={grid} height={grid} patternUnits="userSpaceOnUse">
          <path d={`M${grid} 0H0V${grid}`} fill="none" stroke="var(--ink-800)" strokeWidth={u} />
        </pattern>
        <pattern id="grid-major" width={grid * 5} height={grid * 5} patternUnits="userSpaceOnUse">
          <rect width={grid * 5} height={grid * 5} fill="url(#grid-minor)" />
          <path d={`M${grid * 5} 0H0V${grid * 5}`} fill="none" stroke="var(--ink-700)" strokeWidth={u} />
        </pattern>
      </defs>

      <rect
        x={ARTBOARD.minX}
        y={ARTBOARD.minY}
        width={ARTBOARD.maxX - ARTBOARD.minX}
        height={ARTBOARD.maxY - ARTBOARD.minY}
        fill="var(--ink-900)"
      />
      <rect
        x={ARTBOARD.minX}
        y={ARTBOARD.minY}
        width={ARTBOARD.maxX - ARTBOARD.minX}
        height={ARTBOARD.maxY - ARTBOARD.minY}
        fill="url(#grid-major)"
        stroke="var(--ink-600)"
        strokeWidth={u}
      />

      {d && (
        <>
          <path
            d={d}
            fill={settings.fillEnabled ? settings.fill : "none"}
            stroke={settings.strokeWidth > 0 ? settings.stroke : "none"}
            strokeWidth={settings.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            data-testid="preview-path"
          />
          {/* Hairline so the geometry stays visible under thick strokes or fills. */}
          <path d={d} fill="none" stroke="var(--accent)" strokeOpacity={0.55} strokeWidth={1} vectorEffect="non-scaling-stroke" pointerEvents="none" />
        </>
      )}

      {handles.map((h) => (
        <g key={`${h.ref.segment}-${h.ref.handle}`}>
          <line
            x1={h.anchor.x}
            y1={h.anchor.y}
            x2={h.point.x}
            y2={h.point.y}
            stroke="var(--accent)"
            strokeOpacity={0.7}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
          <g
            className="cursor-move"
            onPointerDown={(e) => onHandleDown(e, h.ref, h.point)}
            data-testid="handle"
            aria-hidden="true"
          >
            <circle cx={h.point.x} cy={h.point.y} r={12 * u} fill="transparent" />
            <circle cx={h.point.x} cy={h.point.y} r={4 * u} fill="var(--ink-950)" stroke="var(--accent)" strokeWidth={1.5 * u} />
          </g>
        </g>
      ))}

      {anchors.map(({ ref, p, ordinal }) => {
          const { subpath: s, index: i } = ref;
          const isSelected = sameRef(selection, ref);
          const isFocused = sameRef(focused, ref);
          const r = 4.5 * u;
          return (
            <g
              key={`${s}:${i}`}
              data-anchor={`${s}:${i}`}
              tabIndex={0}
              role="button"
              aria-pressed={isSelected}
              aria-label={`Point ${ordinal} of ${totalAnchors}${i === 0 ? ", path start" : ""}, x ${Math.round(p.x)}, y ${Math.round(p.y)}`}
              className="cursor-move outline-none"
              onPointerDown={(e) => onAnchorDown(e, ref)}
              onFocus={() => {
                if (!pointerFocusRef.current) setFocused(ref);
                pointerFocusRef.current = false;
                anchorHadFocusRef.current = true;
                dispatch({ type: "select", selection: ref });
              }}
              onBlur={() => {
                setFocused(null);
                anchorHadFocusRef.current = false;
              }}
            >
              <circle cx={p.x} cy={p.y} r={13 * u} fill="transparent" />
              {isFocused && (
                <circle cx={p.x} cy={p.y} r={10 * u} fill="none" stroke="var(--accent)" strokeWidth={2 * u} strokeDasharray={`${3 * u} ${2 * u}`} />
              )}
              {i === 0 ? (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={r * 1.15}
                  fill={isSelected ? "var(--accent)" : "var(--ink-950)"}
                  stroke={isSelected ? "var(--ink-950)" : "var(--accent)"}
                  strokeWidth={1.5 * u}
                />
              ) : (
                <rect
                  x={p.x - r}
                  y={p.y - r}
                  width={r * 2}
                  height={r * 2}
                  rx={u}
                  fill={isSelected ? "var(--accent)" : "var(--ink-100)"}
                  stroke="var(--ink-950)"
                  strokeWidth={1.5 * u}
                />
              )}
            </g>
          );
        })}
    </svg>
  );
}
