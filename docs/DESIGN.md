# Path Studio — design notes

How the editor works inside, the decisions behind it, and what they cost. For features and
setup, see the [README](../README.md).

## The pipeline

Every path goes through four representations, each in its own pure module under
`src/lib/path/`:

```
"d" text ──parse──▶ RawCommand[] ──toAbsolute──▶ AbsCommand[] ──fromCommands──▶ PathModel
   ▲                                                                              │
   └──────────────serialize◀────── AbsCommand[] ◀──────toCommands─────────────────┘
```

| Stage | File | What it holds |
| --- | --- | --- |
| `RawCommand[]` | `parse.ts` | Commands exactly as written: letter, raw numbers, source offset |
| `AbsCommand[]` | `normalize.ts` | Absolute coordinates; only `M L C Q A Z` |
| `PathModel` | `model.ts` | Subpaths → start point + segments; what the UI edits |
| `d` text | `serialize.ts` | Rounded, readable output |

None of these modules imports React. They're tested on their own (about 130 Vitest tests),
and the UI is a thin layer on top of them.

## 1. Parsing (`parse.ts`)

A hand-written, single-pass scanner over the SVG path grammar. It doesn't use one big regex
or `split(/[ ,]/)`.

- **Why hand-written:** real-world path data is compact. `M1.5.5` is two numbers (1.5 and
  .5), `-1-2` is two numbers, and arc flags can be written with no separator (`a1 1 0 0110 10`
  means flags `0`, `1` and then `10`). A split-based parser gets all of these wrong. The
  scanner reads numbers with a sticky regex (`/…/y`) anchored at the cursor, and it reads arc
  flags as a single `0`/`1` character, as the grammar requires.
- **Implicit repetition:** after a command's arguments, more numbers mean the same command
  again. One special case: extra pairs after `M`/`m` become `L`/`l`, as the spec says.
- **Errors are values, not exceptions.** `parsePath` returns
  `{ ok: true, value } | { ok: false, error: { message, index } }`. Internally it throws a
  private `PathSyntaxError` for control flow and converts it at the boundary, so any other
  exception (a real bug) still surfaces. The `index` lets the UI say *where* the input
  broke ("Expected a number for 'C' … at position 14").
- An empty string is a valid empty path. Anything else must start with `M`/`m`.

**Trade-off:** the scanner is about 160 lines, against a couple of lines with a regex
tokenizer. In return it handles the compact forms that SVG optimizers like SVGO actually
produce, and its error messages point at a position.

## 2. Normalizing (`normalize.ts`)

`toAbsolute` reduces the 20 command letters to six absolute ones:

- Relative → absolute: add the current point.
- `H`/`V` → `L` (fill in the unchanged axis).
- `S` → `C` and `T` → `Q`, reflecting the previous control point about the current
  point. **Spec detail that's easy to get wrong:** the reflection only applies when the
  previous command was `C`/`S` (for `S`) or `Q`/`T` (for `T`). Otherwise the implied
  control point is the current point itself. The code tracks `lastCubic`/`lastQuad` and
  clears them after every other command.
- After `Z`, the current point returns to the subpath's start. If a drawing command follows
  `Z` with no `M`, a new subpath implicitly begins there, so the normalizer inserts an
  explicit `M` to keep the model simple.
- **Arcs stay arcs.** Converting them to curves here would make `parse → serialize` lossy
  for any path that contains an arc.

**Trade-off:** once you edit visually, `H V S T` and relative commands come back out as
absolute `L C Q`. The output is still exactly the same shape, just longer than a
hand-optimized string. Keeping the original command forms would mean the model has to
remember how each segment was written and re-derive reflections after every drag, which
is much more state to manage for a cosmetic gain.

## 3. The editor model (`model.ts`)

```ts
type Segment =
  | { kind: "line"; to }
  | { kind: "quad"; c; to }
  | { kind: "cubic"; c1; c2; to }
  | { kind: "arc"; rx; ry; rotation; largeArc; sweep; to };
interface Subpath { start: Point; segments: Segment[]; closed: boolean }
```

- **Anchors are addressed by `(subpath, index)`:** index 0 is `start` and index *i* is
  `segments[i-1].to`. That gives every on-curve point one address, and the handles belong
  to the segments around it.
- **Discriminated unions** mean TypeScript makes every operation handle every segment kind
  (`switch (seg.kind)` must be exhaustive).
- **All operations are pure:** `moveAnchor`, `addPoint`, `deleteAnchor`, `setSegmentKind`
  and the rest take a model and return a new one. That's what makes undo trivial (below).

Behavior that needed a decision:

- **Moving an anchor carries its cubic handles with it** (the incoming `c2` and the
  outgoing `c1`), like Figma or Illustrator, so the curve's shape around the point holds.
  A quadratic's single control point is shared with the neighboring anchor, so it stays
  put, because moving it would distort the other end.
- **Closed subpaths:** when the last segment ends exactly on the start point, the view
  treats the two as one anchor and moves both together (`isMergedClosingAnchor`).
  Otherwise dragging the "first point" of a closed shape would tear it open.
- **Deleting a point:** deleting the start promotes the next anchor; deleting an inner
  anchor joins its neighbors; a subpath left with one point is removed.
