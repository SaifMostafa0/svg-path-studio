import { describe, expect, it } from "vitest";
import { loadPersisted, sanitizeSettings, savePersisted, STORAGE_KEY } from "./persistence";
import { DEFAULT_SETTINGS } from "./state";

const memoryStorage = (initial: Record<string, string> = {}) => {
  const data = { ...initial };
  return {
    data,
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
  };
};

describe("persistence", () => {
  it("round-trips state through storage", () => {
    const storage = memoryStorage();
    savePersisted(storage, { d: "M0 0 L5 5", settings: { ...DEFAULT_SETTINGS, precision: 3 } });
    expect(loadPersisted(storage)).toEqual({ d: "M0 0 L5 5", settings: { ...DEFAULT_SETTINGS, precision: 3 } });
  });

  it("returns null for missing, corrupt or unparseable data", () => {
    expect(loadPersisted(undefined)).toBeNull();
    expect(loadPersisted(memoryStorage())).toBeNull();
    expect(loadPersisted(memoryStorage({ [STORAGE_KEY]: "{not json" }))).toBeNull();
    expect(loadPersisted(memoryStorage({ [STORAGE_KEY]: JSON.stringify({ d: "L1 1" }) }))).toBeNull();
    expect(loadPersisted(memoryStorage({ [STORAGE_KEY]: JSON.stringify({ d: 42 }) }))).toBeNull();
  });

  it("survives storage that throws", () => {
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(loadPersisted(broken)).toBeNull();
    expect(() => savePersisted(broken, { d: "", settings: DEFAULT_SETTINGS })).not.toThrow();
  });

  it("sanitizes settings field by field", () => {
    const s = sanitizeSettings({ precision: 99, stroke: "red", strokeWidth: 4, snap: "yes", drawKind: "quad" });
    expect(s).toEqual({ ...DEFAULT_SETTINGS, strokeWidth: 4, drawKind: "quad" });
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
});
