import { ImageResponse } from "next/og";
import { modelFromPathData, pathDataFromModel } from "@/lib/path";
import { DEFAULT_PATH } from "@/lib/path/examples";

export const alt = "Path Studio: a visual editor for SVG path data";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  const parsed = modelFromPathData(DEFAULT_PATH);
  const d = parsed.ok ? pathDataFromModel(parsed.value, 2) : "";
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          background: "#0c0d0f",
          color: "#e6e7ea",
          padding: "0 80px",
          gap: 64,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <div style={{ fontSize: 30, color: "#ff8a3d", letterSpacing: 2, textTransform: "uppercase" }}>Path Studio</div>
          <div style={{ fontSize: 68, fontWeight: 700, lineHeight: 1.1, marginTop: 20 }}>A visual editor for SVG path data</div>
          <div style={{ fontSize: 28, color: "#9aa0a9", marginTop: 28 }}>
            Lines, quadratic and cubic Béziers, with a live two-way synced d attribute.
          </div>
        </div>
        <svg width="420" height="420" viewBox="220 100 360 360">
          <path d={d} fill="none" stroke="#e6e7ea" strokeWidth="4" />
          <line x1="250" y1="220" x2="250" y2="116" stroke="#ff8a3d" strokeWidth="2" />
          <line x1="250" y1="220" x2="250" y2="324" stroke="#ff8a3d" strokeWidth="2" />
          <circle cx="250" cy="116" r="7" fill="#0c0d0f" stroke="#ff8a3d" strokeWidth="3" />
          <circle cx="250" cy="324" r="7" fill="#0c0d0f" stroke="#ff8a3d" strokeWidth="3" />
          <rect x="241" y="211" width="18" height="18" rx="3" fill="#ff8a3d" />
          <rect x="543" y="213" width="14" height="14" rx="2" fill="#e6e7ea" />
          <rect x="393" y="413" width="14" height="14" rx="2" fill="#e6e7ea" />
          <circle cx="400" cy="180" r="9" fill="#0c0d0f" stroke="#ff8a3d" strokeWidth="3" />
        </svg>
      </div>
    ),
    size,
  );
}
