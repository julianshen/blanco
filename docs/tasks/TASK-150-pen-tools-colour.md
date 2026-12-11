# TASK-150: Eraser, highlighter, pen presets and colours, colour before placing (R3-C)

Polish round 3 (`POLISH-ROUND-3.md`), task R3-C, phase 2.

- **Base:** `main` at `41ad234` (R3-B merged). **Branch:** `task/150`. **Report:** `docs/tasks/reports/TASK-150-codex.md`.
- **Agent:** Codex.
- **Order:** do the items in the order below; they are ordered by priority. Commit each numbered item on its own, with its tests, once it passes. If your quota is about to run out, stop at a commit boundary and reply `PARTIAL`. Do not stop at a checkpoint for any other reason.

Read first:

- X-04 and X-15 in the "Competitor gaps" section of `docs/specs/guide-backlog.md`;
- R7 and R16 ("a new sticky is always yellow") in section 4 of `docs/tasks/reports/REVIEW-6-hands-on.md`;
- the owner decisions in `POLISH-ROUND-3.md` (X-15 joins the pen work in R3-C);
- E-03 in `docs/specs/product.md`; Q-02, Q-03 and Q-06 in the quality spec;
- `docs/design/design-system.md` (toolbar, pen panel, colour picker, Copy table), `docs/design/tokens.json`, `packages/react/src/pen-options.ts`, `pen-panel.tsx`, `place-tool.ts`, `chrome-actions.ts`, `phone-toolbar.tsx`, and the freehand rules in `packages/rules/src/core/shapes.ts`.

## Scope fence

Nothing else runs in parallel; R3-D starts after this merges. Still keep to the pen, the insert tools and their colour: do not change the palette, the context menu, the guides, quick-add or tidy, except to add a palette row and a shortcut-sheet row for each new tool through the existing tables. Every board change goes through `editor.execute` with an existing or new `core.*` command; a new command lands in `packages/editor` with unit tests first, in its own commit. A change to the freehand props needs the matching `contracts-draft` schema change in the same commit (`CLAUDE.md`).

## Work, in this order

### 1. R7 and X-04 presets: pen colours and pen presets

- **Colours.** The pen offers saturated colours that read on the canvas: at least ink (black), red, blue and green, plus the existing ones if they still earn a place `[draft set; propose it in the report]`. Add theme tokens through `tokens.json` and the generator; each pen colour must reach 3:1 contrast against `surface.canvas` (WCAG 1.4.11, non-text graphics), checked by a unit test over the token values. Accept the new tokens in the stroke validation in `rules`, and render and export them like the others.
- **Presets.** Three pen presets, each a width and a colour, shown as three chips in the docked pen row (TASK-147 R6 layout). Clicking a preset arms the pen with it. The user can overwrite the active preset by changing width or colour while it is selected `[draft]`. Defaults: thin ink, medium red, thick blue `[draft]`. Presets are personal: stored the way the alignment-guides switch is stored, never in the scene, no transaction. Keyboard path: the chips are buttons in the toolbar's tab order; the palette gets "Pen: preset 1/2/3" rows.
- **Phone.** The presets appear in the phone pen row with 44 × 44 px targets.

### 2. X-04: highlighter

- A **Highlighter** tool next to the Pen, shortcut **Shift+D** `[draft: Pen is D here, so Shift+D rather than Miro's Shift+P]`. It draws a freehand stroke that is wide and translucent `[draft: 4× the medium pen width, 40% opacity; tokens]`, in a highlighter colour set (yellow, green, pink, blue `[draft]`).
- It is a freehand node with a property that marks it as a highlighter (or an opacity property); pick one, put it in the contracts-draft schema and the rules, and keep it the same through save, copy, paste, undo, the shared server and SVG/PNG export. Highlighter strokes paint under ink strokes drawn later only by normal z-order; do not add a special layer.
- Overlapping parts of one stroke do not get darker (draw the stroke with a single opacity, not per segment).
- Its own colour chips in the docked row; it remembers its colour separately from the pen.

### 3. X-04: eraser

