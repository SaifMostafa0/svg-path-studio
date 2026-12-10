import { describe, expect, it } from "vitest";
import { parsePath } from "./parse";
import type { RawCommand } from "./types";

const ok = (d: string): Pick<RawCommand, "letter" | "args">[] => {
  const r = parsePath(d);
  if (!r.ok) throw new Error(`expected ok, got: ${r.error.message}`);
  return r.value.map(({ letter, args }) => ({ letter, args }));
};
const err = (d: string) => {
  const r = parsePath(d);
  if (r.ok) throw new Error(`expected error for ${JSON.stringify(d)}`);
  return r.error;
};

describe("parsePath", () => {
  it("accepts empty and whitespace-only input as an empty path", () => {
    expect(ok("")).toEqual([]);
    expect(ok("  \n\t ")).toEqual([]);
  });

  it("parses every command letter in both cases", () => {
    const d = "M0 0 m1 1 L2 2 l3 3 H4 h5 V6 v7 C1 2 3 4 5 6 c1 2 3 4 5 6 S1 2 3 4 s1 2 3 4 Q1 2 3 4 q1 2 3 4 T1 2 t3 4 A5 5 0 1 0 9 9 a5 5 0 0 1 9 9 Z z";
    expect(ok(d).map((c) => c.letter).join("")).toBe("MmLlHhVvCcSsQqTtAaZz");
  });

  it("handles compact number syntax", () => {
    expect(ok("M1.5.5")).toEqual([{ letter: "M", args: [1.5, 0.5] }]);
    expect(ok("M-1-2")).toEqual([{ letter: "M", args: [-1, -2] }]);
    expect(ok("M.5.5")).toEqual([{ letter: "M", args: [0.5, 0.5] }]);
    expect(ok("M1e-3 2E2")).toEqual([{ letter: "M", args: [0.001, 200] }]);
    expect(ok("M+3 -.25")).toEqual([{ letter: "M", args: [3, -0.25] }]);
    expect(ok("M1. 2.")).toEqual([{ letter: "M", args: [1, 2] }]);
  });

  it("accepts commas and arbitrary whitespace between arguments", () => {
    expect(ok("M 10,20 L\n30 , 40")).toEqual([
      { letter: "M", args: [10, 20] },
      { letter: "L", args: [30, 40] },
    ]);
    expect(ok("M10,20,30,40")).toEqual([
      { letter: "M", args: [10, 20] },
      { letter: "L", args: [30, 40] },
    ]);
  });

  it("expands implicit repeats, turning extra moveto pairs into linetos", () => {
    expect(ok("M0 0 10 10 20 0")).toEqual([
      { letter: "M", args: [0, 0] },
      { letter: "L", args: [10, 10] },
      { letter: "L", args: [20, 0] },
    ]);
    expect(ok("m0 0 10 10").map((c) => c.letter)).toEqual(["m", "l"]);
    expect(ok("L0 0 1 1".replace("L", "M0 0L")).map((c) => c.letter)).toEqual(["M", "L", "L"]);
    expect(ok("M0 0c1 1 2 2 3 3 4 4 5 5 6 6").map((c) => c.letter)).toEqual(["M", "c", "c"]);
  });

  it("parses arc flags written without separators", () => {
    expect(ok("M0 0a1 1 0 0110 10")).toEqual([
      { letter: "M", args: [0, 0] },
      { letter: "a", args: [1, 1, 0, 0, 1, 10, 10] },
    ]);
    expect(ok("M0 0A5 5 30 1,0 4,4")[1].args).toEqual([5, 5, 30, 1, 0, 4, 4]);
  });

  it("allows commands without whitespace between them", () => {
    expect(ok("M0 0L10 10Z").map((c) => c.letter)).toEqual(["M", "L", "Z"]);
    expect(ok("M0 0ZM5 5zm1 1").map((c) => c.letter)).toEqual(["M", "Z", "M", "z", "m"]);
  });

  it("records the character index of each command", () => {
    const r = parsePath("M0 0 L5 5");
    expect(r.ok && r.value.map((c) => c.index)).toEqual([0, 5]);
  });

  describe("malformed input", () => {
    it("requires a leading moveto", () => {
      expect(err("L10 10").message).toMatch(/must start with a moveto/);
      expect(err("  10 10").index).toBe(2);
    });

    it("rejects unknown commands with their position", () => {
      const e = err("M0 0 X10 10");
      expect(e.message).toMatch(/Unknown command 'X'/);
      expect(e.index).toBe(5);
    });

    it("rejects missing arguments", () => {
      expect(err("M0").message).toMatch(/Expected a number for 'M'/);
      expect(err("M0 0 C1 2 3 4 5").message).toMatch(/Expected a number for 'C' but found end of input/);
      expect(err("M0 0 L").index).toBe(6);
    });

    it("rejects doubled, leading and trailing commas", () => {
      expect(err("M10,,20").message).toMatch(/found ','/);
      expect(err("M,10 20").message).toMatch(/found ','/);
      expect(err("M10 20,").message).toMatch(/Trailing comma/);
      expect(err("M10 20, L5 5").message).toMatch(/Unexpected comma/);
      expect(err("M0 0Z,").message).toMatch(/Unexpected comma/);
    });

    it("rejects numbers after Z", () => {
      expect(err("M0 0 Z 5 5").message).toMatch(/Too many numbers/);
    });

    it("rejects invalid arc flags", () => {
      expect(err("M0 0 A5 5 0 2 0 1 1").message).toMatch(/Arc flag .* must be 0 or 1/);
    });

    it("rejects garbage numbers without throwing", () => {
      expect(err("M1e 2").message).toMatch(/Expected a number for 'M' but found 'e'/);
      expect(err("M- 2").message).toMatch(/Expected a number/);
      expect(err("M0 0 L1e999 0").message).toMatch(/out of range/);
    });

    it("never throws, whatever the input", () => {
      const junk = ["M", "z", "M0 0 A", "M0 0 a1 1 0 0", "\u0000", "M0 0 L1 2 3", "M 1 2 Q", "🙂", "M0 0 S1"];
      for (const d of junk) expect(() => parsePath(d)).not.toThrow();
    });
  });
});
