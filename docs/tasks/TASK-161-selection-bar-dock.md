# TASK-161: The selection bar never sits under the dock (R4-E)

Polish round 4, ballot item B13, voted 10/12 (`reports/review7/TALLY.md`).

- **Base:** `main` at `9253867`. **Branch:** `task/161`. **Report:** `docs/tasks/reports/TASK-161-<agent>.md`.

## The problem

Codex found this in review 7 (finding codex-01, `reports/review7/codex.md`, screenshot `desktop-dock-obscures-actions.png` in `/tmp/review7-codex/` on friday):

1. At 1440 × 900, place two stickies.
2. Shift-select both and choose Align → Top.
3. Try to click Selection actions.

The whole 40 × 40 Selection actions button, at (722, 844), lay inside the dock (503, 838, 434 × 50). The dock took the click, although there was open canvas beside the selection.

`useSelectionPlacement` in `packages/react/src/floating-placement.ts:249-321` already limits the bar to above `dockTop`, so the bug lies in when or how that runs. Possible causes:

- the placement isn't recomputed after Align moves the selection without changing it;
- the dock's size changes after the placement is measured;
- the fallback at `selection-bar.tsx:338-342` is used.

## What to do

- **Reproduce first** with real input, and write the browser test from those steps. The test must fail on `9253867`.
- **Find and fix the cause.** The bar's buttons must never overlap the dock, the history tools, the zoom tools or the minimap, after any of:
  - Align and Distribute;
  - nudging with the arrow keys;
  - undo and redo;
  - a camera move (pan, zoom, Fit);
  - a window resize;
  - opening or closing the pen row, which changes the dock's width.
- If no position avoids every obstacle, choose the least bad one, and keep every button clickable: `elementFromPoint` at each button's centre returns that button.

## Tests

Browser tests at 1440 × 900 with real input, mutation-tested:

- The steps above: after Align → Top, Selection actions is clickable and opens its menu.
- A selection near the bottom edge: after each action in the list above, no selection bar button intersects the dock, history, zoom or minimap boxes.
- Mutation: drop the dock from the obstacle list, or skip the recompute you add, and show the tests fail.

## Evidence

- Screenshots before and after, at 1440 × 900, of the Align case.
- Full gate on friday: `npm run check` and all three browser suites, with no retries. Use worktree `~/prj/t161a`, fetch your bundle into `refs/remotes/mac/t161`, and delete only that worktree. Put the tested SHA at the top of each log.

## Rules

- Only `floating-placement.ts`, `selection-bar.tsx`, their tests and the new browser test.
- Don't touch `phone-toolbar.tsx`, `phone-styles.ts` (TASK-158), `pen-panel.tsx` or the pen part of `board-chrome.tsx` (TASK-159), or `packages/konva` (TASK-157).
- Colours and sizes come only from `@blanco/theme`. The hard rules in `CLAUDE.md` apply.
- Commit on `task/161` only, and never push.

Reply `DONE task/161 <sha>` or `PARTIAL task/161 <sha>`.
