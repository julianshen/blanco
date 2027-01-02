# TASK-200: 16 px text in every phone text field (R8-Q)

Approved by the owner on 2027-01-02. Q-05, Q-06. Grew out of a follow-up in #107.

- **Base:** `origin/main` at `731be1c` or later. **Branch:** `task/200`. **Report:** `docs/tasks/reports/TASK-200-<agent>.md`. **Evidence:** `/tmp/blanco-task200-evidence/`.

iOS Safari zooms the page when a field with text under 16 px gets focus. `docs/design/design-system.md` already says "Phone inputs are at least 16 px so the browser does not zoom the page on focus", and the `input.phone` token exists for it. Some fields miss the rule.

Observed on the published site in iOS 26.1 Safari, iPhone 17 simulator, real on-screen keyboard, screen 402 pt wide:

| Board name field in the header | Published, 14 px                                                      | Same site with only this field at 16 px |
| ------------------------------ | --------------------------------------------------------------------- | --------------------------------------- |
| Tap the name                   | page zooms: the field is 51 pt high instead of 44                     | no zoom                                 |
| After Enter                    | still zoomed: Export spans 393 to 445, so 9 of its 51 pt is on screen | Export spans 345 to 389, all on screen  |
| Drag up from the header        | the field can leave the top of the screen                             | the field can still leave the top       |
| Then type                      | the field stays off screen                                            | the field comes back into view          |

Computed sizes in Playwright WebKit at 393 × 852. Only the header row was tested for zoom; for the others zoom is inferred from the size.

| Field                                                         | Size           |
| ------------------------------------------------------------- | -------------- |
| Board name in the header                                      | 14 px          |
| Board name on the start page (Rename)                         | 14 px          |
| Command palette                                               | 14 px          |
| Link, URL field                                               | 14 px          |
| Size dialog (X, Y, W, H), sticky text in the phone sheet      | 16 px, correct |
| Link object search, shared pages, plugin inspectors, the rest | not measured   |

The board title button in the header is already 16 px; only its field drops to 14 px.

## What must hold

1. In the phone layout (`usePhoneLayout`, portrait and landscape), every visible `textarea`, `select` and text-entry `input` in the demo and in `@blanco/react` has a computed font size of at least `type["input.phone"].size`. This includes dialogs and popovers drawn outside the board root, the start page, and the shared create, join, Share, Versions and comments forms. Checkbox, radio, range, colour and file inputs are exempt.
2. The size comes from `@blanco/theme`, in as few rules as possible, so that a new phone field gets it without its own rule. Do not copy a number into a component.
3. Tablet and desktop sizes do not change.
4. The bigger text does not clip or overlap anything at 393 × 852, 393 × 667 and 852 × 393: placeholders, errors, the header row, and dialogs above the keyboard (TASK-195, TASK-196, TASK-198).
5. TASK-197 and TASK-199 stay as they are: the name opens selected, a blur saves once, and Board actions stays against its button.

Do not change the viewport meta tag, block user zoom, or change a public type or export.

## Out of scope

- The text editor drawn on the canvas itself ("Edit text" in `packages/react/src/board.tsx`). Its size follows the object and the camera, so a fixed size would break what it shows. Say in the report whether it can open in the phone layout, from which objects, and at what size.
- Stopping the header from panning while a field is open.

## Tests, red first

- A browser test, `apps/demo/e2e/phone-input-size-task200.test.ts`, that opens each phone surface with a text field and checks item 1 for every matching field it finds, naming the surface and field on failure. Include at least one inspector from each plugin that has text fields. Follow `shared-form-task175.test.ts` for the shared pages and put those cases in the shared suite.
- The four fields at 14 px above must be red on the base. List in the report every other field that was red, and every field you changed with where it is drawn.
- A desktop case at 1280 × 800 that pins the current sizes of the fields you changed.
- Fail if a surface opens with no field found, so the test cannot pass by finding nothing.
- Existing tests stay unedited and green, in particular `board-name-task197`, `board-name-blur-task197`, `link-error-task198` and `board-actions-menu-task199`. If one has to change, stop and reply `PARTIAL`.
- Run the new cases in Playwright WebKit too and put the result in the evidence. Do not make CI depend on WebKit.

Playwright does not reproduce the iOS zoom, so these tests prove the size and not the zoom. Say so in the report and do not assert zoom. The coordinator checks the zoom on your branch in the iOS simulator before the merge.

## Evidence

Screenshots at 393 × 852, before and after, of the header field, start page Rename, command palette and Link dialog, and a before and after table of sizes in both engines.

## Stop and reply `PARTIAL` if

- a fix needs a change to a public type or export;
- 16 px breaks a layout in item 4 and the repair is a design choice. Show what breaks.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off.
- Work on the Mac in your own worktree: `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t200 -b task/200 origin/main`, then `npm ci` inside it. Never edit or switch branches in `~/prj/blanco`.
- Commit on `task/200` only, and never push.
- Run focused lint on new test files before the gate.
- Before the gate, review your own diff for regressions next to each change.
- In the report, mark each claim as observed or inferred, and say which tests were red before the change.
- Say "not verified" for physical phones, real IME and screen readers.
- **Gate:** `npm run check` with the CI lint heap setting from `.github/workflows/ci.yml`, then the three browser suites one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log, and run them on the committed tree. If a fix follows the gate, rerun the full gate, or say in the report exactly which suites were not rerun. Report every failure you saw, including ones that passed on a rerun.

Reply `DONE task/200 <sha>` or `PARTIAL task/200 <sha>` with the reason.
