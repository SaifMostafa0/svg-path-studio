import { arcToCubics, cubicExtrema, cubicToQuad, distance, lerp, nearlyEqual, quadToCubic, add, sub } from "./geometry";
import type { AbsCommand, Point } from "./types";

/**
 * The editor's document model. A path is a list of subpaths; each subpath has a start
 * point and a list of segments, each ending at an anchor. Anchors are addressed by
 * `(subpath, index)` where index 0 is the start point and index i is `segments[i-1].to`.
 */
export type Segment =
  | { kind: "line"; to: Point }
  | { kind: "quad"; c: Point; to: Point }
  | { kind: "cubic"; c1: Point; c2: Point; to: Point }
  | {
      kind: "arc";
      rx: number;
      ry: number;
      rotation: number;
      largeArc: boolean;
      sweep: boolean;
      to: Point;
    };

export type SegmentKind = Segment["kind"];

export interface Subpath {
  start: Point;
  segments: Segment[];
  closed: boolean;
}

export interface PathModel {
  subpaths: Subpath[];
}

export interface AnchorRef {
  subpath: number;
  index: number;
}

export type HandleName = "c" | "c1" | "c2";

export interface HandleRef {
  subpath: number;
  /** Index into `segments`. */
  segment: number;
  handle: HandleName;
}

export const EMPTY_MODEL: PathModel = { subpaths: [] };

// ---------------------------------------------------------------------------
// Conversion between commands and model
// ---------------------------------------------------------------------------

export function fromCommands(commands: readonly AbsCommand[]): PathModel {
  const subpaths: Subpath[] = [];
  let current: Subpath | null = null;
  for (const cmd of commands) {
    if (cmd.type === "M") {
      current = { start: { x: cmd.x, y: cmd.y }, segments: [], closed: false };
      subpaths.push(current);
      continue;
    }
    if (cmd.type === "Z") {
      if (current) current.closed = true;
      continue;
    }
    if (!current) {
      // Normalized input always starts with M; be defensive anyway.
      current = { start: { x: 0, y: 0 }, segments: [], closed: false };
      subpaths.push(current);
    }
    const to = { x: cmd.x, y: cmd.y };
    switch (cmd.type) {
      case "L":
        current.segments.push({ kind: "line", to });
        break;
      case "Q":
        current.segments.push({ kind: "quad", c: { x: cmd.x1, y: cmd.y1 }, to });
        break;
      case "C":
        current.segments.push({
          kind: "cubic",
          c1: { x: cmd.x1, y: cmd.y1 },
          c2: { x: cmd.x2, y: cmd.y2 },
          to,
        });
        break;
      case "A":
        current.segments.push({
          kind: "arc",
          rx: cmd.rx,
          ry: cmd.ry,
          rotation: cmd.rotation,
          largeArc: cmd.largeArc,
          sweep: cmd.sweep,
          to,
        });
        break;
    }
  }
  return { subpaths };
}

