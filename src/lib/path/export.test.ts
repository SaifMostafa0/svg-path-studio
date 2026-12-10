import { describe, expect, it } from "vitest";
import { buildSvgMarkup } from "./export";

describe("buildSvgMarkup", () => {
  const bounds = { minX: 10, minY: 20, maxX: 110, maxY: 70 };

  it("produces a standalone SVG whose viewBox hugs the padded bounds", () => {
    const svg = buildSvgMarkup("M10 20 L110 70", bounds, { stroke: "#111", strokeWidth: 4, fill: null });
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('viewBox="6 16 108 58"');
    expect(svg).toContain('d="M10 20 L110 70"');
    expect(svg).toContain('fill="none"');
    expect(svg).toContain('stroke-width="4"');
  });

  it("omits the stroke when width is zero and escapes attribute values", () => {
    const svg = buildSvgMarkup("M0 0", bounds, { stroke: "#000", strokeWidth: 0, fill: 'red" onload="x' });
    expect(svg).toContain('stroke="none"');
    expect(svg).not.toContain("stroke-width");
    expect(svg).toContain('fill="red&quot; onload=&quot;x"');
  });
});
