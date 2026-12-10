import { describe, expect, it } from "vitest";
import { formatNumber, serializePath } from "./serialize";
import { parsePath } from "./parse";
import { toAbsolute } from "./normalize";
import type { AbsCommand } from "./types";

const abs = (d: string): AbsCommand[] => {
  const r = parsePath(d);
  if (!r.ok) throw new Error(r.error.message);
  return toAbsolute(r.value);
};

describe("formatNumber", () => {
  it("rounds to the requested precision and trims trailing zeros", () => {
    expect(formatNumber(1.23456, 2)).toBe("1.23");
    expect(formatNumber(1.5, 3)).toBe("1.5");
    expect(formatNumber(2.0, 2)).toBe("2");
    expect(formatNumber(10, 0)).toBe("10");
    expect(formatNumber(0.125, 0)).toBe("0");
    expect(formatNumber(1.999, 2)).toBe("2");
  });

  it("rounds decimal halves away from zero despite binary representation", () => {
    expect(formatNumber(1.005, 2)).toBe("1.01");
    expect(formatNumber(1.98765, 4)).toBe("1.9877");
    expect(formatNumber(-2.5, 0)).toBe("-3");
  });

  it("never emits negative zero", () => {
    expect(formatNumber(-0)).toBe("0");
    expect(formatNumber(-0.001, 2)).toBe("0");
  });

  it("never uses exponent notation", () => {
    expect(formatNumber(1e-7, 2)).toBe("0");
    expect(formatNumber(1e-7, 8)).toBe("0.0000001");
    expect(formatNumber(123456789.5, 1)).toBe("123456789.5");
  });

  it("rejects non-finite numbers", () => {
    expect(() => formatNumber(NaN)).toThrow(RangeError);
    expect(() => formatNumber(Infinity)).toThrow(RangeError);
  });

  it("clamps silly precision values", () => {
    expect(formatNumber(1.23456, -3)).toBe("1");
    expect(formatNumber(Math.PI, 99)).toBe("3.1415926536");
  });
});

describe("serializePath", () => {
  it("writes every normalized command type", () => {
    expect(serializePath(abs("M0 0 L10 10 C1 2 3 4 5 6 Q1 2 3 4 A5 6 7 1 0 8 9 Z"))).toBe(
      "M0 0 L10 10 C1 2 3 4 5 6 Q1 2 3 4 A5 6 7 1 0 8 9 Z",
    );
  });

  it("applies precision to every coordinate", () => {
    expect(serializePath(abs("M0.123456 1.98765 L3.33333 4.44444"), { precision: 1 })).toBe("M0.1 2 L3.3 4.4");
    expect(serializePath(abs("M0.123456 1.98765"), { precision: 4 })).toBe("M0.1235 1.9877");
  });

  it("returns an empty string for an empty path", () => {
    expect(serializePath([])).toBe("");
  });
});

describe("round trip", () => {
  const fixtures = [
    "M10 10 L20 20",
    "m10 10 l5 5 h10 v-10 z",
    "M0 0 C0 10 10 10 10 0 S20 -10 20 0 s10 10 20 0",
    "M0 0 Q5 10 10 0 T20 0 t10 0 T40 0",
    "M0 0 A5 5 0 1 0 10 0 a5 5 30 0 1 -10 0 Z",
    "M1.5.5-1-2 .5.5z M10 10 20 20 30 10",
    "M10 10 L20 10 Z L5 5",
    "M0 0a1 1 0 0110 10",
    "M400 180 c-30-62-150-64-150 40 s110 150 150 200 c40-50 150-108 150-200 s-120-102-150-40 z",
  ];

  it.each(fixtures)("parse → serialize → parse is stable for %s", (d) => {
    const once = abs(d);
    const twice = abs(serializePath(once, { precision: 6 }));
    expect(twice).toEqual(once);
  });

  it("is idempotent on serialized output", () => {
    for (const d of fixtures) {
      const s1 = serializePath(abs(d), { precision: 3 });
      expect(serializePath(abs(s1), { precision: 3 })).toBe(s1);
    }
  });
});
