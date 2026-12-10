import type { Bounds, Point } from "../path";

/** Viewport state: the world point at the top-left of the canvas and pixels per unit. */
export interface View {
  x: number;
  y: number;
  scale: number;
}

export interface Size {
  width: number;
  height: number;
}

export const ARTBOARD: Bounds = { minX: 0, minY: 0, maxX: 800, maxY: 600 };
export const MIN_SCALE = 0.1;
export const MAX_SCALE = 16;

export const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

/** Converts a position in canvas pixels (relative to the canvas's top-left) to world units. */
export function screenToWorld(view: View, px: Point): Point {
  return { x: view.x + px.x / view.scale, y: view.y + px.y / view.scale };
}

/** Zooms by `factor` while keeping the world point under `px` fixed on screen. */
export function zoomAt(view: View, px: Point, factor: number): View {
  const scale = clampScale(view.scale * factor);
  const anchor = screenToWorld(view, px);
  return { scale, x: anchor.x - px.x / scale, y: anchor.y - px.y / scale };
}

/** A view that centres `bounds` in a canvas of `size`, with `padding` pixels around it. */
export function fitView(bounds: Bounds, size: Size, padding = Math.min(48, size.width * 0.05)): View {
  const w = Math.max(bounds.maxX - bounds.minX, 1);
  const h = Math.max(bounds.maxY - bounds.minY, 1);
  const availW = Math.max(size.width - padding * 2, 1);
  const availH = Math.max(size.height - padding * 2, 1);
  const scale = clampScale(Math.min(availW / w, availH / h));
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  return { scale, x: cx - size.width / 2 / scale, y: cy - size.height / 2 / scale };
}

export function viewBoxFor(view: View, size: Size): string {
  return `${view.x} ${view.y} ${size.width / view.scale} ${size.height / view.scale}`;
}
