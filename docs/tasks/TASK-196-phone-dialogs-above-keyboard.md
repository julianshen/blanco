# TASK-196: keep the other phone dialogs above the keyboard (R8-M)

Approved by the owner on 2026-12-28. Hard rules 3, 4 and 12; Q-02, Q-05, Q-06. Follows TASK-195 (#104).

- **Base:** `origin/main` at `077ccc1` or later. **Branch:** `task/196`. **Report:** `docs/tasks/reports/TASK-196-<agent>.md`. **Evidence:** `/tmp/blanco-task196-evidence/`.
- Use one commit for each item.

Measured in TASK-195 at 393 × 852, in Playwright WebKit and Chromium, with a simulated keyboard whose top edge is at y 516. Values are dialog bounds. None of these dialogs moved for the keyboard, with or without a `visualViewport.offsetTop` of 60.

| Dialog                | Where                                                          | Bounds  | Field   |
| --------------------- | -------------------------------------------------------------- | ------- | ------- |
| Link to URL           | `packages/react/src/object-link-dialog.tsx`                    | 289–563 | 354–402 |
| Link to object search | same file                                                      | 293–559 | 358–406 |
| Command palette       | `packages/react/src/command-palette.tsx`                       | 170–852 | 260–304 |
| Start page Rename     | `apps/demo/src/start-page.tsx`                                 | 316–536 | 407–451 |
| Shared Versions       | `apps/demo/src/shared-versions.tsx`, `shared-versions.css:128` | 525–772 | 627–671 |

## 1. The dialogs above

**Required behaviour in the phone layout,** for each dialog in the table:

- With the keyboard open, the whole dialog sits inside the visible area, also when `offsetTop` is not 0. A dialog that belongs to a board stays inside the visible part of that board, including a split view pane and a board shorter than the window.
- If it is taller than that area, it scrolls inside. The focused field stays in view, and every control can be reached. In the palette and the Link search, the results list scrolls and the active option stays in view.
- With the keyboard closed, position and look are unchanged. Desktop is unchanged.
- It clears the top and bottom safe areas, and targets stay at least 44 × 44 px.
- Opening, resizing and closing the keyboard move neither focus nor typed values. What each dialog focuses on opening stays as it is.
- When a component unmounts, its listeners and observers are gone.

**How:**

- Reuse what TASK-195 added in `packages/react/src/phone-layout.ts` (`usePoseDialogLayout`) rather than writing a second version of the same measurement. Generalise it if needed, and keep the Size dialog's geometry exactly as it is.
- Do not add or change a public export of `@blanco/react`. The demo's own dialogs use a helper inside `apps/demo`. `shared-comments.tsx` already has one, `useSheetViewport`: share it if that keeps the comment panel's positions unchanged.

**Also check** the board name field in the phone header and the shared Share dialog, whose link field is read-only. Record their positions. Fix neither here.

## 2. Size jumps back to its field

`usePoseDialogLayout` scrolls the focused input back into view on every height change, even when the user has scrolled past it. Measured in both engines by the TASK-195 verifier: in the lower split pane with W focused and the dialog scrolled to Close, moving the visible bottom edge from 516 to 526 moves `scrollTop` from 228 to 169, and Close ends mostly hidden.

- Reveal the focused field after a height change only if it was visible in the dialog before that change. Otherwise leave the scroll position alone.
- Opening the keyboard on a visible field must still keep that field in view.
- The same rule applies to the dialogs in item 1.

## Tests, red first

- Browser tests at 393 × 852 for each dialog in the table: keyboard open, a non-zero `offsetTop`, and the keyboard closing again. Add a height of 667 for at least the palette and Versions, and a split view lower pane for Link and the palette.
- A browser test for item 2 that fails on `077ccc1`.
- Run the new tests in Playwright WebKit too and put the result in the evidence. Do not make CI depend on WebKit.
- The TASK-167 and TASK-195 tests stay green and unedited.

## Evidence

Before and after screenshots at 393 × 852 in WebKit and Chromium of each dialog with the keyboard open, and one of each with it closed. A table of bounds before and after.

## Stop and reply `PARTIAL` if

- a fix needs a change to a public type or export, or a different design such as turning a dialog into a sheet;
- one dialog needs much more than placement. Finish the others and report what you measured.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off.
- Work on the Mac in your own worktree: `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t196 -b task/196 origin/main`, then `npm ci` inside it. Never edit or switch branches in `~/prj/blanco`.
- Commit on `task/196` only, and never push.
- Run focused lint on new test files before the gate.
- Before the gate, review your own diff for regressions next to each change.
- In the report, mark each claim as observed or inferred, and say which tests were red before the change.
- Say "not verified" for physical phones, real IME and screen readers.
- **Gate:** `npm run check` with the CI lint heap setting from `.github/workflows/ci.yml`, then the three browser suites one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log, and run them on the committed tree. If a fix follows the gate, rerun the full gate, or say in the report exactly which suites were not rerun. Report every failure you saw, including ones that passed on a rerun.

Reply `DONE task/196 <sha>` or `PARTIAL task/196 <sha>` with the reason.
