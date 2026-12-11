# TASK-148: Alignment guides, quick-add, next sticky, tidy handles (R3-A)

Polish round 3 (`POLISH-ROUND-3.md`), task R3-A, phase 1.

- **Base:** `main` at `d447682`. **Branch:** `task/148`. **Report:** `docs/tasks/reports/TASK-148-codex.md`.
- **Agent:** Codex.
- **Order:** do the items in the order below; they are ordered by priority. Commit each numbered item on its own, with its tests, once it passes. If your quota is about to run out, stop at a commit boundary and reply `PARTIAL`. Do not stop at a checkpoint for any other reason.

Read first:

- X-01, X-11, X-12 and X-13 in the "Competitor gaps" section of `docs/specs/guide-backlog.md`, and K-04, K-05 and K-06 in its "Conflicts" table;
- the owner decisions in `POLISH-ROUND-3.md` (X-01 on by default; R3-A owns canvas handles and gestures, R3-B owns menus and shortcuts);
- E-02, E-03 and E-05 in `docs/specs/product.md`; Q-06 in the quality spec;
- `docs/design/design-system.md` (selection, handles, toolbar) and `docs/design/tokens.json`.

## Scope fence

R3-B (command palette, context menu, keyboard navigation, layer shortcuts) may run at the same time.
Do not add menus, a context menu or new global shortcuts other than Ctrl/Cmd+Enter in item 3. If you
must touch `board-chrome.tsx` or `canvas-keyboard.tsx`, keep the change small and say so in the report.

## Work, in this order

### 1. X-01: smart alignment guides

- **Behaviour.** While moving or resizing a selection with the pointer, its edges and centres snap to
  the edges and centres of nearby objects, and a guide line is drawn for each axis that snapped.
  - Candidates: the visible siblings of the moved objects (same parent), not the objects being moved
    and not their descendants. Search a bounded neighbourhood through the scene index; do not scan
    all 10,000 objects of the fixture per move.
  - Threshold: a constant number of screen pixels (start at 6 px, `[draft]`, from the theme or the
    generated canvas metrics), so it feels the same at every zoom.
  - At most one snap per axis; the nearest candidate wins, ties go to the edge over the centre.
  - Also snap to equal spacing when the moved object sits between two neighbours in a row or column
    (Miro and FigJam show the gap distance). Show the equal gaps as a marker. If this makes the item too
    large, ship edges and centres first and record equal spacing as left.
  - Resizing snaps the edge being dragged only. Rotated objects use their axis-aligned bounds.
  - Holding Alt (Option) while dragging turns guides off for that gesture.
- **Grid.** When Snap to grid is also on, guides win for the axis they snap; the other axis snaps to the
  grid (owner decision).
- **Setting.** A personal "Alignment guides" switch next to Snap to grid (`board-grid.tsx`), **on by
  default**. Store it the same way as the grid preference: personal, not in the scene, no transaction.
  Add the label to the Copy table.
- **Drawing.** Guide lines go on the overlay layer, 1 screen px, in a theme colour for guides (add a
  token if none fits, via `tokens.json` and the generator). They disappear on release and are never
  exported.
- **Non-drag alternative (hard rule 12).** An arrow-key nudge stops at a guide position it would cross
  within the threshold, so keyboard users can align too. Shift+arrow (large nudge) behaves the same.
- **History.** One gesture is one transaction committed on release (hard rule 6); snapping changes only
  the preview and the final pose.

### 2. X-11: quick-add handles

- A single selected sticky or shape (rectangle, ellipse, diamond) shows a small dot on each of its four
  sides, outside the selection handles. Not on text, sections, pen strokes, connectors or a
  multi-selection, and not while editing.
- Hovering a dot shows a ghost copy beside the object at an even gap (the same gap as Duplicate's grid
  step unless the design system names one). Clicking adds a copy of the object's type and style (not its
  text), selects it and opens its editor. It joins the same section as the source.
- If the spot is occupied, place it at the next free spot in that direction.
- Each dot is a real button with an accessible name ("Add sticky to the right", and so on, in the Copy
  table), reachable with Tab while the object is selected; that is its non-drag path.
