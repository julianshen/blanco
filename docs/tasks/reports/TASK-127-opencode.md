# TASK-127 desktop Text tool, transform handles and sensible inserts

Bug round 1 (owner ruling 2026-12-02), row G-17, guide p6, hard rules 6, 7 and 12. Every
regression test drives real Playwright pointer, wheel and keyboard input on the rendered canvas
and failed on the base build `5245901` before the fix.

## Work

- **Text tool (item 1).** With the Text tool active, a click on empty canvas creates a `core.text`
  block centred on the click with the caret ready; a drag previews a marquee and creates the block
  with the dragged wrapping width; a press on an existing object opens it for editing as before.
  The Text tool is single-use: closing the editor (Escape or blur commit) returns the tool to
  Select. Enter on a selected text block re-opens it (existing behaviour). IME composition is
  untouched: the editor binding keeps Enter and Escape during composition, and the tool revert
  happens only when the editor closes.
- **Resize and rotate handles (item 2).** The desktop select gesture (`demo.drag`, the tool the
  main board runs) now owns the selection's transform handles: eight 8 px corner/edge squares with
  a 12 px mouse hit radius (44 px touch target, both fixed on screen by dividing by zoom), a
  rotate handle below the bottom edge, Shift keeps the start aspect ratio, one gesture commits one
  `node.place` transaction on release with previews outside history, TASK-117 grid snapping
  applies to the result, and locked objects show no handles and cannot be dragged or transformed.
  The gesture maths is shared pure code in `@blanco/editor`; renderers draw from the same layout.
- **Inserts (item 3).** Dock and More-menu inserts (sticky, shape, section) land centred on the
  view and step aside in 24-unit rings to the first spot that intersects no sibling of the target
  group, so a new object never covers existing content; duplicates now offset by 24 units (was
  16). A new section defaults to 480 × 320 and its title strip paints an "Untitled section"
  placeholder in `text.secondary` until titled, matching the outline's fallback.

## Functions changed

Codex works on connectors (TASK-126) in `packages/editor` and `packages/konva` too, so the shared
files were touched only in the places named here.

- `packages/editor/src/select-transform.ts` (new): `transformHandles`, `hitTransformHandle`,
  `worldTransformOfNode`, `lockedNode`, `poseFromAnchor`, `resizePose`, `rotatePose`,
  `createSelectTransformTool`, types `HandleId`, `ResizableHandle`, `HandleLayout`,
  `TransformMetrics`.
- `packages/editor/src/contracts.ts`: added `ToolDefinition.transform` (optional marker),
  `Editor.toolTransforms()` and `Editor.viewport()`.
- `packages/editor/src/create-editor.ts`: implemented `toolTransforms()` and `viewport()` on the
  editor facade.
- `packages/editor/src/insert-placement.ts` (new): `freeInsertPose`.
- `packages/editor/src/index.ts`: re-exports of the two new modules.
- `packages/editor/src/object-commands.ts`: `build()` case `core.node.duplicate` — copy offset
  `{ x: 16, y: 16 }` → `{ x: 24, y: 24 }`.
- `packages/konva/src/stage.ts`: `draw()` selection loop — when `editor.toolTransforms()` and the
  single selection is an unlocked non-freehand node, draw the rotated outline, the eight handle
  squares and the rotate stem + circle (local-frame handle layout mapped through
  `NodeRecord.world`); exported `handleMetrics`.
- `packages/konva/src/painters.ts`: `nodePaint()` case `core.section` — paints the
  "Untitled section" placeholder when `texts.title` is empty (full detail only).
- `packages/rules/src/core/defaults.ts`: `CORE_SHAPE_DEFAULTS["core.section"]` 800 × 600 →
  480 × 320.
- `packages/react/src/canvas-editing.ts`: `createCanvasEditing()` gained `TextToolHooks`; the
  `blanco.react.text` tool's `onPointerDown`/`onPointerMove`/`onPointerUp`/`cancel` implement
  create, width drag, marquee preview and edit-on-hit.
- `packages/react/src/board-provider.tsx`: the `editing` wiring passes the `createText` hook
  (executes `core.node.create` for `core.text` and returns the new id).
- `packages/react/src/board.tsx`: `Canvas` `close()` reverts `TEXT_TOOL_ID` to the board's select
  tool after the editor closes (G-05 single use).
- `packages/react/src/chrome-actions.ts`: `actionCommand()` create branch — view centre +
  `freeInsertPose` replaces the sibling-count cascade grid.
- `apps/demo/src/drag-tool.ts`: `demoDragTool()` delegates to `createSelectTransformTool` with
  theme metrics; the tool declares `transform: true`.
- `docs/design/tokens.json`: added `handle.size` 8, `handle.hit` 12, `handle.rotateGap` 24
  (`source: proposed`); `packages/theme/src/tokens.ts` regenerated with
  `node tools/design/generate-theme.mjs`.

## Tests

New unit tests: `packages/editor/src/resize-transform.test.ts` (handle layout, screen-fixed hit
radii across zoom, corner/edge anchoring, Shift aspect, minimum size, rotated poses, rotate about
the centre, `poseFromAnchor` round trip), `packages/editor/src/insert-placement.test.ts` (free
centre, first clear ring, group scoping, fallback), `packages/react/src/text-tool-create.test.tsx`
(click creates and opens, drag width and marquee, edit-on-hit, read-only no-op, cancel, no-hook
fallback).

