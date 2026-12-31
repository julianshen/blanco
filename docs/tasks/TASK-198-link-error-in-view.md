# TASK-198: keep the Link dialog's error in view (R8-O)

Approved by the owner on 2026-12-31. Q-06; `docs/design/screens.md` ("Validation failure: the field keeps the typed value, shows the reason below it"). A follow-up from TASK-196 (#107).

- **Base:** `origin/main` at `4e8b316` or later. **Branch:** `task/198`. **Report:** `docs/tasks/reports/TASK-198-<agent>.md`. **Evidence:** `/tmp/blanco-task198-evidence/`.

`LinkEditor` in `packages/react/src/object-link-dialog.tsx` shows one `<p role="alert">` below the whole form or picker. Measured on the published build of `4e8b316` at 393 wide, the same in Playwright WebKit and Chromium, after typing "not a url" in the URL field and submitting:

| Layout, keyboard edge                   | Visible dialog | Enter: message / field     | Tap Save: message / field   |
| --------------------------------------- | -------------- | -------------------------- | --------------------------- |
| Full board 852, none and 516            | 321 of 321     | in view / in view          | in view / in view           |
| Short host 351 × 621, none and 516      | 321 of 321     | in view / in view          | in view / in view           |
| 393 × 667, none and 331                 | 321 of 321     | in view / in view          | in view / in view           |
| Split view, lower pane, none            | 321 of 321     | in view / in view          | in view / in view           |
| Split view, lower pane, keyboard at 516 | 88 of 321      | **103 px below** / in view | **32 px below** / **above** |

In the failing row the message is 41 px tall in two lines and the field 48 px, so with the gap they do not both fit in 88 px. The same paragraph also shows a refused save from the URL form, from picking an object, and from Remove link. Those were not measured, because nothing in the demo refuses them, but they render in the same place.

## What must hold

1. The reason for a failed URL appears directly below the URL field, as the design says, in every layout and on desktop.
2. When any message appears in this dialog, from any of its four sources, it is fully inside the visible part of the dialog without the user scrolling. This holds for Enter and for tapping Save, with and without the keyboard, in the layouts above.
3. When the field and its message both fit, both are fully visible. When they do not, the message is fully visible and the field's lower edge stays in view above it. Typing clears the message, as now, and the field is fully visible again without a jump of the rest of the dialog.
4. The message stays in view through a change of the visible area: the keyboard closing and opening again, and `offsetTop` 0 and 90. It must not fight `revealFocus` and `visibleFocus` in `packages/react/src/phone-layout.ts`: no scroll position that flips between two values on repeated viewport events.
5. The message is still announced once as an alert, the field keeps `aria-invalid`, and it is tied to its message for assistive technology. Focus is not moved by showing the message.
6. A deliberate scroll by the user after the message appeared is kept, as TASK-196 does for Cancel.

Keep the copy, the public types and the exports of `@blanco/react` as they are. With no error showing, the dialog looks and measures as it does today.

## Out of scope

- At 393 × 667 the keyboard can cover the whole lower pane.
- Lower-pane Link search keeping some scroll after the keyboard closes.
- A focused Link result whose list is scrolled out of the dialog.

## Tests, red first

- Browser cases in a new `apps/demo/e2e/link-error-task198.test.ts`, using the keyboard helper pattern of `phone-dialogs-task196.test.ts`: the failing row by Enter and by Save, then keyboard closed and reopened with the message showing, then typing to clear it. Add one full-board case and one desktop case for item 1.
- A test at the level that suits it for a refused save in the picker and for a refused Remove link, showing the message in view in the 88 px case.
- All 23 cases in `phone-dialogs-task196.test.ts` stay green and unchanged. If one has to change, name it in the report first.
- Run the new browser cases in Playwright WebKit too and put the result in the evidence. Do not make CI depend on WebKit.

## Evidence

Screenshots at 393 × 852 in WebKit and Chromium of the failing row before and after, by Enter and by Save, and one of the full board. A before and after table of the rows above.

## Stop and reply `PARTIAL` if

- a fix needs a change to a public type or export;
- item 3 or 4 cannot hold together with the TASK-196 behaviour. Report what you measured.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off.
- Work on the Mac in your own worktree: `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t198 -b task/198 origin/main`, then `npm ci` inside it. Never edit or switch branches in `~/prj/blanco`.
- Commit on `task/198` only, and never push.
- Run focused lint on new test files before the gate.
- Before the gate, review your own diff for regressions next to each change.
- In the report, mark each claim as observed or inferred, and say which tests were red before the change.
- Say "not verified" for physical phones, real IME and screen readers.
- **Gate:** `npm run check` with the CI lint heap setting from `.github/workflows/ci.yml`, then the three browser suites one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log, and run them on the committed tree. If a fix follows the gate, rerun the full gate, or say in the report exactly which suites were not rerun. Report every failure you saw, including ones that passed on a rerun.

Reply `DONE task/198 <sha>` or `PARTIAL task/198 <sha>` with the reason.