- On the phone, the dots are 44 × 44 CSS px touch targets (hard rule 12), or, if that clutters a small
  object, they are hidden on the phone and the report says why, with a screenshot.
- Optional, only if items 1 to 4 are done: also connect the source and the new object with a
  connector (FigJam does). Record it as left otherwise.

### 3. X-12: next sticky from the keyboard

- Ctrl/Cmd+Enter while editing a sticky commits its text, creates the next sticky to its right at the
  same gap as item 2 (or below, if the right is occupied and below is free), with the same colour, and
  opens its editor.
- Plain Enter keeps its current meaning. During IME composition Ctrl/Cmd+Enter does nothing (K-05,
  hard rule 7).
- The commit and the new sticky are separate undo steps, or one, as `E-05` allows; say which in the
  report and test it.
- Add the shortcut to the shortcut sheet and the Copy table.

### 4. X-13: tidy handles on a multi-selection

- When the selection is two or more objects in a single row or column (their bounds overlap on the other
  axis, `[draft]` rule; write it down), show:
  - a bar in each gap; dragging a bar changes all the gaps in the row or column to the same new value;
  - a centre dot on each object; dragging it moves that object to a new position in the order, and the
    others close up at the current gap.
- One gesture is one transaction. Guides from item 1 are off during a tidy gesture.
- **Non-drag path:** the existing `core.arrange.distribute` command plus a "Spacing" number field in the
  selection bar's arrange menu that sets the gap for a row or column. If adding to the arrange menu
  would collide with R3-B, put the field in the inspector for a multi-selection instead and say so.
- Not on the phone in this task; say so in the report.

## Tests

- **Unit tests** for the pure parts: the guide candidate search and snap choice (edges, centres, ties,
  threshold at different zooms, grid interplay), equal spacing, the quick-add free-spot rule, the row or
  column detection and gap redistribution.
- **Browser tests** in `apps/demo/e2e/guides-quickadd-task148.test.ts`, driving real mouse, keyboard
  and touch input:
  - a drag that ends within the threshold of a neighbour's left edge snaps exactly to it, and a guide
    line is drawn during the drag (poll canvas pixels) and gone after release;
  - the same drag with the switch off, and with Alt held, does not snap;
  - a resize snaps the dragged edge;
  - a nudge stops at the guide;
  - one drag is one undo step;
  - quick-add by click on each side, by keyboard (Tab to the dot, Enter), inside a section, and with the
    spot occupied;
  - Ctrl/Cmd+Enter creates and opens the next sticky; plain Enter does not;
  - tidy: dragging a gap bar evens the gaps in one undo step; dragging a centre dot reorders; the
    spacing field does the same without a drag.
- **A performance check:** on the 10,000-object fixture, a 100-move drag with guides on costs no more
  than 2 ms per move above the same drag with guides off (median, measured in the page). Put it next to
  `tools/perf/pen-input.perf.ts`; report the numbers; do not add it to CI.
- **Each new browser test fails on `d447682`.** Say so per test.
- **Mutations:** for each item, revert it alone and name the test that fails. Save each diff next to its
  log.
- **Run all three browser suites on friday** with their configured workers and no retries (worktree
  `~/prj/t148a`, delete only that). Record the tested SHA at the top of each log.
- If you change an existing test, list it with the reason, and keep its assertions.

## Rules

- Colours and sizes come only from `@blanco/theme` or the generated canvas metrics. New copy goes in the
  Copy table.
- No module-level mutable state (hard rule 3). Drag previews never enter history (hard rule 6). Public
  types never mention Konva (hard rule 2).
- Add feature entries to `.claude/feature-map.yaml` for the guides, quick-add, next sticky and tidy.
- Commit on `task/148` only. Never push.

## Done when

- `npm run check` passes.
- The new tests pass on the branch and fail on `d447682`.
- All three browser suites pass.
- The report has before and after screenshots, desktop 1440 × 900: a guide during a drag, the equal
  spacing marker, the settings switch, quick-add dots and the hover ghost, the next sticky, the tidy
  bars and centre dots; phone 390 × 844 for the quick-add dots (or their absence).

Reply `DONE task/148 <sha>`, or `PARTIAL task/148 <sha>` with the items left.
