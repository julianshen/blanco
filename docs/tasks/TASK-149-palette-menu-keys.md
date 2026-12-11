# TASK-149: Command palette, context menu, spatial keys, layer and size shortcuts (R3-B)

Polish round 3 (`POLISH-ROUND-3.md`), task R3-B, phase 1.

- **Base:** `main` at `ea6f5ec` (R3-A merged). **Branch:** `task/149`. **Report:** `docs/tasks/reports/TASK-149-codex.md`.
- **Agent:** Codex.
- **Order:** do the items in the order below; they are ordered by priority. Commit each numbered item on its own, with its tests, once it passes. If your quota is about to run out, stop at a commit boundary and reply `PARTIAL`. Do not stop at a checkpoint for any other reason.

Read first:

- X-02, X-05, X-06 and X-14 in the "Competitor gaps" section of `docs/specs/guide-backlog.md`;
- the owner decisions in `POLISH-ROUND-3.md` (X-02: commands and tools only, last row "Search board for '…'"; R3-B owns menus and shortcuts);
- E-01, E-02, E-03 in `docs/specs/product.md`; Q-03, Q-04 and Q-06 in the quality spec;
- `docs/design/design-system.md` (menus, popovers, shortcut sheet, Copy table), `packages/react/src/ui/` (shared menu, popover, tooltip, input), `packages/react/src/board-shortcuts.ts`, `shortcut-sheet.tsx`, `board-search.tsx` and `selection-bar.tsx`.

## Scope fence

R3-A (merged) owns canvas handles and gestures: do not change `quick-add.tsx`, `tidy-handles.tsx`, the guide code in `geometry`/`editor`, or the stage. Every new action must be a call to an existing command id (`core.*`) through `editor.execute`, with the same availability checks the selection bar uses (`availability.ts`). If an action has no command yet, add the command in `packages/editor` with unit tests first, in its own commit.

## Work, in this order

### 1. X-02: command palette

- **Open.** Ctrl/Cmd+K opens a modal palette from anywhere on the board, except while a text field or IME composition has focus (K-05, hard rule 7). Also reachable from the board "…" menu ("Command palette…") so it has a non-shortcut path. Escape closes it and returns focus to where it was.
- **Content.** Commands and tools only (owner decision): every tool, and every command that the selection bar, board menu, zoom menu and shortcut sheet offer (for example "Sticky", "Align left", "Fit board", "Bring to front", "Lock", "Duplicate", "Export…", "Undo"). Each row shows its label and its shortcut, if any, from one source of truth (`board-shortcuts.ts`; do not duplicate key strings). Rows that are unavailable for the current selection or role are not shown (or shown disabled with the reason; pick one and say which).
- **Search.** Case-insensitive fuzzy match on the label and on a few synonyms per row `[draft]` (for example "note" finds Sticky). Results update as you type; ↑/↓ move, Enter runs, mouse click runs. The **last row is always "Search board for '…'"** with the typed text, which opens the existing board Search with that text. Board content never appears in the palette.
- **Run.** Running a row closes the palette, then executes against the current selection, with focus going where that command normally sends it. A failed command reports its problem through the existing `onProblem` path.
- **Accessibility.** Combobox pattern: input with `role="combobox"`, a `listbox` of options, `aria-activedescendant`, announced result count. Use the shared `ui/` primitives and theme tokens.
- **Phone.** The palette opens from the phone "More" menu as a full-width sheet with 44 px rows (hard rule 12); no shortcut needed on phone.

### 2. X-14: canvas context menu

- **Open.** Right-click on an object, on a selection, or on empty canvas; the Menu key or Shift+F10 opens it for the current selection at the selection's anchor. On phone, a long press (about 500 ms `[draft]`, cancelled by movement beyond the touch slop) on an object opens the same items as a sheet, unless an existing long-press behaviour already owns that gesture; if so, skip phone and say why.
- **Items for an object or selection.** Copy, Paste, Duplicate, Copy as PNG, Export selection…, Bring to front, Bring forward, Send backward, Send to back, Lock / Unlock, Delete. Each shows its shortcut. Right-clicking an unselected object selects it first (Miro, FigJam).
- **Items for empty canvas.** Paste (at the pointer), Select all, Fit board, and the palette entry.
- **Copy as PNG.** Render the selection with the existing PNG export path at 1× and write it to the clipboard (`ClipboardItem`). If the browser refuses, show the existing problem toast with a Copy table message; do not fall back silently.
- **Rules.** Same availability as the selection bar (a locked object offers Unlock, not Delete; a viewer sees only Copy and Export). It is a real menu (`role="menu"`, arrow keys, Escape, focus return) built on `ui/menu.tsx`. It flips to stay on screen. The browser's own context menu stays available inside text fields.

