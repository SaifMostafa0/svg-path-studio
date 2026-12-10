import type { AbsCommand } from "./types";

export interface SerializeOptions {
  /** Maximum number of decimal places. Trailing zeros are always trimmed. */
  precision?: number;
}

export const DEFAULT_PRECISION = 2;

/**
 * Rounds half away from zero in decimal, not binary: `toFixed` alone turns 1.98765 into
 * 1.9876 because the double is really 1.98764999…. Shifting the exponent through the
 * string form sidesteps that.
 */
function roundDecimal(value: number, digits: number): number {
  const abs = Math.abs(value);
  const text = String(abs);
  if (text.includes("e")) return value; // tiny or huge: toFixed handles these fine
  const shifted = Math.round(Number(`${text}e${digits}`));
  const rounded = Math.sign(value) * Number(`${shifted}e-${digits}`);
  return Number.isFinite(rounded) ? rounded : value;
}

/**
 * Formats a number for path output: rounded to `precision` decimals, no exponent
 * notation, no trailing zeros, and never `-0`. Throws on NaN/Infinity because a
 * non-finite coordinate always indicates a bug upstream.
 */
export function formatNumber(value: number, precision = DEFAULT_PRECISION): string {
  if (!Number.isFinite(value)) {
    throw new RangeError(`Cannot serialize non-finite number: ${value}`);
  }
  const digits = Math.max(0, Math.min(10, Math.floor(precision)));
  let text = roundDecimal(value, digits).toFixed(digits);
  if (text.includes(".")) text = text.replace(/\.?0+$/, "");
  if (text === "-0") text = "0";
  return text;
}

/** Serializes absolute commands into a readable `d` string, e.g. `M10 20 C… Z`. */
export function serializePath(commands: readonly AbsCommand[], options: SerializeOptions = {}): string {
  const p = options.precision ?? DEFAULT_PRECISION;
  const n = (v: number) => formatNumber(v, p);
  return commands
    .map((c) => {
      switch (c.type) {
        case "M":
        case "L":
          return `${c.type}${n(c.x)} ${n(c.y)}`;
        case "C":
          return `C${n(c.x1)} ${n(c.y1)} ${n(c.x2)} ${n(c.y2)} ${n(c.x)} ${n(c.y)}`;
        case "Q":
          return `Q${n(c.x1)} ${n(c.y1)} ${n(c.x)} ${n(c.y)}`;
        case "A":
          return `A${n(c.rx)} ${n(c.ry)} ${n(c.rotation)} ${c.largeArc ? 1 : 0} ${c.sweep ? 1 : 0} ${n(c.x)} ${n(c.y)}`;
        case "Z":
          return "Z";
      }
    })
    .join(" ");
}
