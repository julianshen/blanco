# TASK-153: Round 3 follow-ups and owner decisions

Polish round 3 (`POLISH-ROUND-3.md`), clean-up after R3-E. The owner decisions are in "Owner decisions after the round (2026-12-12)" there.

- **Base:** `main` at `79bc488` (round 3 merged). **Branch:** `task/153`. **Report:** `docs/tasks/reports/TASK-153-codex.md`.
- **Agent:** Codex.
- **Order:** do the groups in the order below. Commit each numbered item on its own, with its tests, once it passes. If your quota is about to run out, stop at a commit boundary and reply `PARTIAL`. Do not stop at a checkpoint for any other reason.

Read first: the "Follow-ups" sections of PRs #20 to #24 (`gh pr view <n>` on friday, or the reports `docs/tasks/reports/TASK-148-codex.md` to `TASK-152-codex.md`), `CLAUDE.md` (hard rules, contracts-draft rule), and `docs/design/design-system.md` for each component you touch.

## Scope fence

Only the items below. No new features. Each fix keeps the existing tests' assertions and inputs; add a new case rather than changing a gesture. A `contracts-draft` change goes in the same commit as the declaration or rule it matches.

## Group A: owner decisions

1. **Pen style button (#22).** On the phone, the button that opens the sheet with width and colour is labelled "Pen style" (Copy table), with an accessible name to match. The presets stay in the row.
2. **Freehand allowed keys (#22).** `core.freehand` validation checks an allowed-key list again (`checkAllowedKeys`, as the other core shapes do), including `highlighter`. Update the contracts-draft schema in the same commit. Existing boards with only known keys still load; add a rules test that an unknown key is rejected and a load test that a stored stroke with known keys passes.
3. **Link icon outside the object (#24).** The link icon is smaller `[draft: a token-sized icon of about 16 px with a 24 px hit area on desktop, 44 px on phone]` and sits just outside the object's top-right corner. It is always shown at every zoom, never overlaps the object's own box, and a click on the object never opens the link. Remove the small-object hiding rule. Keep the "Open link" selection-bar path. Update the browser tests (the small linked rectangle case now expects the icon visible outside the box and a click on the box selecting it).
4. **Scroll wheel setting for all boards (#23).** The Trackpad/Mouse choice is one personal setting, not per board: choose Mouse on one board and a second board opens in Mouse. Migrate an existing per-board choice by reading it once if no global value exists `[draft]`. Two editors on one page still each read the setting through their own options (hard rule 3). Browser test across two boards and a reload.

## Group B: follow-ups

5. **Palette (#21).**
   - The desktop palette shows a host's phone plugin tools instead of dropping them; filter only duplicates of insert entries.
   - Every palette row carries a stable command or tool ID used for de-duplication and React keys, not its label.
   - The palette tokens cite a spec or design ID rather than "TASK-149".
6. **Move to frame (#21).** Desktop "Move to frame…" from the palette or menu opens a frame picker (reuse the "Connect to…" or section picker), not the whole Selection actions menu, and does not close an already open menu.
7. **Export problem codes (#21).** A unit test that export and Copy as PNG errors keep their problem code through `onProblem`; the clipboard-denial browser test asserts the code.
8. **Reading-order cache (#21).** In shared mode with pending changes, the canvas keyboard's reading-order cache does not miss on every key press (key it on the confirmed scene plus pending IDs, or similar). Unit test.
9. **Minimap and the selection bar (#23).** The selection bar and floating menus treat the minimap as covered only where it is, not across the whole width: a low object on the left keeps its bar below. Browser test.
10. **Viewport API (#23).** Tag `Editor.subscribeViewport` `[draft]` like its neighbours, and make Fit notify viewport listeners once, not twice. Unit test.
11. **Theme values (#22, #20).** Replace the `70vw` and `* 9` literals in `colour-picker-styles.ts` with theme tokens. Give highlighter colours a name table from the Copy table instead of slicing token names. Give the two R3-A tokens (`canvas.guide.lineWidth`, `selection.previewOutline`) their design-system citation.
12. **Missing tests (#20, #23).** A unit test for Tab from a pointer-selected shape to the quick-add buttons in `canvas-keyboard.tsx`; browser cases for the size readout while drag-creating a section and a text box.

## Tests and gates

- Every behaviour change (items 1, 3, 4, 5, 6, 9) has a browser test that fails on `79bc488`; say so per test. Items 2, 7, 8, 10, 11 and 12 need unit or test-only changes.
- Mutations for items 2, 3, 4 and 9: revert each alone and name the failing test; save the diff next to its log.
- Run `npm run check` and all three browser suites on friday with their configured workers and no retries (worktree `~/prj/t153a`, delete only that). Record the tested SHA at the top of each log.
- Before and after screenshots, desktop 1440 × 900: the link icon outside a sticky and a small rectangle at 25% zoom, the selection bar beside an open minimap, the Move to frame picker; phone 390 × 844: the Pen style button, the link icon.

## Rules

- Colours and sizes come only from `@blanco/theme`; new copy goes in the Copy table.
- No module-level mutable state (hard rule 3); every listener returns a cleanup (hard rule 4).
- Update `.claude/feature-map.yaml` entries you change.
- Commit on `task/153` only. Never push.

Reply `DONE task/153 <sha>`, or `PARTIAL task/153 <sha>` with the items left.
