# TASK-185: Reset a value field after a refused save (R8-B)

TASK-184 (#74) showed in a browser that after a refused save a plain value field keeps showing the typed value while the board has the old one, and stops counting as unapplied. On 2026-12-27 the owner decided: **the field resets to the board's value, and the error stays visible and names what was refused.** Part A makes that change. Part B adds tests #74's review asked for. Product code changes only in Part A.

- **Base:** `origin/main` at `4b78eaa` or later. **Branch:** `task/185`. **Report:** `docs/tasks/reports/TASK-185-<agent>.md`. **Evidence:** `/tmp/blanco-task185-evidence/`.
- The facts from #74 are in `docs/tasks/reports/TASK-184-codex.md` ("Scalar refusal on real boards"). The old failing test is `docs/tasks/reports/TASK-183-deferred/scalar-refused.patch`; it asserts the opposite outcome (the field stays blocked), so do not apply it. Delete that file and its directory in the commit that adds the new test.

## Part A: the scalar property field in `packages/react`

1. When the receipt of a field's own edit settles as refused, the field shows the board's current value again and carries no `data-blanco-pending-text` marker.
2. The error names what was refused: the field's label, the value that was not saved, and the problem's message. Proposed string, `[draft]`: "{label} was not changed to {value}. {problem}". Add it to the Copy table in `docs/design/design-system.md`. The error stays until the next successful edit of that field or until the selection changes, as the current error does.
3. **Never discard newer typing.** Reset only if the field still shows the refused value. If the user has typed something else since, or an IME composition is in progress, keep what they typed; it counts as unapplied as usual, and the error for the refused value is still shown. Do not remount a focused input (hard rule 7); keep the field keyed by object ID and field.
4. Works the same on a local board and a shared board. On a shared board the isolated draft notice (Review, Dismiss) is unchanged.
5. Scope is the scalar property field only. Check whether the other inspector fields that submit on blur or Enter (title, link, colour, endpoints, Move by, bound fields) show the same mismatch after a refused save, by reading the code and with one quick probe each where it is cheap. **Report what you find; do not change them.**
6. Update the feature-map entry that covers the inspector if its `expect` text no longer matches.

Evidence for Part A: a unit test that fails on the base; a browser run on a real local board and a real shared board as in #74, with screenshots at 1440 × 900 and 390 × 844 showing the field, the error and, on the shared board, the draft notice. Record what the shared field shows after Update reloads.

## Part B: tests only

1. `apps/demo/src/offline-reload.ts`: unit tests on `offlineReload` directly. A refusal message, a save error, the timeout message and the edit warning each survive a later `insertionsChanged()`. After a timeout that names a waiting insertion, the message follows the waiting rows. Each reset of `trackInsertions` (at the start of `apply`, in the catch, in the else branch, in the timer) must have a test that fails when that line is removed. Show the mutation runs.
2. `packages/react/src/photo-attachments.test.tsx`: replace the nested-scope case with two sibling scopes on different asset ports, each holding a failed photo, and assert each shows only its own. It must fail when the queues are shared.

If a Part B test exposes a bug where work can be lost, stop and reply `PARTIAL`. If no work is lost, save the failing test as a patch under `docs/tasks/reports/TASK-185-deferred/`, list it in the report and continue.

Not in this task: the message that disappears after the 15 s timeout once its image finishes, `release()` not clearing the tracking flag, the duplicate Fab rotation cases, a Dismiss for a shared photo upload that keeps failing, and the "Waiting for image insertion" row.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off.
- Work on the Mac in your own worktree: `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t185 -b task/185 origin/main`, then `npm ci` inside it. Never edit or switch branches in `~/prj/blanco`.
- One commit for Part A, one or more for Part B. Commit on `task/185` only, and never push.
- Run focused lint on new test files before the gate.
- Before the gate, review your own diff for regressions next to the change: other fields that share the component, read-only viewers, multi-selection, and a remote change to the same field while the error is shown.
- In the report, mark each claim as observed or inferred.
- Say "not verified" for physical phones, real IME and screen readers.
- **Gate:** `npm run check` with the CI lint heap setting from `.github/workflows/ci.yml`, then the three browser suites one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log, and run them on the committed tree. If a fix follows the gate, rerun the full gate, or say in the report exactly which suites were not rerun. Report every failure you saw, including ones that passed on a rerun.

Reply `DONE task/185 <sha>` or `PARTIAL task/185 <sha>` with the reason.
