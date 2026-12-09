# TASK-137: Tools (arm, then place; Pen)

Polish round 2 (`POLISH-ROUND-2.md`), phase 2. Base: `main` at `5c3d89e` (TASK-136 merged).
Agent: Antigravity (OpenCode is out of quota). Branch: `task/137`. Report:
`docs/tasks/reports/TASK-137-antigravity.md`.

Read first: the owner decision "Arm, then place" in `POLISH-ROUND-2.md`, P2, P4 and P20 in
`docs/tasks/reports/REVIEW-5-hands-on.md`, G-05, G-17, G-20, K-04 and K-10 in
`docs/specs/guide-backlog.md`, and the tool table in `docs/design/design-system.md` (§ Tools).

## Problems

- **P2.** R, Shapes → Rectangle/Ellipse/Diamond, the Sticky note button and Section insert at once
  at a free spot (`actionCommand` in `packages/react/src/chrome-actions.ts`). The user's click or
  drag then deselects the new object or starts a marquee. After the Sticky button, that click
  also closes the new sticky's editor, so typed text runs as shortcuts and makes more stickies.
  Text (`TEXT_TOOL_ID` in `canvas-editing.ts`) and the phone Sticky tile already wait for a click,
  so there are three models today.
- **P4.** With Text armed, typing "n" creates a sticky that receives the rest of the text, while
  the toolbar still shows Text as active.
- **P20.** Pen has no colour or width choice. Width is a bare number field in the inspector.
- **Pen leftovers from round 1** (`POLISH-ROUND-1.md`, end):
  - a tap with Pen creates nothing (a stroke needs two points); it should leave a round dot;
  - every pointer-move point is stored;
  - the live preview rebuilds the whole point list on every move (quadratic on long strokes).

## Work

### 1. Arm, then place (P2, P4)

One placement model for Sticky, Text, the three shapes and Section, on desktop and phone.
Generalise the Text tool's pointer handling into one place tool parameterised by object type; do
not keep three copies.

- **Arming.** The toolbar button, the shortcut (N, T, R, F) or the phone tile arms the tool. The
  button shows as pressed (`aria-pressed`) and nothing is created yet.
- **Click** places the object at its default size, centred on the pointer. **Drag** sizes it
  from the drag rectangle (minimum size as Text uses today). Snap applies as for any create. A
  click on an existing object while a tool is armed places on top of it; it does not select it
  (Text keeps its current "click text to edit" behaviour).
- **Enter** with a tool armed places the object at the centre of the usable view, moved to the
  nearest free spot (the `freeInsertPose` logic `actionCommand` uses today). This is the
  keyboard path (hard rule 12, K-10).
- **Phone.** A tap places the object. Shapes and Section use the same armed state and hint bar as
  the phone Sticky tile ("Tap to place a sticky" → "Tap to place a rectangle", etc.).
- **Preview.** While armed on a fine pointer, show a ghost at the pointer at default size, and the
  drag rectangle while dragging. The preview uses `setPreview` and never enters history
  (hard rule 6). Placing is one transaction.
- **After placing.** A sticky, text or shape with a text field opens its editor at once, focused.
  While the editor is open, typing never reaches tool shortcuts. The tool returns to Select when
  the object is placed (G-05); the editor stays open.
- **Escape** disarms and returns to Select. With an editor open, Escape closes the editor first
  (existing N14 behaviour).
- **Switching.** With a tool armed and no editor open, another tool shortcut switches to that
  tool. The toolbar's pressed button always matches `editor.view().tool` (P4).
- **Repeat for stickies (K-04, E-03) `[draft]`.** While Sticky is armed, the placement hint shows a
  "Keep placing" switch (`role="switch"`, keyboard reachable, 44 × 44 px target on the phone). On,
  Sticky stays armed after each placement and editor close; Escape or another tool turns it off.
  Off by default and not saved. Add "Keep placing" to the Copy table in `design-system.md`.
- **Section** keeps the TASK-136 placement rules for Enter (free spot, clear of connectors).

### 2. Pen (P20 and round-1 leftovers)

