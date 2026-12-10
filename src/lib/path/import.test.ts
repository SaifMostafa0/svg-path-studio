import { describe, expect, it } from "vitest";
import { extractPathData } from "./import";

describe("extractPathData", () => {
  it("passes plain path data through untouched", () => {
    expect(extractPathData("M0 0 L1 1")).toBe("M0 0 L1 1");
    expect(extractPathData("  m1 1 ")).toBe("  m1 1 ");
  });

  it("pulls d out of pasted SVG markup", () => {
    const svg = `<svg viewBox="0 0 24 24"><path fill="none" d="M1 2 L3 4"/></svg>`;
    expect(extractPathData(svg)).toBe("M1 2 L3 4");
  });

  it("joins several paths and supports single quotes", () => {
    const svg = `<svg><path d='M0 0 h5'/><g><path stroke="red" d="M9 9 v1" /></g></svg>`;
    expect(extractPathData(svg)).toBe("M0 0 h5 M9 9 v1");
  });

  it("does not confuse other attributes ending in d", () => {
    expect(extractPathData(`<path id="x" data-d="nope" d="M1 1"/>`)).toBe("M1 1");
  });

  it("returns null for markup without path data", () => {
    expect(extractPathData(`<svg><rect width="5" height="5"/></svg>`)).toBeNull();
  });
});