A drawn-size check (`resize-transform.test.ts` "drawn handles keep their
size.handle.size screen width across zoom") measures the opaque overlay run through the
south-east handle on the overlay canvas at 50 %, 100 % and 200 % zoom and requires 8–11 screen
px at each; under the reviewer's mutation (drawn side in world units) it measures 4 px at 50 %
zoom and fails. `apps/demo/e2e/files.test.ts` is based on HEAD's TASK-128 version and keeps its
"outside.widget · No vector exporter" assertion.

New browser tests (`apps/demo/e2e`, real input only): `text-tool-create.test.ts` (click creates
with focus, type, Escape selects and the tool returns to Select, Enter re-opens; drag sets the
width; IME composition keeps Escape local via `CompositionEvent`; clicking an existing object
edits it), `resize-transform.test.ts` (corner resize in one transaction with preview outside
history, edge resize, Shift aspect, rotate about the centre, hit areas fixed across 50 %/200 %
zoom, locked objects inert), `insert-placement.test.ts` (insert steps aside from an object at the
view centre, empty-board insert is centred, duplicate offsets by 24, section 480 × 320 with its
title sampled from the canvas pixels).

Updated: `packages/rules/src/core/core.test.ts` (section default assertion and the strip hit-test
points for 480 × 320), `packages/editor/src/object-commands.test.ts` (duplicate offset 16 → 24 in
the E-06 edge remap expectations).

**Base build.** On a disposable copy of `5245901`: 13 of the 14 new browser tests failed (text
creation, drag width, IME tool revert, all six transform tests, all four insert tests) and 1
passed ("clicking an existing object with the Text tool edits it" — a guard that already worked).
Captured in `/tmp/blanco-task127-evidence/base-5245901-failures.txt`.

**Mutations.** Each was applied on a disposable copy only and made the suite fail: (1) handle
sizes and hit radii in world units instead of screen px → "G-17: handle hit areas keep their
screen size across zoom" fails; (2) committing on every pointermove instead of on release →
"G-17: dragging a corner handle resizes in one transaction" fails.

## Verification

`VITEST_MAX_WORKERS=3 npm run check` passed on a frozen disposable copy of the tree (Codex is
editing the same checkout): formatting, lint with zero warnings, all workspace type checks, and
153 test files / 1,502 tests. Browser suites on ports 4473/4474: `e2e` 264 passed, `e2e:shared`
31, `e2e:offline` 4. Screenshots in `/tmp/blanco-task127-evidence/`: `text-typing-1440.png` (Text
tool block being typed), `sticky-resize-handles-1440.png` (selected sticky mid-resize with
handles), `inserted-stickies-1440.png` (two inserted stickies side by side, the second stepped
aside). Not verified on physical devices; the runs are Chromium desktop and phone-viewport only.

## Notes for the coordinator

- The selection bar covers the strip directly above a selected object, so the rotate handle sits
  below the bottom edge. If TASK-124b moves or shrinks the bar, the rotate handle can move back
  above the top edge by changing `transformHandles` and the two tests that pin its side.
- `core.freehand` geometry lives in `props.points`, not the pose, so resize handles are suppressed
  for it (the phone drag already excluded it from snapping).
- Handles are single-selection; `core.select` keeps its current behaviour (the transform gesture
  lives in `demo.drag`, the tool the main board runs).
- Resize snapping reuses `snapGridPose` on the resulting pose, like moves.
- A created text block keeps its default or dragged size; there is no auto-grow to content after
  typing, and an Escape with no typing leaves the empty block in place.
- `freeInsertPose` implements "never fully covers an existing one" as the stronger
  no-intersection rule, in rings of 24 units, falling back to the centre after 100 rings.
- Phone inserts keep their existing view-centre behaviour; `phone-interaction.ts` is shared with
  Codex's TASK-126 work and was not touched.
- `apps/demo/e2e/quality-phone.test.ts`, committed in 5d4a068, was deleted in the working tree
  before this task started; left untouched per the no-checkout rule.

## File list

New:

- `packages/editor/src/select-transform.ts`
- `packages/editor/src/insert-placement.ts`
- `packages/editor/src/resize-transform.test.ts`
- `packages/editor/src/insert-placement.test.ts`
- `packages/react/src/text-tool-create.test.tsx`
- `apps/demo/e2e/text-tool-create.test.ts`
- `apps/demo/e2e/resize-transform.test.ts`
- `apps/demo/e2e/insert-placement.test.ts`

Modified:

- `packages/editor/src/contracts.ts`
- `packages/editor/src/create-editor.ts`
- `packages/editor/src/index.ts`
- `packages/editor/src/object-commands.ts`
- `packages/editor/src/object-commands.test.ts`
- `packages/konva/src/stage.ts`
- `packages/konva/src/painters.ts`
- `packages/rules/src/core/defaults.ts`
- `packages/rules/src/core/core.test.ts`
- `packages/react/src/canvas-editing.ts`
- `packages/react/src/board-provider.tsx`
- `packages/react/src/board.tsx`
- `packages/react/src/chrome-actions.ts`
- `apps/demo/src/drag-tool.ts`
- `docs/design/tokens.json`
- `packages/theme/src/tokens.ts`

No commit was made.
