/** A 2D point in canvas (user-space) coordinates. */
export interface Point {
  x: number;
  y: number;
}

/** Every command letter defined by the SVG path grammar, upper (absolute) and lower (relative) case. */
export type CommandLetter =
  | "M" | "m" | "L" | "l" | "H" | "h" | "V" | "v"
  | "C" | "c" | "S" | "s" | "Q" | "q" | "T" | "t"
  | "A" | "a" | "Z" | "z";

/**
 * One command exactly as written in the source, after implicit repeats are expanded
 * (`M 0 0 10 10` becomes an `M` followed by an `L`). Arguments are raw numbers; arc
 * flags are 0 or 1.
 */
export interface RawCommand {
  letter: CommandLetter;
  args: number[];
  /** Character offset of the command (or of its first argument for implicit repeats). */
  index: number;
}

/**
 * The normalized command set the editor works with: absolute coordinates only, with
 * H/V folded into L, S into C and T into Q. Arcs stay arcs so they round-trip intact.
 */
export type AbsCommand =
  | { type: "M"; x: number; y: number }
  | { type: "L"; x: number; y: number }
  | { type: "C"; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { type: "Q"; x1: number; y1: number; x: number; y: number }
  | {
      type: "A";
      rx: number;
      ry: number;
      rotation: number;
      largeArc: boolean;
      sweep: boolean;
      x: number;
      y: number;
    }
  | { type: "Z" };

export interface PathError {
  message: string;
  /** Character offset into the source string where the problem was detected. */
  index: number;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: PathError };
