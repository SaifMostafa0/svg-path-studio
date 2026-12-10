import type { AbsCommand, Point, RawCommand } from "./types";

/**
 * Converts parsed commands into the absolute, reduced command set:
 * relative → absolute, H/V → L, S → C and T → Q (with control-point reflection).
 *
 * Reflection rules follow the spec: `S` mirrors the previous control point only when the
 * previous command was C or S (otherwise the first control point is the current point);
 * `T` likewise only after Q or T. A drawing command that directly follows `Z` starts a
 * new subpath at the closed subpath's start, so an explicit `M` is inserted there.
 */
export function toAbsolute(commands: readonly RawCommand[]): AbsCommand[] {
  const out: AbsCommand[] = [];
  let cur: Point = { x: 0, y: 0 };
  let start: Point = { x: 0, y: 0 };
  let lastCubic: Point | null = null; // second control point of the previous C/S
  let lastQuad: Point | null = null; // control point of the previous Q/T
  let afterClose = false;

  for (const { letter, args } of commands) {
    const rel = letter === letter.toLowerCase();
    const type = letter.toUpperCase();
    const ox = rel ? cur.x : 0;
    const oy = rel ? cur.y : 0;
    let nextCubic: Point | null = null;
    let nextQuad: Point | null = null;

    if (afterClose && type !== "M" && type !== "Z") {
      out.push({ type: "M", x: start.x, y: start.y });
    }
    afterClose = false;

    switch (type) {
      case "M": {
        cur = { x: args[0] + ox, y: args[1] + oy };
        start = cur;
        out.push({ type: "M", ...cur });
        break;
      }
      case "L": {
        cur = { x: args[0] + ox, y: args[1] + oy };
        out.push({ type: "L", ...cur });
        break;
      }
      case "H": {
        cur = { x: args[0] + ox, y: cur.y };
        out.push({ type: "L", ...cur });
        break;
      }
      case "V": {
        cur = { x: cur.x, y: args[0] + oy };
        out.push({ type: "L", ...cur });
        break;
      }
      case "C": {
        const c = {
          type: "C" as const,
          x1: args[0] + ox, y1: args[1] + oy,
          x2: args[2] + ox, y2: args[3] + oy,
          x: args[4] + ox, y: args[5] + oy,
        };
        out.push(c);
        nextCubic = { x: c.x2, y: c.y2 };
        cur = { x: c.x, y: c.y };
        break;
      }
      case "S": {
        const c1: Point = lastCubic ? { x: 2 * cur.x - lastCubic.x, y: 2 * cur.y - lastCubic.y } : cur;
        const c = {
          type: "C" as const,
          x1: c1.x, y1: c1.y,
          x2: args[0] + ox, y2: args[1] + oy,
          x: args[2] + ox, y: args[3] + oy,
        };
        out.push(c);
        nextCubic = { x: c.x2, y: c.y2 };
        cur = { x: c.x, y: c.y };
        break;
      }
      case "Q": {
        const q = {
          type: "Q" as const,
          x1: args[0] + ox, y1: args[1] + oy,
          x: args[2] + ox, y: args[3] + oy,
        };
        out.push(q);
        nextQuad = { x: q.x1, y: q.y1 };
        cur = { x: q.x, y: q.y };
        break;
      }
      case "T": {
        const c: Point = lastQuad ? { x: 2 * cur.x - lastQuad.x, y: 2 * cur.y - lastQuad.y } : cur;
        const q = { type: "Q" as const, x1: c.x, y1: c.y, x: args[0] + ox, y: args[1] + oy };
        out.push(q);
        nextQuad = c;
        cur = { x: q.x, y: q.y };
        break;
      }
      case "A": {
        const a = {
          type: "A" as const,
          rx: Math.abs(args[0]),
          ry: Math.abs(args[1]),
          rotation: args[2],
          largeArc: args[3] !== 0,
          sweep: args[4] !== 0,
          x: args[5] + ox,
          y: args[6] + oy,
        };
        out.push(a);
        cur = { x: a.x, y: a.y };
        break;
      }
      case "Z": {
        out.push({ type: "Z" });
        cur = start;
        afterClose = true;
        break;
      }
    }

    lastCubic = nextCubic;
    lastQuad = nextQuad;
  }

  return out;
}
