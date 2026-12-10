import { toAbsolute } from "./normalize";
import { parsePath } from "./parse";
import { fromCommands, toCommands, type PathModel } from "./model";
import { serializePath } from "./serialize";
import type { ParseResult } from "./types";

export * from "./types";
export * from "./model";
export * from "./geometry";
export { parsePath } from "./parse";
export { toAbsolute } from "./normalize";
export { serializePath, formatNumber, DEFAULT_PRECISION } from "./serialize";
export { buildSvgMarkup, type SvgStyle } from "./export";
export { extractPathData } from "./import";

/** Parses any valid path data string straight into an editor model. */
export function modelFromPathData(d: string): ParseResult<PathModel> {
  const parsed = parsePath(d);
  if (!parsed.ok) return parsed;
  return { ok: true, value: fromCommands(toAbsolute(parsed.value)) };
}

export function pathDataFromModel(model: PathModel, precision?: number): string {
  return serializePath(toCommands(model), { precision });
}
