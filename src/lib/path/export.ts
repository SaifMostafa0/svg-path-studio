import { formatNumber } from "./serialize";
import type { Bounds } from "./model";

export interface SvgStyle {
  stroke: string;
  strokeWidth: number;
  /** `null` for no fill. */
  fill: string | null;
}

const escapeAttr = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Builds a standalone SVG document for the path. The viewBox hugs the path's bounds,
 * padded by the stroke width so strokes aren't clipped.
 */
export function buildSvgMarkup(d: string, bounds: Bounds | null, style: SvgStyle, precision = 2): string {
  const pad = Math.max(1, style.strokeWidth);
  const b = bounds ?? { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  const n = (v: number) => formatNumber(v, precision);
  const x = Math.floor(b.minX - pad);
  const y = Math.floor(b.minY - pad);
  const w = Math.ceil(b.maxX + pad) - x;
  const h = Math.ceil(b.maxY + pad) - y;
  const attrs = [
    `d="${escapeAttr(d)}"`,
    `fill="${escapeAttr(style.fill ?? "none")}"`,
    style.strokeWidth > 0 ? `stroke="${escapeAttr(style.stroke)}"` : `stroke="none"`,
    style.strokeWidth > 0 ? `stroke-width="${n(style.strokeWidth)}"` : null,
    style.strokeWidth > 0 ? `stroke-linecap="round" stroke-linejoin="round"` : null,
  ].filter(Boolean);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}">`,
    `  <path ${attrs.join(" ")}/>`,
    `</svg>`,
    "",
  ].join("\n");
}
