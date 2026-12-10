import type { CommandLetter, ParseResult, RawCommand } from "./types";

/** Number of arguments each command consumes per repetition. */
const ARITY: Record<string, number> = {
  m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0,
};

const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;

const isWsp = (ch: string) => ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f";
const isNumberStart = (ch: string | undefined) =>
  ch !== undefined && ((ch >= "0" && ch <= "9") || ch === "-" || ch === "+" || ch === ".");
const isCommandLetter = (ch: string | undefined): ch is CommandLetter =>
  ch !== undefined && ch.toLowerCase() in ARITY && /[a-z]/i.test(ch);

class PathSyntaxError extends Error {
  constructor(
    message: string,
    readonly index: number,
  ) {
    super(message);
  }
}

function describe(ch: string | undefined): string {
  if (ch === undefined) return "end of input";
  if (isWsp(ch)) return "whitespace";
  return `'${ch}'`;
}

/**
 * Parses SVG path data (the `d` attribute) into a flat list of commands, following the
 * SVG 1.1 / SVG 2 path grammar: compact numbers (`1.5.5`, `-1-2`, `1e-3`), unseparated
 * arc flags (`a1 1 0 0110 10`), optional commas and implicit command repetition.
 *
 * Never throws: malformed input yields `{ ok: false, error }` with a message and the
 * character index where parsing stopped. An empty or whitespace-only string is a valid,
 * empty path.
 */
export function parsePath(d: string): ParseResult<RawCommand[]> {
  try {
    return { ok: true, value: parseOrThrow(d) };
  } catch (err) {
    if (err instanceof PathSyntaxError) {
      return { ok: false, error: { message: err.message, index: err.index } };
    }
    throw err;
  }
}

function parseOrThrow(d: string): RawCommand[] {
  const out: RawCommand[] = [];
  let i = 0;

  const skipWsp = () => {
    while (i < d.length && isWsp(d[i])) i++;
  };

  /** Skips whitespace and at most one comma. Returns true if a comma was consumed. */
  const skipCommaWsp = (): boolean => {
    skipWsp();
    if (d[i] === ",") {
      i++;
      skipWsp();
      return true;
    }
    return false;
  };

  const readNumber = (letter: string): number => {
    NUMBER.lastIndex = i;
    const match = NUMBER.exec(d);
    if (!match) {
      throw new PathSyntaxError(
        `Expected a number for '${letter}' but found ${describe(d[i])} at position ${i}`,
        i,
      );
    }
    i = NUMBER.lastIndex;
    const value = Number(match[0]);
    if (!Number.isFinite(value)) {
      throw new PathSyntaxError(`Number out of range at position ${i - match[0].length}`, i);
    }
    return value;
  };

  const readFlag = (letter: string): number => {
    const ch = d[i];
    if (ch !== "0" && ch !== "1") {
      throw new PathSyntaxError(
        `Arc flag for '${letter}' must be 0 or 1, found ${describe(ch)} at position ${i}`,
        i,
      );
    }
    i++;
    return ch === "1" ? 1 : 0;
  };

  skipWsp();
  if (i >= d.length) return out;

  if (d[i] !== "M" && d[i] !== "m") {
    throw new PathSyntaxError(
      `Path data must start with a moveto ('M' or 'm'), found ${describe(d[i])}`,
      i,
    );
  }

  while (i < d.length) {
    const ch = d[i];
    if (!isCommandLetter(ch)) {
      const message =
        ch === ","
          ? `Unexpected comma at position ${i}`
          : isNumberStart(ch)
            ? `Too many numbers: unexpected ${describe(ch)} at position ${i}`
            : `Unknown command ${describe(ch)} at position ${i}`;
      throw new PathSyntaxError(message, i);
    }
    const letter: CommandLetter = ch;
    const lower = letter.toLowerCase();
    const arity = ARITY[lower];
    let commandIndex = i;
    i++;
    skipWsp();

    if (arity === 0) {
      out.push({ letter, args: [], index: commandIndex });
      if (d[i] === ",") throw new PathSyntaxError(`Unexpected comma at position ${i}`, i);
      continue;
    }

    // A command must be followed by at least one full set of arguments, and may repeat.
    let repeatLetter: CommandLetter = letter;
    let first = true;
    for (;;) {
      const args: number[] = [];
      for (let k = 0; k < arity; k++) {
        if (k > 0) skipCommaWsp();
        args.push(lower === "a" && (k === 3 || k === 4) ? readFlag(letter) : readNumber(letter));
      }
      out.push({ letter: repeatLetter, args, index: commandIndex });

      const sawComma = skipCommaWsp();
      if (i >= d.length) {
        if (sawComma) throw new PathSyntaxError(`Trailing comma at position ${i - 1}`, i - 1);
        break;
      }
      if (!isNumberStart(d[i])) {
        if (sawComma) throw new PathSyntaxError(`Unexpected comma before ${describe(d[i])}`, i);
        break;
      }
      // Implicit repetition. After a moveto, further pairs are linetos.
      if (first && lower === "m") repeatLetter = letter === "M" ? "L" : "l";
      first = false;
      commandIndex = i;
    }
  }

  return out;
}
