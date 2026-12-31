# TASK-199: open Board actions in place while the name field is open (R8-P)

Approved by the owner on 2027-01-01. Hard rule 3; Q-06. A follow-up from TASK-197 (#110).

- **Base:** `origin/main` at `0e5c6db` or later. **Branch:** `task/199`. **Report:** `docs/tasks/reports/TASK-199-<agent>.md`. **Evidence:** `/tmp/blanco-task199-evidence/`.

When the board name field in the header is open and the user presses Board actions, the menu is drawn against the trigger's old position and moves a moment later. Measured on the published build of `0e5c6db` by sampling each animation frame, left edges in CSS px:

| Size, engine      | Name field    | Trigger before → after | Menu first → final | Page error |
| ----------------- | ------------- | ---------------------- | ------------------ | ---------- |
| Phone, Chromium   | not open      | 174                    | 93                 | none       |
| Phone, Chromium   | unchanged     | 237 → 174              | 157 → 93           | none       |
| Phone, Chromium   | "Trip" typed  | 237 → 109              | 157 → 29           | yes        |
| Phone, Chromium   | 29 characters | 237 → 276              | 157 → 176          | yes        |
| Phone, WebKit     | unchanged     | 276 → 174              | 176 → 93           | none       |
| Phone, WebKit     | "Trip" typed  | 276 → 109              | 176 → 29           | yes        |
| Phone, WebKit     | 29 characters | 276 → 276              | 176                | none       |
| Desktop, Chromium | unchanged     | 408 → 344              | 328 → 264          | none       |
| Desktop, Chromium | "Trip" typed  | 408 → 266              | 328 → 186          | yes        |
| Desktop, WebKit   | unchanged     | 452 → 344              | 372 → 264          | none       |
| Desktop, WebKit   | "Trip" typed  | 452 → 266              | 372 → 186          | yes        |

The page error is "ResizeObserver loop completed with undelivered notifications." After Enter, or with the field never opened, the menu opens in its final place with no error. With a typed name the menu is up for one frame while the field is still open. An empty name, a slow save and a failed save were not measured.

There are two symptoms, and each has its own acceptance:

- **The jump** happens whenever the field is open, changed or not.
- **The page error** happens only when the name changed and the trigger moved.

Inferred cause, for you to confirm: the field closes on the same click that opens the menu (`leave` in `HeaderTitle`, `packages/react/src/board-chrome.tsx`), and the menu's placement (`useMenuPlacement` in `packages/react/src/ui/menu.tsx`, `observePlacement` in `packages/react/src/floating-placement.ts`) measures again one animation frame after the header changes.

## What must hold

1. In every painted frame in which the Board actions menu is visible, it sits against the trigger's position in that frame. This holds on phone and desktop, in Chromium and WebKit, with the name unchanged, changed to shorter, changed to longer, and empty.
2. Pressing Board actions with the field open raises no page error.
3. The menu opens on that press without waiting for the save. If the save is slow, the menu is already open, and when the field closes and the trigger moves, the menu is against the new position in the same painted frame. If the save fails, the field stays open with its error, as now, and the menu stays against the trigger.
4. TASK-197 stays as it is: the trigger does not move during the press, the press opens the menu, a changed name is written once and survives a reload, an empty or unchanged name writes nothing, focus goes to the menu and is not pulled back, and a failed save keeps the draft.
5. Other menus and floating surfaces that use `floating-placement.ts` (selection bar, notices, quick add, phone workspace, search and section chips) place themselves as they do today. If the fix belongs in shared placement code, list each caller in the report and say how you checked it.

Do not change the header's layout, the copy, or a public type or export of `@blanco/react`.

## Out of scope

The other ResizeObserver loop errors in the suite logs, near the selection dock and a table test. Say in the report whether they share this cause, and leave them.

## Tests, red first

- Browser cases in a new `apps/demo/e2e/board-actions-menu-task199.test.ts` for the rows above plus an empty name, at 393 × 852 and 1280 × 800. Record the trigger and menu rectangles after each paint from before the press until the menu has settled, for example from a task posted inside `requestAnimationFrame`. A read inside `requestAnimationFrame` itself runs before that frame's layout and observers, so it can miss the bug or fail a correct fix. Assert alignment in every recorded frame with a visible menu and zero page errors. Use no time thresholds.
- The same check with a slow save (`delayWrites` and `releaseWrites` on `window.__blancoTest`) and with a refused write, as `board-name-blur-task197.test.ts` does.
- Each new case must be red on the base in five runs out of five before the fix. If one is not, say so and explain what it then proves.
- `board-name-task197.test.ts`, `board-name-blur-task197.test.ts`, `header-title.test.tsx` and `header-title-blur.test.tsx` stay unchanged and green. If one has to change, name it in the report first.
- Run the new browser cases in Playwright WebKit too and put the result in the evidence. Do not make CI depend on WebKit.

## Evidence

A before and after table of the rows above from your own frame records, in both engines. Screenshots add little for a one-frame fault, so none are needed.

## Stop and reply `PARTIAL` if

- a fix needs a change to a public type or export, or to the header's layout;
- item 1 cannot hold together with item 4. Report what you measured.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off.
- Work on the Mac in your own worktree: `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t199 -b task/199 origin/main`, then `npm ci` inside it. Never edit or switch branches in `~/prj/blanco`.
- Commit on `task/199` only, and never push.
- Run focused lint on new test files before the gate.
- Before the gate, review your own diff for regressions next to each change.
- In the report, mark each claim as observed or inferred, and say which tests were red before the change.
- Say "not verified" for physical phones, real IME and screen readers.
- **Gate:** `npm run check` with the CI lint heap setting from `.github/workflows/ci.yml`, then the three browser suites one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log, and run them on the committed tree. If a fix follows the gate, rerun the full gate, or say in the report exactly which suites were not rerun. Report every failure you saw, including ones that passed on a rerun.

Reply `DONE task/199 <sha>` or `PARTIAL task/199 <sha>` with the reason.