export function toCommands(model: PathModel): AbsCommand[] {
  const out: AbsCommand[] = [];
  for (const sp of model.subpaths) {
    out.push({ type: "M", x: sp.start.x, y: sp.start.y });
    for (const s of sp.segments) {
      switch (s.kind) {
        case "line":
          out.push({ type: "L", x: s.to.x, y: s.to.y });
          break;
        case "quad":
          out.push({ type: "Q", x1: s.c.x, y1: s.c.y, x: s.to.x, y: s.to.y });
          break;
        case "cubic":
          out.push({ type: "C", x1: s.c1.x, y1: s.c1.y, x2: s.c2.x, y2: s.c2.y, x: s.to.x, y: s.to.y });
          break;
        case "arc":
          out.push({
            type: "A",
            rx: s.rx,
            ry: s.ry,
            rotation: s.rotation,
            largeArc: s.largeArc,
            sweep: s.sweep,
            x: s.to.x,
            y: s.to.y,
          });
          break;
      }
    }
    if (sp.closed) out.push({ type: "Z" });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export function anchorCount(sp: Subpath): number {
  return sp.segments.length + 1;
}

export function getAnchor(model: PathModel, ref: AnchorRef): Point | undefined {
  const sp = model.subpaths[ref.subpath];
  if (!sp) return undefined;
  if (ref.index === 0) return sp.start;
  return sp.segments[ref.index - 1]?.to;
}

export function isValidAnchor(model: PathModel, ref: AnchorRef | null): boolean {
  return ref !== null && getAnchor(model, ref) !== undefined;
}

/** Returns `ref` if it still points at an anchor, otherwise the nearest valid one or null. */
export function clampAnchor(model: PathModel, ref: AnchorRef | null): AnchorRef | null {
  if (!ref || model.subpaths.length === 0) return null;
  if (isValidAnchor(model, ref)) return ref;
  const s = Math.min(ref.subpath, model.subpaths.length - 1);
  const last = anchorCount(model.subpaths[s]) - 1;
  return { subpath: s, index: Math.max(0, Math.min(ref.index, last)) };
}

/**
 * In a closed subpath whose last segment ends exactly on the start point, that last
 * anchor is the same visual point as the start. The view hides it and edits move both.
 */
export function isMergedClosingAnchor(sp: Subpath, index: number): boolean {
  return (
    sp.closed &&
    index > 0 &&
    index === sp.segments.length &&
    nearlyEqual(sp.segments[index - 1].to, sp.start)
  );
}

export function getHandle(model: PathModel, ref: HandleRef): Point | undefined {
  const seg = model.subpaths[ref.subpath]?.segments[ref.segment];
  if (!seg) return undefined;
  if (seg.kind === "quad" && ref.handle === "c") return seg.c;
  if (seg.kind === "cubic" && ref.handle === "c1") return seg.c1;
  if (seg.kind === "cubic" && ref.handle === "c2") return seg.c2;
  return undefined;
}

export interface HandleInfo {
  ref: HandleRef;
  point: Point;
  /** The anchor the handle line is drawn to. */
  anchor: Point;
}

/** Control handles attached to an anchor: the incoming segment's and the outgoing segment's. */
export function handlesForAnchor(model: PathModel, ref: AnchorRef): HandleInfo[] {
  const sp = model.subpaths[ref.subpath];
  if (!sp) return [];
  const anchor = getAnchor(model, ref);
  if (!anchor) return [];
  const out: HandleInfo[] = [];

  const incoming = (segIndex: number) => {
    const seg = sp.segments[segIndex];
    if (seg?.kind === "cubic") out.push({ ref: { subpath: ref.subpath, segment: segIndex, handle: "c2" }, point: seg.c2, anchor });
    if (seg?.kind === "quad") out.push({ ref: { subpath: ref.subpath, segment: segIndex, handle: "c" }, point: seg.c, anchor });
  };
  const outgoing = (segIndex: number) => {
    const seg = sp.segments[segIndex];
    if (seg?.kind === "cubic") out.push({ ref: { subpath: ref.subpath, segment: segIndex, handle: "c1" }, point: seg.c1, anchor });
    if (seg?.kind === "quad") out.push({ ref: { subpath: ref.subpath, segment: segIndex, handle: "c" }, point: seg.c, anchor });
  };

  if (ref.index > 0) incoming(ref.index - 1);
  else if (isMergedClosingAnchor(sp, sp.segments.length)) incoming(sp.segments.length - 1);
  outgoing(ref.index);
  return out;
}

/** The point a segment starts from (the previous anchor). */
export function segmentStart(sp: Subpath, segIndex: number): Point {
  return segIndex === 0 ? sp.start : sp.segments[segIndex - 1].to;
}

export function countAnchors(model: PathModel): number {
  return model.subpaths.reduce(
    (n, sp) => n + anchorCount(sp) - (isMergedClosingAnchor(sp, sp.segments.length) ? 1 : 0),
    0,
  );
}

export function hasArcs(model: PathModel): boolean {
  return model.subpaths.some((sp) => sp.segments.some((s) => s.kind === "arc"));
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Tight geometric bounds of the path (curve extrema, not control points). Null if empty. */
export function computeBounds(model: PathModel): Bounds | null {
  const pts: Point[] = [];
  for (const sp of model.subpaths) {
    pts.push(sp.start);
    sp.segments.forEach((seg, i) => {
      const from = segmentStart(sp, i);
      switch (seg.kind) {
        case "line":
          pts.push(seg.to);
          break;
        case "quad": {
          const [c1, c2] = quadToCubic(from, seg.c, seg.to);
          pts.push(...cubicExtrema(from, c1, c2, seg.to));
          break;
        }
        case "cubic":
          pts.push(...cubicExtrema(from, seg.c1, seg.c2, seg.to));
          break;
        case "arc": {
          let p = from;
          for (const [c1, c2, end] of arcToCubics(from, seg, seg.to)) {
            pts.push(...cubicExtrema(p, c1, c2, end));
            p = end;
          }
          pts.push(seg.to);
          break;
        }
      }
    });
  }
  if (pts.length === 0) return null;
  return {
    minX: Math.min(...pts.map((p) => p.x)),
    minY: Math.min(...pts.map((p) => p.y)),
    maxX: Math.max(...pts.map((p) => p.x)),
    maxY: Math.max(...pts.map((p) => p.y)),
  };
}

// ---------------------------------------------------------------------------
// Edits. All functions are pure and return a new model; inputs are never mutated.
// ---------------------------------------------------------------------------

function updateSubpath(model: PathModel, index: number, fn: (sp: Subpath) => Subpath): PathModel {
  return { subpaths: model.subpaths.map((sp, i) => (i === index ? fn(sp) : sp)) };
}

function withTo(seg: Segment, to: Point): Segment {
  return { ...seg, to };
}

/**
 * Moves an anchor to `to`. Cubic handles attached to the anchor travel with it so the
 * curve shape around the point is preserved (as in most vector tools); a quadratic's
 * single control point is shared with the neighbouring anchor, so it stays put.
 */
export function moveAnchor(model: PathModel, ref: AnchorRef, to: Point): PathModel {
  const current = getAnchor(model, ref);
  if (!current) return model;
  const delta = sub(to, current);
  return updateSubpath(model, ref.subpath, (sp) => {
    const segments = sp.segments.slice();
    const shiftIncoming = (i: number) => {
      const seg = segments[i];
      segments[i] =
        seg.kind === "cubic" ? { ...seg, c2: add(seg.c2, delta), to: add(seg.to, delta) } : withTo(seg, add(seg.to, delta));
    };
    const shiftOutgoing = (i: number) => {
      const seg = segments[i];
      if (seg?.kind === "cubic") segments[i] = { ...seg, c1: add(seg.c1, delta) };
    };

    let start = sp.start;
    if (ref.index === 0) {
      start = to;
      if (isMergedClosingAnchor(sp, sp.segments.length)) shiftIncoming(segments.length - 1);
    } else {
      shiftIncoming(ref.index - 1);
      if (isMergedClosingAnchor(sp, ref.index)) start = add(sp.start, delta);
    }
    shiftOutgoing(ref.index);
    return { ...sp, start, segments };
  });
}

export function moveHandle(model: PathModel, ref: HandleRef, to: Point): PathModel {
  if (!getHandle(model, ref)) return model;
  return updateSubpath(model, ref.subpath, (sp) => ({
    ...sp,
    segments: sp.segments.map((seg, i) => (i === ref.segment ? { ...seg, [ref.handle]: to } : seg)),
  }));
}

/** Builds a new segment of `kind` from `from` to `to`, with pleasant default handles. */
export function makeSegment(kind: Exclude<SegmentKind, "arc">, from: Point, to: Point, previous?: Segment, prevFrom?: Point): Segment {
  if (kind === "line") return { kind, to };
  const d = sub(to, from);
  const len = distance(from, to);
  // Unit normal, used to bow new curves so they're visibly curves and easy to grab.
  const normal = len === 0 ? { x: 0, y: 0 } : { x: -d.y / len, y: d.x / len };
  const bow = len * 0.25;
  if (kind === "quad") {
    return { kind, c: add(lerp(from, to, 0.5), { x: normal.x * bow, y: normal.y * bow }), to };
  }
  // Continue smoothly from a previous cubic by mirroring its second handle.
  let c1 = add(lerp(from, to, 1 / 3), { x: normal.x * bow, y: normal.y * bow });
  if (previous?.kind === "cubic" && prevFrom) {
    c1 = sub(from, sub(previous.c2, from));
  }
  const c2 = add(lerp(from, to, 2 / 3), { x: normal.x * bow, y: normal.y * bow });
  return { kind, c1, c2, to };
}

export interface EditResult {
  model: PathModel;
  selection: AnchorRef | null;
}

/**
 * Adds a point. If the selection is in an open subpath the new segment is appended to
 * that subpath; otherwise the last open subpath is extended; otherwise a new subpath is
 * started at `at`. The new anchor becomes the selection.
 */
export function addPoint(
  model: PathModel,
  at: Point,
  kind: Exclude<SegmentKind, "arc">,
  selection: AnchorRef | null,
): EditResult {
  let target = -1;
  if (selection && model.subpaths[selection.subpath] && !model.subpaths[selection.subpath].closed) {
    target = selection.subpath;
  } else if (model.subpaths.length > 0 && !model.subpaths[model.subpaths.length - 1].closed) {
    target = model.subpaths.length - 1;
  }

  if (target === -1) {
    const subpaths = [...model.subpaths, { start: at, segments: [], closed: false }];
    return { model: { subpaths }, selection: { subpath: subpaths.length - 1, index: 0 } };
  }

  const sp = model.subpaths[target];
  const n = sp.segments.length;
  const from = n === 0 ? sp.start : sp.segments[n - 1].to;
  const prev = sp.segments[n - 1];
  const prevFrom = n > 0 ? segmentStart(sp, n - 1) : undefined;
  const seg = makeSegment(kind, from, at, prev, prevFrom);
  const next = updateSubpath(model, target, (s) => ({ ...s, segments: [...s.segments, seg] }));
  return { model: next, selection: { subpath: target, index: n + 1 } };
}

/**
 * Deletes an anchor. Removing the start promotes the next anchor to start; removing an
 * inner anchor joins its neighbours with the outgoing segment; a subpath left with a
 * single point is removed entirely.
 */
export function deleteAnchor(model: PathModel, ref: AnchorRef): EditResult {
  const sp = model.subpaths[ref.subpath];
  if (!sp || !getAnchor(model, ref)) return { model, selection: null };

  let next: Subpath | null;
  if (sp.segments.length === 0) {
    next = null;
  } else if (ref.index === 0) {
    const merged = isMergedClosingAnchor(sp, sp.segments.length);
    let segments = sp.segments.slice(1);
    if (merged && segments.length > 0) {
      // The closing segment ended on the old start; retarget it to the new start.
      const last = segments.length - 1;
      segments = segments.map((s, i) => (i === last ? withTo(s, sp.segments[0].to) : s));
    }
    next = { start: sp.segments[0].to, segments, closed: sp.closed };
  } else {
    const segments = sp.segments.slice();
    if (ref.index === segments.length) {
      segments.pop();
    } else {
      segments.splice(ref.index - 1, 1);
    }
    next = { ...sp, segments };
  }

  if (next && next.segments.length === 0) {
    next = { ...next, closed: false };
  }

  const subpaths = model.subpaths.slice();
  if (next) subpaths[ref.subpath] = next;
  else subpaths.splice(ref.subpath, 1);
  const result: PathModel = { subpaths };

  let selection: AnchorRef | null = null;
  if (subpaths.length > 0) {
    selection = next ? { subpath: ref.subpath, index: Math.max(0, ref.index - 1) } : null;
    selection = clampAnchor(result, selection);
  }
  return { model: result, selection };
}

/**
 * Changes the kind of the segment ending at `segIndex`'s anchor, converting control
 * points as faithfully as possible (quad → cubic is exact; cubic → quad is the best
 * single-quadratic fit; arcs become their cubic approximation's overall shape).
 */
export function setSegmentKind(
  model: PathModel,
  subpathIndex: number,
  segIndex: number,
  kind: Exclude<SegmentKind, "arc">,
): PathModel {
  const sp = model.subpaths[subpathIndex];
  const seg = sp?.segments[segIndex];
  if (!seg || seg.kind === kind) return model;
  const from = segmentStart(sp, segIndex);

  let replacement: Segment[];
  if (kind === "line") {
    replacement = [{ kind: "line", to: seg.to }];
  } else if (seg.kind === "line") {
    replacement = [makeSegment(kind, from, seg.to)];
  } else if (seg.kind === "quad") {
    const [c1, c2] = quadToCubic(from, seg.c, seg.to);
    replacement = [{ kind: "cubic", c1, c2, to: seg.to }];
  } else if (seg.kind === "cubic") {
    replacement = [{ kind: "quad", c: cubicToQuad(from, seg.c1, seg.c2, seg.to), to: seg.to }];
  } else {
    // Arc → cubic(s): convert exactly; arc → quad: go via cubics then approximate.
    const cubics = arcToCubics(from, seg, seg.to);
    if (cubics.length === 0) {
      replacement = [{ kind: "line", to: seg.to }];
    } else if (kind === "cubic") {
      replacement = cubics.map(([c1, c2, to]) => ({ kind: "cubic", c1, c2, to }));
    } else {
      let p = from;
      replacement = cubics.map(([c1, c2, to]) => {
        const q: Segment = { kind: "quad", c: cubicToQuad(p, c1, c2, to), to };
        p = to;
        return q;
      });
    }
  }

  return updateSubpath(model, subpathIndex, (s) => {
    const segments = s.segments.slice();
    segments.splice(segIndex, 1, ...replacement);
    return { ...s, segments };
  });
}

/** Replaces every arc segment in the model with exact-to-the-eye cubic Béziers. */
export function convertArcsToCubics(model: PathModel): PathModel {
  return {
    subpaths: model.subpaths.map((sp) => {
      const segments: Segment[] = [];
      sp.segments.forEach((seg, i) => {
        if (seg.kind !== "arc") {
          segments.push(seg);
          return;
        }
        const from = segmentStart(sp, i);
        const cubics = arcToCubics(from, seg, seg.to);
        if (cubics.length === 0) segments.push({ kind: "line", to: seg.to });
        else for (const [c1, c2, to] of cubics) segments.push({ kind: "cubic", c1, c2, to });
      });
      return { ...sp, segments };
    }),
  };
}

export function setClosed(model: PathModel, subpathIndex: number, closed: boolean): PathModel {
  const sp = model.subpaths[subpathIndex];
  if (!sp || sp.closed === closed || (closed && sp.segments.length === 0)) return model;
  return updateSubpath(model, subpathIndex, (s) => ({ ...s, closed }));
}

/** Applies `fn` to every coordinate in the model (anchors and control points). */
export function mapPoints(model: PathModel, fn: (p: Point) => Point): PathModel {
  return {
    subpaths: model.subpaths.map((sp) => ({
      ...sp,
      start: fn(sp.start),
      segments: sp.segments.map((seg): Segment => {
        switch (seg.kind) {
          case "line":
            return { ...seg, to: fn(seg.to) };
          case "quad":
            return { ...seg, c: fn(seg.c), to: fn(seg.to) };
          case "cubic":
            return { ...seg, c1: fn(seg.c1), c2: fn(seg.c2), to: fn(seg.to) };
          case "arc":
            return { ...seg, to: fn(seg.to) };
        }
      }),
    })),
  };
}
