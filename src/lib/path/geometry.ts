import type { Point } from "./types";

export const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Point, k: number): Point => ({ x: a.x * k, y: a.y * k });
export const lerp = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const nearlyEqual = (a: Point, b: Point, eps = 1e-6) =>
  Math.abs(a.x - b.x) <= eps && Math.abs(a.y - b.y) <= eps;

/** Rounds a point to the nearest multiple of `grid` on both axes. */
export function snapPoint(p: Point, grid: number): Point {
  if (grid <= 0) return p;
  return { x: Math.round(p.x / grid) * grid, y: Math.round(p.y / grid) * grid };
}

export interface ArcParams {
  rx: number;
  ry: number;
  rotation: number;
  largeArc: boolean;
  sweep: boolean;
}

/**
 * Converts an elliptical arc (endpoint parameterization, as in path data) to one or more
 * cubic Bézier segments, each spanning at most 90°. Implements the endpoint → center
 * conversion from SVG 1.1 Implementation Notes F.6.5, including radius scaling (F.6.6).
 * Returns `[c1, c2, end]` triples. Degenerate arcs (zero radius) become a straight cubic.
 */
export function arcToCubics(from: Point, arc: ArcParams, to: Point): [Point, Point, Point][] {
  if (nearlyEqual(from, to)) return [];
  let rx = Math.abs(arc.rx);
  let ry = Math.abs(arc.ry);
  if (rx === 0 || ry === 0) {
    return [[lerp(from, to, 1 / 3), lerp(from, to, 2 / 3), to]];
  }

  const phi = (arc.rotation * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);

  // Step 1: compute (x1', y1').
  const dx = (from.x - to.x) / 2;
  const dy = (from.y - to.y) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;

  // Ensure radii are large enough.
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }

  // Step 2: compute (cx', cy').
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let coef = Math.sqrt(Math.max(0, num / den));
  if (arc.largeArc === arc.sweep) coef = -coef;
  const cxp = (coef * rx * y1p) / ry;
  const cyp = (-coef * ry * x1p) / rx;

  // Step 3: compute (cx, cy).
  const cx = cos * cxp - sin * cyp + (from.x + to.x) / 2;
  const cy = sin * cxp + cos * cyp + (from.y + to.y) / 2;

  // Step 4: start angle and sweep.
  const angle = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const theta1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let delta = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!arc.sweep && delta > 0) delta -= 2 * Math.PI;
  if (arc.sweep && delta < 0) delta += 2 * Math.PI;

  const segments = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2) - 1e-9));
  const step = delta / segments;
  const k = (4 / 3) * Math.tan(step / 4);

  const pointAt = (t: number): Point => {
    const x = rx * Math.cos(t);
    const y = ry * Math.sin(t);
    return { x: cx + cos * x - sin * y, y: cy + sin * x + cos * y };
  };
  const derivAt = (t: number): Point => {
    const x = -rx * Math.sin(t);
    const y = ry * Math.cos(t);
    return { x: cos * x - sin * y, y: sin * x + cos * y };
  };

  const out: [Point, Point, Point][] = [];
  let t = theta1;
  for (let i = 0; i < segments; i++) {
    const t2 = t + step;
    const p0 = pointAt(t);
    const p3 = i === segments - 1 ? to : pointAt(t2);
    out.push([add(p0, scale(derivAt(t), k)), sub(p3, scale(derivAt(t2), k)), p3]);
    t = t2;
  }
  return out;
}

/** Roots of a·t² + b·t + c = 0 that lie strictly inside (0, 1). */
function unitRoots(a: number, b: number, c: number): number[] {
  const inside = (t: number) => t > 0 && t < 1;
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) < 1e-12) return [];
    const t = -c / b;
    return inside(t) ? [t] : [];
  }
  const disc = b * b - 4 * a * c;
  if (disc < 0) return [];
  const sq = Math.sqrt(disc);
  return [(-b + sq) / (2 * a), (-b - sq) / (2 * a)].filter(inside);
}

/** Axis extrema (plus endpoints) of a cubic Bézier, for tight bounding boxes. */
export function cubicExtrema(p0: Point, p1: Point, p2: Point, p3: Point): Point[] {
  const ts: number[] = [];
  for (const axis of ["x", "y"] as const) {
    const a = -p0[axis] + 3 * p1[axis] - 3 * p2[axis] + p3[axis];
    const b = 2 * (p0[axis] - 2 * p1[axis] + p2[axis]);
    const c = p1[axis] - p0[axis];
    ts.push(...unitRoots(3 * a, b, c));
  }
  const at = (t: number): Point => {
    const mt = 1 - t;
    const w0 = mt * mt * mt;
    const w1 = 3 * mt * mt * t;
    const w2 = 3 * mt * t * t;
    const w3 = t * t * t;
    return {
      x: w0 * p0.x + w1 * p1.x + w2 * p2.x + w3 * p3.x,
      y: w0 * p0.y + w1 * p1.y + w2 * p2.y + w3 * p3.y,
    };
  };
  return [p0, p3, ...ts.map(at)];
}

/** Degree elevation: the exact cubic control points of a quadratic Bézier. */
export function quadToCubic(p0: Point, c: Point, p1: Point): [Point, Point] {
  return [lerp(p0, c, 2 / 3), lerp(p1, c, 2 / 3)];
}

/** Best single-quadratic approximation of a cubic (exact when the cubic is a raised quadratic). */
export function cubicToQuad(p0: Point, c1: Point, c2: Point, p1: Point): Point {
  return {
    x: (3 * (c1.x + c2.x) - p0.x - p1.x) / 4,
    y: (3 * (c1.y + c2.y) - p0.y - p1.y) / 4,
  };
}
