/**
 * Accepts either raw path data or pasted SVG markup. For markup, the `d` attributes of
 * every `<path>` element are joined into one path (each starts with its own moveto, so
 * concatenation is valid). Returns `null` when markup contains no path data, and the
 * input unchanged when it does not look like markup at all.
 */
export function extractPathData(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed.startsWith("<")) return input;
  const ds: string[] = [];
  const pathTag = /<path\b[^>]*>/gi;
  for (const [tag] of trimmed.matchAll(pathTag)) {
    const m = /\sd\s*=\s*("([^"]*)"|'([^']*)')/i.exec(tag);
    const d = m?.[2] ?? m?.[3];
    if (d && d.trim()) ds.push(d.trim());
  }
  return ds.length > 0 ? ds.join(" ") : null;
}