- An **Eraser** tool, shortcut **E**, in the pen group on the toolbar and in the phone dock's More.
- Dragging removes every whole freehand stroke (pen or highlighter) the eraser path crosses, within a hit radius `[draft: 8 screen px]`, measured against the stroke's actual path and width, not its bounding box. It erases nothing else: stickies, shapes, text, connectors and sections are untouched. Locked strokes and strokes the user cannot edit (viewer) are skipped.
- **Preview.** During the drag, strokes that will be erased are drawn faded; nothing is removed until release. One drag is one transaction (hard rule 6); Escape during the drag cancels it.
- A tap (no drag) erases the strokes under the point.
- **Non-drag alternative (hard rule 12):** selecting a stroke and pressing Delete already works; say so in the report and keep a test for it.
- Use the scene index for candidates; do not scan every node per pointer move. Check it on the 10,000-object fixture with a 100-move erase drag: report the median per-move cost next to `tools/perf/pen-input.perf.ts` (not in CI).

### 4. X-15 and R16: colour before placing, last colour used

- While **Sticky** or a **shape** tool is armed, a row of colour chips shows above the dock (desktop) or above the phone dock (44 × 44 px targets). The chosen chip sets the fill of the next object placed with that tool, by click, drag or quick keyboard placement. The choice is personal and not saved to the board.
- **Last colour used.** The chip row starts on the last colour the user chose for that kind of object, either from the chips or by changing a selected object's colour in the inspector or selection bar `[draft rule; write it down]`. So after making one sticky pink, the next new sticky is pink. Stickies and shapes remember separately. The first time, the current defaults apply.
- Quick-add (X-11) and Ctrl/Cmd+Enter next sticky (X-12) still copy the source object's colour; do not change them.
- The chips are a `radiogroup` with arrow-key movement and an accessible name per colour from the Copy table; they use the existing colour swatch component and theme tokens.

## Tests

- **Unit tests** for the pure parts: pen colour contrast over the tokens; preset storage and overwrite; the eraser hit rule (crossing, near miss, thick stroke, highlighter, locked, non-freehand nodes ignored); the last-colour rule (chips, inspector, separate kinds, first-time default); the highlighter property through validation and export.
- **Browser tests** in `apps/demo/e2e/pen-colour-task150.test.ts`, driving real mouse, keyboard and touch input:
  - pick red in the pen row and draw: the stroke's pixels are red; pick preset 3 and draw: wider and blue;
  - presets survive a reload;
  - Shift+D draws a translucent stroke over a sticky: the sticky's colour still shows through (pixel check), and an overlapping loop is not darker where it crosses itself;
  - E, drag across two strokes and past a sticky: both strokes go in one undo step, the sticky stays; Escape mid-drag removes nothing; a locked stroke stays;
  - with Sticky armed, pick pink and click: the new sticky is pink; arm Sticky again: pink is preselected; change a sticky to green in the inspector, arm Sticky: green is preselected; quick-add still copies the source colour;
  - phone 390 × 844: the presets, the eraser from More, the chip row with 44 px targets;
  - shared suite: a highlighter stroke and an erase reach the second client.
- **Each new browser test fails on `41ad234`.** Say so per test.
- **Mutations:** for each item, revert it alone and name the test that fails. Save each diff next to its log.
- **Run all three browser suites on friday** with their configured workers and no retries (worktree `~/prj/t150a`, delete only that). Record the tested SHA at the top of each log, including the `npm run check` log.
- If you change an existing test, list it with the reason, and keep its assertions and inputs; add a new case rather than changing a gesture.

## Rules

- Colours and sizes come only from `@blanco/theme`. New copy goes in the Copy table. Shortcut labels come from one place (`chrome-actions.ts` / `board-shortcuts.ts`).
- No module-level mutable state (hard rule 3); every listener returns a cleanup (hard rule 4). Drag previews never enter history (hard rule 6). Public types never mention Konva (hard rule 2). Unknown props on a freehand node survive (hard rule 11).
- Add feature entries to `.claude/feature-map.yaml` for the pen presets, the highlighter, the eraser and colour before placing.
- Commit on `task/150` only. Never push.

## Done when

- `npm run check` passes.
- The new tests pass on the branch and fail on `41ad234`.
- All three browser suites pass.
- The report has before and after screenshots, desktop 1440 × 900: the pen row with presets and the new colours, a red and a blue stroke on the canvas, a highlighter over stickies, the eraser mid-drag with faded strokes, the chip row with Sticky armed, and an exported PNG with a highlighter stroke; phone 390 × 844: the pen row, the eraser in More, the chip row.

Reply `DONE task/150 <sha>`, or `PARTIAL task/150 <sha>` with the items left.
