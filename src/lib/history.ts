/**
 * A small immutable undo/redo stack. `present` is the live state; `past` and `future`
 * hold snapshots. Gestures that update continuously (dragging) use `replace` for each
 * frame and `commit` once at the end, so one drag is one undo step.
 */
export interface History<T> {
  past: readonly T[];
  present: T;
  future: readonly T[];
}

export const DEFAULT_HISTORY_LIMIT = 200;

export function createHistory<T>(initial: T): History<T> {
  return { past: [], present: initial, future: [] };
}

/** Pushes the current state onto the undo stack and makes `next` current. */
export function record<T>(h: History<T>, next: T, limit = DEFAULT_HISTORY_LIMIT): History<T> {
  if (Object.is(next, h.present)) return h;
  return { past: [...h.past, h.present].slice(-limit), present: next, future: [] };
}

/** Replaces the current state without creating an undo step. */
export function replace<T>(h: History<T>, next: T): History<T> {
  if (Object.is(next, h.present)) return h;
  return { ...h, present: next };
}

/**
 * Finishes a transient gesture that started from `base`: makes `base` the undo target
 * for the current state. A no-op if nothing changed during the gesture.
 */
export function commit<T>(h: History<T>, base: T, limit = DEFAULT_HISTORY_LIMIT): History<T> {
  if (Object.is(base, h.present)) return h;
  return { past: [...h.past, base].slice(-limit), present: h.present, future: [] };
}

export const canUndo = <T>(h: History<T>) => h.past.length > 0;
export const canRedo = <T>(h: History<T>) => h.future.length > 0;

export function undo<T>(h: History<T>): History<T> {
  if (!canUndo(h)) return h;
  const past = h.past.slice(0, -1);
  return { past, present: h.past[h.past.length - 1], future: [h.present, ...h.future] };
}

export function redo<T>(h: History<T>): History<T> {
  if (!canRedo(h)) return h;
  const [next, ...future] = h.future;
  return { past: [...h.past, h.present], present: next, future };
}