- **Colour and width (G-20).** When Pen is armed, show a small Pen panel (desktop: anchored to the
  Pen button; phone: in the existing Pen tools bar next to Done) with three named widths
  (Thin, Medium, Thick) shown as previews, and the named colours from the existing colour picker
  palette. The choice applies to the next strokes and is a per-board view preference (not saved
  in the scene). For a selected stroke, the inspector replaces the bare Width number field with the
  same three widths and the colour picker.
- **Model change.** `core.freehand` accepts `points` and `width` only
  (`packages/rules/src/core/shapes.ts`). Add an optional `stroke` colour token prop, validated like
  other shapes' `stroke`, rendered by `konva` and `export` (SVG and PNG must match, §3.2). Change
  any `contracts-draft/` schema or example that lists freehand props in the same commit (none
  names `core.freehand` on `5c3d89e`; say what you checked) and mark the prop `[draft]`. Old
  strokes without `stroke` render as today. Unknown props are still preserved (P-05).
- **Widths and colours come from tokens.** Add `pen.width.thin|medium|thick` to
  `docs/design/tokens.json` next to `pen.tension` and regenerate (`node
tools/design/generate-theme.mjs`). Pick values that match today's default `2` for Medium unless
  the design docs say otherwise, and say which you chose.
- **Tap leaves a dot.** A pointer down and up with no movement creates one stroke drawn as a round
  dot of the current width. No stroke renderer draws a single point today (checked on `5c3d89e`:
  the only dot code in `export` is the grid pattern), so add the dot case to the Konva painter, the
  SVG export and the freehand hit test together.
- **Thinning.** Thin the point list once on commit with a pure function in `packages/geometry`
  (distance threshold or Ramer–Douglas–Peucker in canvas units, independent of zoom). One gesture
  is still one transaction. Unit-test it: fewer points, endpoints kept, max deviation within the
  tolerance, a dot stays a dot.
- **Incremental preview.** Appending a point must not rebuild the whole point array every move.
  Keep a growing flat array (or let the Konva preview append) so a stroke of n moves costs O(n)
  total. Add a unit test that counts work, not one that times it.
- Pen stays armed until Done or Escape (guide pp6, 8), as today.

## Tests (cite the IDs; each fails on `5c3d89e`, so say so)

- **Unit tests:** the place tool (click, drag, Enter, Escape, switching, repeat on and off); the
  thinning function; incremental preview cost; `core.freehand` `stroke` validation and SVG output.
- **Browser tests** in `apps/demo/e2e/tools-task137.test.ts`, driving real input:
  - P2: press R, click an empty spot: one rectangle centred on the click, tool back to Select; a
    drag sizes it; nothing was created before the click;
  - P2: Sticky button, click: the sticky's editor is open; type "hello n": the sticky reads
    "hello n" and there is still one sticky;
  - P4: press T, type "n": the Sticky tool is now pressed, Text is not, and no object exists;
  - Enter with Shapes armed places one rectangle in view, clear of other objects;
  - Escape disarms with nothing created;
  - Keep placing: three clicks make three stickies; after Escape the tool is Select;
  - phone (390 × 844): tap the Sticky tile, tap the canvas: one sticky, editor open;
  - Pen: a tap leaves one dot; a long drag (200 moves) stores fewer points than moves; choosing
    Thick and a colour gives a stroke with that width and colour, also in the SVG export.
- Run on friday: `bash <scratchpad>/run-e2e-friday-137.sh e2e/tools-task137.test.ts`, then with no
  arguments for the whole default suite. Many existing browser tests insert objects through the
  old instant-insert path (toolbar Sticky button, R). Update each to the new model, and list every
  existing test you changed and why in the report. Do not weaken an assertion to make it pass.
- Mutations: for each behaviour, revert it and show which test fails.

## Out of scope

Text click-to-content-width versus drag-to-wrap-width (rest of G-17), connector tool changes,
templates and library items, remote drag preview.

## Done when

`npm run check` passes, the new browser tests pass on the branch and fail on `5c3d89e`, the full
default browser suite passes on friday, and the report lists screenshots (desktop 1440 × 900 and
phone 390 × 844, before and after: armed ghost, sticky editor after placing, Pen panel, a dot).
Reply `DONE task/137 <sha>`.
