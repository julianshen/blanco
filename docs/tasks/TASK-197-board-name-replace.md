# TASK-197: replace the board name when you type (R8-N)

Approved by the owner on 2026-12-31. Hard rules 4, 7 and 8; Q-02. Found in the owner's iPhone check after TASK-196 (#107).

- **Base:** `origin/main` at `a6f75fe` or later. **Branch:** `task/197`. **Report:** `docs/tasks/reports/TASK-197-<agent>.md`. **Evidence:** `/tmp/blanco-task197-evidence/`.
- Use one commit for each item.

The owner reported that the default name did not disappear. Measured on the published build of `c4e0e51` at iPhone 15 size, the same in Playwright WebKit and Chromium:

| Step                                                      | Result                                       |
| --------------------------------------------------------- | -------------------------------------------- |
| Open the name field in the board header, type "Trip"      | Caret at 14, value "Untitled boardTrip"      |
| Open Rename on the start page, tap the field, type "Trip" | Caret at 14, value "Untitled boardTrip"      |
| Tap the canvas with a changed name in the header field    | Focus moves, the field stays open, not saved |

## 1. Select the name when the field opens

`HeaderTitle` in `packages/react/src/board-chrome.tsx` and `BoardDialog` in `apps/demo/src/start-page.tsx`.

- When either field opens, the whole name is selected, whatever the name is, so typing replaces it. This applies on phone and desktop. New section titles already work this way (`packages/react/src/phone-sheet.tsx`).
- Select once for each opening. A later render, a tap inside the field, a failed save or a keyboard resize must not select again, so part of the name can still be edited.
- The start page dialog must have focus in the field with the name selected as soon as it opens, without a tap. Its delete dialog is unchanged.
- The TASK-196 placement stays the same.

## 2. Leaving the header field

Header field only. The start page dialog keeps Save name and Cancel.

- When focus moves elsewhere, a changed, non-empty name is saved and the field closes. An empty or unchanged name closes the field and keeps the old name.
- Focus stays where the user put it. Only Enter and Escape return it to the title button.
- If saving fails, the field stays open with the typed name and the error, and does not take focus back. Enter or leaving the field again retries.
- One edit causes at most one save, including Enter followed by blur. Escape never saves.
- Blur without the user moving focus is not a reason to save or close: switching app, tab or window, the field becoming inert or disabled, and unmounting. In particular, an Update or Reload makes the page inert (`apps/demo/src/offline-status.tsx`). Its present handling of an unsaved name must not get weaker: a typed name is never dropped silently, and nothing is written after the page stops edits.
- Leaving during IME composition must not save a half-composed name. Use the final text once composition ends.
- `data-blanco-pending-text` stays true until the save is confirmed. Two boards on one page do not affect each other.

Do not change a public type or export of `@blanco/react`.

## Tests, red first

- Browser tests at phone size and desktop for item 1 in both fields: open, type with the keyboard without clearing, and check the value. Do not use `fill`, which replaces the text and hides the bug. Also place the caret and edit part of the name.
- Browser tests for item 2: tap the canvas, tap another header button, empty, unchanged, Escape, and Enter saving once. After a reload the saved name is still there.
- Tests at the level that suits them for a failed save, composition, window blur, and an Update started with a changed name.
- Run the new browser tests in Playwright WebKit too and put the result in the evidence. Do not make CI depend on WebKit.
- Existing tests stay green. If one depends on the field staying open after blur, name it in the report before changing it.

## Evidence

Screenshots at 393 × 852 in WebKit and Chromium of both fields just after opening, with the selection visible, and after typing. A before and after table of the steps above.

## Stop and reply `PARTIAL` if

- a fix needs a change to a public type or export;
- saving on blur conflicts with how Update or Reload stops edits. Finish item 1 and report what you measured.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off.
- Work on the Mac in your own worktree: `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t197 -b task/197 origin/main`, then `npm ci` inside it. Never edit or switch branches in `~/prj/blanco`.
- Commit on `task/197` only, and never push.
- Run focused lint on new test files before the gate.
- Before the gate, review your own diff for regressions next to each change.
- In the report, mark each claim as observed or inferred, and say which tests were red before the change.
- Say "not verified" for physical phones, real IME and screen readers.
- **Gate:** `npm run check` with the CI lint heap setting from `.github/workflows/ci.yml`, then the three browser suites one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log, and run them on the committed tree. If a fix follows the gate, rerun the full gate, or say in the report exactly which suites were not rerun. Report every failure you saw, including ones that passed on a rerun.

Reply `DONE task/197 <sha>` or `PARTIAL task/197 <sha>` with the reason.