- **Changing segment kind:** quad → cubic is exact (degree elevation: control points at
  ⅔ of the way along). Cubic → quad is an approximation (one quadratic can't represent
  every cubic). Arc → cubic uses the arc's own cubic approximation.
- **Arcs:** the editor keeps arcs (radii, rotation, flags) and lets you move their end points.
  It doesn't draw radius handles. A "convert arcs" action turns them into exact-to-the-eye
  cubics (`arcToCubics` in `geometry.ts`, the endpoint → center conversion from SVG 1.1
  Implementation Notes F.6.5, split into ≤ 90° pieces, with out-of-range radii scaled up
  as in F.6.6). After that, everything is editable.

`geometry.ts` also finds a cubic's extrema (solving the derivative's quadratic for
*t* ∈ (0, 1)), so the bounding box and "fit to view" follow the visible curve, not the
control points, which can stick out well beyond it.

## 4. Serializing (`serialize.ts`)

- **Rounding is decimal, not binary.** `(1.98765).toFixed(4)` gives `"1.9876"` because the
  double is really 1.98764999…. `roundDecimal` shifts the exponent through the string form
  (`Number("1.98765e4")`) so values round the way a human expects.
- No `-0`, no exponent notation, trailing zeros trimmed, and precision is user-set (0–6).
- A non-finite coordinate throws on purpose: it always means a bug upstream, and writing
  `NaN` into an SVG would fail silently.

## 5. Undo/redo (`history.ts`)

A small, generic, immutable stack: `{ past, present, future }`, capped at 200 steps.

The interesting part is **gestures**. A drag fires a pointer move about 60 times a
second. Recording each one would make Ctrl+Z replay the drag frame by frame. So:

- `beginGesture` stores a snapshot (`gestureBase`).
- Each frame calls `replace` (it changes `present` without adding to history).
- `endGesture` calls `commit(base)`, which pushes the *start* snapshot once, and only if
  something actually changed.

Typing in the `d` box uses the same mechanism, so a burst of typing is one undo step.

The undoable document is `{ model, selection }`. Selection is part of it so that undoing a
delete also brings back which point was selected.

## 6. Two-way text sync (`editor/state.ts`)

The textarea and the canvas edit the same model through one `useReducer`:

- The text box shows `state.draft ?? serialize(model)`. While you type, `draft` holds
  your exact text.
- Each keystroke is parsed. **Valid:** the model updates live (with `replace`, inside a
  gesture). **Invalid:** the model is left alone, the canvas keeps the last good shape, and
  the error and its position show inline. The app never crashes on bad input.
- On blur, a valid draft is dropped, so the box shows the canonical, rounded output.
  An invalid draft stays so you can fix it.

**Trade-off:** your exact formatting (spacing, relative commands) is lost once you leave
the box. Keeping it would mean the model can't be the single source of truth.

## 7. View: zoom and pan (`editor/view.ts`, `Canvas.tsx`)

- The view is `{ x, y, scale }`: the world point at the canvas's top-left, plus pixels per
  unit. It's rendered as the SVG `viewBox`, so the browser does the transform and the
  geometry stays in world units.
- `zoomAt` keeps the world point under the cursor fixed:
  `anchor = screenToWorld(px)`, then solve for the new origin. Scale is clamped to
  0.1–16×.
- The wheel listener is added by hand with `{ passive: false }`. React's `onWheel` is
  passive, so it can't `preventDefault` to stop the page scrolling.
- **Pointer events with `setPointerCapture`:** one code path for mouse, pen and touch, and
  a drag keeps tracking even when the pointer leaves the SVG.
- A press on empty canvas becomes a pan only after the pointer travels a few pixels.
  Otherwise it's a click that adds a point.
- Handles and outlines use `vector-effect: non-scaling-stroke`, so they stay 1px at any
  zoom.

## 8. Next.js specifics

- The page and metadata are static Server Components. The editor is loaded with
  `next/dynamic(..., { ssr: false })` because its first render reads `localStorage` and
  measures the DOM. Rendering it on the server would cause a hydration mismatch, or
  require a placeholder frame that then flickers.
- `opengraph-image.tsx` generates the social preview, and `metadataBase` makes its URL
  absolute.

## 9. Persistence (`editor/persistence.ts`)

The path text and settings are saved under a versioned key (`path-studio:v1`). Loading
**validates field by field** (colors must be hex, numbers within range, the path must
parse) and falls back to defaults, so a corrupted or hand-edited value can't break startup.
Both directions are wrapped in `try`, because storage can be disabled or full.

## 10. Accessibility

- Every anchor is a focusable element. Arrow keys nudge it (Shift = 10 units), and Delete
  removes it.
- Focus that comes from a mouse press doesn't show the keyboard focus ring. Focus from the
  keyboard does.
- Arrow and space keys are left to form controls when one has focus (a slider must still
  move with the arrow keys).
- Motion respects `prefers-reduced-motion`.

## Known limitations

- No inserting a point partway along a segment, no multi-select, no pinch-to-zoom.
- Arcs: end points only; convert to cubics to edit the curve.
- Pasting a full `<svg>` merges its paths into one and ignores `transform`.
- Visual edits rewrite `H V S T` and relative commands as absolute `L C Q`.