### 3. X-05: spatial keyboard navigation

- Ctrl/Cmd+arrow selects the nearest object in that direction from the current selection's centre `[draft rule; write it down]`: candidates are siblings whose centre lies in the 90° cone of the arrow; pick the smallest distance, weighting the off-axis distance (for example `d_along + 2·d_across`). With nothing selected it selects the object nearest the view centre. The camera reveals the new selection if it is off screen (use `revealAxis`). Focus stays on the canvas; the screen reader announces the new selection the same way Tab does.
- Ctrl/Cmd+Shift+↓ enters the selected group or section (selects its first child by reading order), and Ctrl/Cmd+Shift+↑ exits to the parent, using `core.group.enter` and `core.group.exit`.
- Plain arrows keep their current meaning (object focus order, and nudge for a pointer selection). Check that no browser or OS shortcut is taken on Windows, Linux and macOS (for example Ctrl+arrow word jumps only inside text fields), and that none of this fires inside a text field.

### 4. X-06: layer and size shortcuts

- Layer order: Ctrl/Cmd+] forward, Ctrl/Cmd+[ backward, Ctrl/Cmd+Shift+] to front, Ctrl/Cmd+Shift+[ to back (Figma and FigJam). Through `core.arrange.order`.
- Size: Ctrl/Cmd+Shift+. grows and Ctrl/Cmd+Shift+, shrinks the selection by 10% `[draft]` around each object's centre, one transaction per key press, respecting each shape's minimum size and locked objects. Freehand strokes scale too. Text objects change their box, not the font (X-16 is later).
- Add all of them to the shortcut sheet, the palette rows and the Copy table.

## Tests

- **Unit tests** for the pure parts: palette ranking (exact, prefix, fuzzy, synonyms, the fixed last row), availability filtering, the spatial-nearest rule (cones, ties, empty selection), size stepping (minimums, rotation, locks).
- **Browser tests** in `apps/demo/e2e/palette-menu-task149.test.ts`, driving real keyboard, mouse and touch input:
  - Ctrl/Cmd+K, type "align le", Enter aligns two selected objects; Escape returns focus; the last row opens Search with the typed text; the palette does not open while editing a sticky;
  - right-click an unselected sticky selects it and shows the menu; Bring to front changes the paint order (pixel check); Duplicate makes one undo step; Copy as PNG puts an image on the clipboard (grant clipboard permissions in the test); a viewer sees the reduced menu (in the shared suite if the demo has no viewer role); Shift+F10 opens it from the keyboard;
  - Ctrl/Cmd+→ selects the right-hand neighbour, Ctrl/Cmd+Shift+↓ / ↑ enter and leave a section;
  - Ctrl/Cmd+] / [ and Shift variants change order; Ctrl/Cmd+Shift+. grows by 10% in one undo step;
  - phone: the palette from More, and the long-press menu if built, with 44 px rows.
- **Each new browser test fails on `ea6f5ec`.** Say so per test.
- **Mutations:** for each item, revert it alone and name the test that fails. Save each diff next to its log.
- **Run all three browser suites on friday** with their configured workers and no retries (worktree `~/prj/t149a`, delete only that). Record the tested SHA at the top of each log, including the `npm run check` log.
- If you change an existing test, list it with the reason, and keep its assertions and inputs; add a new case rather than changing a gesture.

## Rules

- Colours and sizes come only from `@blanco/theme`. New copy goes in the Copy table. Shortcut labels come from one place.
- No module-level mutable state (hard rule 3); every listener returns a cleanup (hard rule 4). Public types never mention Konva (hard rule 2).
- Add feature entries to `.claude/feature-map.yaml` for the palette, the context menu, spatial navigation and the layer and size shortcuts.
- Commit on `task/149` only. Never push.

## Done when

- `npm run check` passes.
- The new tests pass on the branch and fail on `ea6f5ec`.
- All three browser suites pass.
- The report has before and after screenshots, desktop 1440 × 900: the palette with results and the "Search board" row, the palette with no match, the object context menu, the empty-canvas menu, a viewer's menu, the shortcut sheet with the new rows; phone 390 × 844: the palette sheet and the long-press menu (or the reason it is absent).

Reply `DONE task/149 <sha>`, or `PARTIAL task/149 <sha>` with the items left.
