# Path Studio

A browser-based visual editor for SVG `<path>` data. Draw with lines, quadratic and cubic Béziers, drag anchors and control handles, and watch the `d` attribute update as you go. You can also type or paste path data and see it redrawn.

**Live demo:** [svg-path-studio.vercel.app](https://svg-path-studio.vercel.app)

![Path Studio editing a heart-shaped path, with the Bézier handles of the selected point visible and the path data in the inspector](docs/screenshot.png)

## Features

- **Drawing.** Click the canvas to add points. Pick the segment type for new points (line, quadratic or cubic) from the toolbar or with <kbd>L</kbd> / <kbd>Q</kbd> / <kbd>C</kbd>. New curves come pre-bowed so their handles are easy to grab, and a cubic that follows another cubic continues smoothly. <kbd>Esc</kbd> ends the current path, so the next click starts a new subpath.
- **Editing.** Drag anchors and control handles with mouse, pen or touch (pointer events). Handles move with their anchor. You can change the selected point's incoming segment type, set its exact X/Y, open or close its subpath, and delete it.
- **Two-way `d` sync.** The path-data field re-parses on every keystroke. Invalid input shows an inline error with the character position, and the canvas keeps the last valid path, so a half-typed command never crashes or blanks the editor. Valid text is reformatted to canonical form when you leave the field.
- **Full path grammar.** `M L H V C S Q T A Z`, absolute and relative, including compact forms such as `M1.5.5-1-2`, implicit command repetition and unseparated arc flags (`a1 1 0 0110 10`).
- **Undo and redo.** <kbd>Ctrl</kbd>+<kbd>Z</kbd> undoes; <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> or <kbd>Ctrl</kbd>+<kbd>Y</kbd> redoes. A whole drag, or a whole typing session in the text field, is one step.
- **View.** Snap to a 20-unit grid (<kbd>G</kbd>). Zoom with the wheel (anchored at the cursor), <kbd>+</kbd>/<kbd>-</kbd> or the toolbar, and fit to the path. Pan by dragging empty canvas, by holding <kbd>Space</kbd> and dragging, or with the middle mouse button.
- **Output.** Stroke and fill preview, plus output precision from 0 to 4 decimals. Copy `d`, copy a standalone `<svg>` whose viewBox hugs the path, or download it as `path.svg`.
- **Import.** Type or paste path data, or paste a whole `<svg>` document and its `<path>` data is extracted. Three built-in examples each exercise a different part of the grammar.
- **Accessibility.** Points are focusable buttons with descriptive labels and a drawn focus ring. Arrow keys nudge the selected point (<kbd>Shift</kbd> = 10px), <kbd>Delete</kbd> removes it, and keyboard focus follows the selection. Controls use native elements or proper ARIA roles, and `prefers-reduced-motion` is respected.
- **Responsive.** On narrow screens the canvas and inspector stack. Editing works with touch, though a mouse is more precise.
- **Persistence.** The current path and settings are saved to `localStorage` and validated when read back.

## Architecture

For the full walkthrough of the parser, model, undo and view logic, and the trade-offs behind them, see [docs/DESIGN.md](docs/DESIGN.md).

```
src/
  lib/                     pure TypeScript, no React or DOM
    path/
      parse.ts             tokenizer + grammar → RawCommand[] (never throws)
      normalize.ts         relative → absolute; H/V → L, S → C, T → Q
      serialize.ts         AbsCommand[] → d string, decimal-correct rounding
      model.ts             subpaths of typed segments + pure edit operations
      geometry.ts          arc → cubic conversion, curve extrema, snapping
      export.ts, import.ts standalone <svg> markup out; pasted markup in
    history.ts             generic immutable undo/redo stack
    editor/
      state.ts             the editor reducer: actions → new state
      view.ts              zoom/pan math (screen ↔ world)
      persistence.ts       validated localStorage load/save
  components/editor/       React view: Canvas (SVG), Toolbar, Sidebar
  app/                     Next.js App Router shell, metadata, OG image
```

The path code is split into three layers, and data flows one way through them:

1. **Text ↔ commands.** `parsePath` handles only syntax. `toAbsolute` resolves semantics: relative offsets, reflected control points for `S`/`T`, and the current point after `Z`. `serializePath` is the inverse for the reduced command set. Keeping these separate means the grammar tests don't depend on geometry, and the serializer only has to handle six command types.
2. **Commands ↔ model.** The editor doesn't edit commands directly. It edits a model of subpaths, each with a start point and segments that end at anchors. That's the shape the UI needs: "move this anchor and its attached handles" or "change the segment leading into this point" is a small pure function over the model, but would be awkward bookkeeping over a flat command list. Every operation returns a new model, so undo is just keeping old references.
3. **Model → view.** React renders the model and turns pointer and keyboard input into reducer actions. The reducer in `lib/editor/state.ts` owns the semantics: snapping, gesture coalescing for undo, and text drafts and errors. So the components hold no editing logic, and behaviour such as "an invalid edit keeps the last valid model" is covered by unit tests without a browser.

Smaller decisions:

- **Normalized output.** The editor writes absolute `M L C Q A Z`. Every input form is accepted, but `H`/`V`/`S`/`T` and relative commands are not preserved when you edit visually, because the visual edit changes geometry the shorthand may no longer express. While you are typing, your text is left exactly as written.
- **Arcs.** `A` segments are parsed, rendered and preserved exactly. Their end points are draggable, but radii, rotation and flags are not edited visually. One click converts arcs to cubic Béziers (SVG implementation notes F.6.5, split into at most 90° pieces), after which they are fully editable.
- **Client-only editor.** The page shell is statically prerendered. The editor is loaded with `next/dynamic({ ssr: false })`, because its first render depends on `localStorage` and on measuring the canvas, and server-rendering a placeholder model would only cause a hydration flash.
- **Rounding.** `toFixed` alone rounds `1.005` to `1.00`, because the underlying double is slightly below the half. The serializer rounds in decimal by shifting the exponent through the string form, so output matches what a person expects.

## Running locally

Requires Node.js 22.12 or newer (the app itself runs on 20.9+, but the Vitest 5 toolchain needs 22.12+).

```bash
npm install
npm run dev          # http://localhost:3000
```

## Testing and checks

```bash
npm test             # Vitest unit tests (parser, normalizer, serializer, model, history, reducer, persistence, view math)
npm run test:e2e     # Playwright smoke tests against a production build (run `npx playwright install chromium` once)
npm run lint         # ESLint (Next.js core-web-vitals + TypeScript rules)
npm run typecheck    # tsc --noEmit, strict mode
npm run build        # production build
```

The unit tests cover malformed input (every error path returns a positioned message rather than throwing), relative-to-absolute conversion including `S`/`T` reflection rules, parse → serialize → parse round trips, rounding edge cases, every model edit, undo coalescing and storage corruption. The Playwright suite draws a path by clicking, nudges with the keyboard, undoes and redoes, drags a point and a control handle, zooms with the wheel, pans by dragging and with Space, edits the text with an invalid intermediate state, checks that sliders and switches keep their native keys, and checks persistence across a reload.

To refresh the README screenshot, start the production server and run `npm run screenshot http://localhost:3000`.

## Known limitations

- Arcs can't be reshaped visually beyond their end points; convert them to curves first.
- Imported shorthand (`H`, `V`, `S`, `T`, relative commands) is normalized to absolute commands once the path is edited visually.
- One path at a time. Pasting an `<svg>` merges all of its `<path>` elements into one path, and their transforms, styles and other shapes are ignored.
- There is no marquee or multi-point selection, and no way to insert a point in the middle of an existing segment. New points are appended to the end of the selected subpath.
- Touch editing works, but there is no pinch-to-zoom; use the zoom buttons.

## License

[MIT](LICENSE) © Saif Allah Mostafa
