# TASK-195: keep Size above the phone keyboard, and stop the board shrinking in WebKit (R8-L)

Approved by the owner on 2026-12-28. Hard rule 12; Q-02, Q-05, Q-06.

- **Base:** `origin/main` at `a45199a` or later. **Branch:** `task/195`. **Report:** `docs/tasks/reports/TASK-195-<agent>.md`. **Evidence:** `/tmp/blanco-task195-evidence/`.
- Use one commit for each item. Both may change production code in `packages/react` or `apps/demo`.

The coordinator found both on 2026-12-28 at `a45199a`, with Playwright at 393 × 852 (iPhone 15 preset). The keyboard was simulated by overriding `visualViewport.height`.

## 1. "Position and size" does not move for the keyboard

`.blanco-phone .blanco-pose-dialog` in `packages/react/src/phone-styles.ts` is centred with `top: 50%` on the whole board and ignores `--phone-visual-height` and `--phone-keyboard`, which the phone sheets use.

Observed in WebKit and Chromium with a 336 px keyboard, whose top edge is at y 516: the dialog spans y 267–585, Apply spans 481–525 and Close spans 525–569. Apply is mostly covered and Close is hidden. Enter still applies the change.

**Required behaviour:**

- With the keyboard open, the whole dialog sits inside the visible area, also when `visualViewport.offsetTop` is not 0. If it is taller than that area, it scrolls inside, and the focused field, Apply and Close can all be reached.
- With the keyboard closed, its position and look are unchanged.
- It clears the top and bottom safe areas. Targets stay at least 44 × 44 px.
- Opening Size still focuses the heading (TASK-167), and opening or closing the keyboard moves neither focus nor typed values. Desktop is unchanged.
- Check the other phone dialogs that contain a text or number field the same way. List each one with its measured position. Fix one here only if the same rule fixes it; otherwise report it.

**Tests, red first:** browser tests at 393 × 852 and at a short height such as 667, with the simulated keyboard, a non-zero `offsetTop`, and the keyboard closing again.

## 2. The board root shrinks to 48 px after a delete in WebKit

Steps: open a blank board, add an object, tap it, open **More selection actions**, tap **Delete**.

Observed in Playwright WebKit (build 2388, version 27.2) in every run:

- `.blanco-root` goes from 852 px to 48 px tall, while its parent `.demo-view` stays at 852 px. It was still 48 px after a tap on the canvas.
- `notify.tsx` places "Deleted 1 object · Undo" against that box, so it sits at y −76, above the screen, for as long as it was watched (about 3.5 s). A forced relayout moves it to y 728.
- Deleting with the Delete key at 1280 px, and Undo from the phone dock, did not shrink the board.

Not reproduced in Chromium, or in 7 runs of real Safari 27.2 on the Mac with the same steps in a 393 × 760 frame. A real iPhone is unknown.

**Find the cause first.** It looks like `height: 100%` on `.blanco-root` resolving against a stale size in the grid, but that is inferred. Say which change to the page triggers it, and whether other actions that close a phone menu or sheet, or show a message, do the same.

**Required behaviour:**

- The board and stage keep their full height through the steps above, and the message and its Undo are on screen and clear of the dock.
- Fix the layout, not the symptom: no forced relayout, timer or browser sniffing, and no clamp in `notify.tsx` that hides a wrong board height.
- Layout is unchanged in Chromium, on desktop, in split view, and for a host that gives the board its own size (`packages/react` is an SDK).

**Tests, red first:** CI installs only Chromium, so do not make CI depend on WebKit. Put a WebKit before-and-after run in the evidence, at least 10 runs each, and add a Chromium test that guards the layout. Say plainly in the report that CI cannot catch this WebKit case.

## Evidence

Before and after screenshots at 393 × 852 in WebKit and Chromium: Size with the keyboard closed and open, and the message after Delete.

## Stop and reply `PARTIAL` if

- either item needs a change to a public type, or a different design such as turning Size into a sheet;
- you cannot find the cause of item 2, or the only fix that works is one ruled out above. Finish item 1 and report what you measured.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off.
- Work on the Mac in your own worktree: `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t195 -b task/195 origin/main`, then `npm ci` inside it. Never edit or switch branches in `~/prj/blanco`.
- Commit on `task/195` only, and never push.
- Run focused lint on new test files before the gate.
- Before the gate, review your own diff for regressions next to each change.
- In the report, mark each claim as observed or inferred, and say which tests were red before the change.
- Say "not verified" for physical phones, real IME and screen readers.
- **Gate:** `npm run check` with the CI lint heap setting from `.github/workflows/ci.yml`, then the three browser suites one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log, and run them on the committed tree. If a fix follows the gate, rerun the full gate, or say in the report exactly which suites were not rerun. Report every failure you saw, including ones that passed on a rerun.

Reply `DONE task/195 <sha>` or `PARTIAL task/195 <sha>` with the reason.
