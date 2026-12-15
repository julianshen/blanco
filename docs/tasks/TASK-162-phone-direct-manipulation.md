# TASK-162: Phone direct manipulation (R4-F)

Polish round 4, ballot item B09, voted 11/12 (`reports/review7/TALLY.md`). These are the owner's main phone complaints from review 7: note 1, "cannot resize, cannot touch the dot", and note 3, "double-tap does not edit".

- **Base:** `main` at `faa2d76`. **Branch:** `task/162`. **Report:** `docs/tasks/reports/TASK-162-<agent>.md`.

## The problem

Confirmed in review 7 by Claude, OpenCode, Codex and Antigravity (`reports/review7/`):

1. **Drag:** in Select mode, a drag that starts on an unselected object does nothing, and it doesn't pan either. You must tap to select first, then drag.
2. **Double-tap:** a double-tap on a sticky or shape label only selects. It never opens the label editor. Desktop double-click does edit.
3. **Resize:** a selected object has no resize handles. The only resize path is Size (TASK-158) or Details → Position and size.
   - TASK-155 once added phone handles without being asked for them, and they were reverted to keep that task in scope (`reports/TASK-155-codex.md`). The owner accepted them for round 4 on 2026-12-14.
4. **Add dots:** the purple add dots have 44 × 44 hit areas but look about 8 px across. One sat off screen at x = −26.

Phone gestures live in `packages/react/src/phone-interaction.ts`, with the `tap` handler around line 356 and the gesture code around line 590, and in `packages/react/src/phone-touch.ts`.

## What to do

- **Press-and-drag moves an object** in Select mode, even when it isn't selected. The object becomes selected. A drag on empty canvas keeps its current behaviour. Hard rule 6: the drag preview stays out of history, and one gesture is one transaction on release. Two-finger pinch and pan must keep working.
- **Double-tap edits in place.** A double-tap on a sticky, shape or text opens its label editor on the canvas, the same editor desktop double-click uses. Don't open a separate sheet. The on-screen keyboard must not cover the text being edited, if the layout allows.
- **Resize handles** on a selected object:
  - corner handles with 44 × 44 hit areas (hard rule 12);
  - handle hit areas must not overlap the link icon (see the TASK-155 test) or each other on small objects; for very small objects, show fewer handles or place them outside the bounds;
  - Size and Position and size stay as the non-drag alternative.
- **Add dots:** visibly larger, with sizes from `@blanco/theme` (add a token if needed, with a spec citation), and kept inside the visible viewport.
- **Desktop stays unchanged.**

## Tests

Browser tests at 390 × 844 with touch input (`hasTouch`, CDP touch events for multi-touch). Each must fail on the base and be mutation-tested:

- Drag an unselected sticky 100 px: it moves by about 100 px, is selected, and one undo puts it back.
- A two-finger pinch still zooms, and a one-finger drag on empty canvas still does what it does on base.
- Double-tap a sticky label: the editor opens; type, confirm, and the label is saved.
- Select a rectangle and drag its bottom-right handle: W and H change. Every handle is at least 44 × 44, and no handle overlaps the link icon on a linked object.
- Add dots: every dot is inside the viewport and measures at least the new visible size.

## Evidence

- Phone screenshots before and after: a selected sticky, a selected linked rectangle, and the label editor open.
- A short screen recording or trace of a drag and a resize.
- Full gate on friday: `npm run check` and all three browser suites, with no retries. Use worktree `~/prj/t162a`, fetch your bundle into `refs/remotes/mac/t162`, and delete only that worktree. Put the tested SHA at the top of each log.
- State plainly that touch feel, the on-screen keyboard and safe areas on a real iPhone are not verified.

## Rules

- Phone interaction files, phone styles, the selection handle code that the phone needs, and tests. Desktop pointer behaviour must not change; existing desktop tests stay green.
- Colours and sizes come only from `@blanco/theme`. The hard rules in `CLAUDE.md` apply.
- Commit on `task/162` only, and never push.

Reply `DONE task/162 <sha>` or `PARTIAL task/162 <sha>`.
