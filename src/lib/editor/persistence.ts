import { modelFromPathData } from "../path";
import { DEFAULT_SETTINGS, type Settings } from "./state";

export const STORAGE_KEY = "path-studio:v1";

export interface Persisted {
  d: string;
  settings: Settings;
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;

const isHexColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const isNum = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

/** Keeps only well-formed settings values, falling back to defaults field by field. */
export function sanitizeSettings(raw: unknown): Settings {
  const s = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  return {
    precision: isNum(s.precision, 0, 6) ? Math.round(s.precision) : d.precision,
    snap: typeof s.snap === "boolean" ? s.snap : d.snap,
    gridSize: isNum(s.gridSize, 1, 200) ? s.gridSize : d.gridSize,
    drawKind: s.drawKind === "line" || s.drawKind === "quad" || s.drawKind === "cubic" ? s.drawKind : d.drawKind,
    stroke: isHexColor(s.stroke) ? s.stroke : d.stroke,
    strokeWidth: isNum(s.strokeWidth, 0, 64) ? s.strokeWidth : d.strokeWidth,
    fillEnabled: typeof s.fillEnabled === "boolean" ? s.fillEnabled : d.fillEnabled,
    fill: isHexColor(s.fill) ? s.fill : d.fill,
  };
}

/**
 * Reads saved state. Anything missing, corrupt or unparseable yields `null` (or default
 * settings), never an exception: storage can be disabled, full, or hand-edited.
 */
export function loadPersisted(storage: StorageLike | undefined): Persisted | null {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as { d?: unknown; settings?: unknown };
    if (typeof data.d !== "string" || !modelFromPathData(data.d).ok) return null;
    return { d: data.d, settings: sanitizeSettings(data.settings) };
  } catch {
    return null;
  }
}

export function savePersisted(storage: StorageLike | undefined, value: Persisted): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Quota exceeded or storage disabled: persistence is best-effort.
  }
}
