# TASK-186: Refusal message and Update message follow-ups (R8-C)

Small follow-ups from the reviews of TASK-184 (#74) and TASK-185 (#76). The owner asked for them as one task on 2026-12-27. Part A changes behaviour. Part B adds tests. Product code changes only in Part A.

- **Base:** `origin/main` at `1776fa7` or later. **Branch:** `task/186`. **Report:** `docs/tasks/reports/TASK-186-<agent>.md`. **Evidence:** `/tmp/blanco-task186-evidence/`.
- The strings below are proposals, marked `[draft]`. Add or update them in the Copy table in `docs/design/design-system.md`.

## Part A: behaviour

`ScalarPropField` in `packages/react/src/panels.tsx`:

1. **The refusal message shows the value readably.** A number or boolean shows its parsed value ("Width was not changed to 100", not "1e2" or padded text). A string is quoted: `{label} was not changed to “{value}”. {problem}`. An empty value reads `{label} was not cleared. {problem}`.
2. **A refusal and a validation error do not run together.** Show them as separate lines.
3. **A deliberate revert dismisses the refusal.** If the user types in the field after a refusal and then leaves it holding the board's value, the refusal message is removed. Focus and blur without typing keeps it. The owner's rule still holds otherwise: the message stays until the next successful edit of that field or a selection change.

`apps/demo/src/offline-reload.ts` and `offline-status.tsx`:

4. **After a timeout that named a waiting image, tell the user when to try again.** Today the message disappears when that image finishes. Instead, when the last waiting image finishes after a timeout, show "The image was added. Try again." until the next Update or Reload attempt starts. It must never name a finished file, and it must not replace a refusal, a save error or the edit warning.
5. `release()` clears the insertion tracking flag.

Each change has a test that fails on the base. Show those runs. For items 1 to 3, one browser screenshot at 390 × 844 and one at 1440 × 900 of a refused string value on a local board. For item 4, a browser run with two real waiting insertions on a shared board: the message names one that is waiting, moves to the second when the first finishes, and after a timeout ends with the new string. If two real waiting insertions cannot be held open reliably without sleeps, say so and keep the jsdom test.

Not in Part A: showing a late refusal of an older edit when a newer one was refused at once, a Dismiss for a shared photo upload that keeps failing, the "Waiting for image insertion" row, a Fab Apply with nothing to change, and the photo queue's second registration.

## Part B: tests only

Each test must fail when the line it guards is removed, unless it is marked as documenting behaviour. Show the mutation runs.

1. `ScalarPropField`: the marker is "true" right after `compositionstart`, before any change (fails when the composition term is dropped from the marker).
2. `ScalarPropField`: type in a value field, then delete the object. Establish what the retained "Copy draft" view shows now that the text is in React state. If the typed text is lost, that is lost work: stop and reply `PARTIAL`.
3. `ScalarPropField`, documenting: edit A is pending, edit B is refused at once, A is then refused. Record what is shown.
4. Browser, shared board: a value edit is refused, the user retypes, the edit is accepted, and Update then proceeds without the "Finish editing…" message.
5. Fab (`plugins/fab/src/fab-ui.test.tsx`): a refused canvas placement (not only a refused rotation) leaves the typed X and reports the conflict on Apply. Restore a canvas case that moves Y, so the rotate and canvas cases are not near duplicates.
6. `apps/demo/e2e/photo-reload.test.ts`: replace the instant `isVisible()` checks around lines 337 and 350 with a deterministic branch (know from the scenario whether the dialog appears and assert it).
7. `packages/react/src/photo-attachments.test.tsx`: make the two scopes true siblings with no outer scope, if the shared-queue mutation can still be made to fail the test. If it cannot, keep the current shape and explain why in the report.

If a Part B test exposes a bug where work can be lost, stop and reply `PARTIAL`. If no work is lost, save the failing test as a patch under `docs/tasks/reports/TASK-186-deferred/`, list it in the report and continue.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off.
- Work on the Mac in your own worktree: `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t186 -b task/186 origin/main`, then `npm ci` inside it. Never edit or switch branches in `~/prj/blanco`.
- One commit per Part A file group (the value field; the Update message), one or more for Part B. Commit on `task/186` only, and never push.
- Run focused lint on new test files before the gate.
- Before the gate, review your own diff for regressions next to each change. Hard rule 7 still applies to the value field: no remount of a focused input, and typing is never discarded.
- In the report, mark each claim as observed or inferred, and say which tests were red before a fix and which only document behaviour.
- Say "not verified" for physical phones, real IME and screen readers.
- **Gate:** `npm run check` with the CI lint heap setting from `.github/workflows/ci.yml`, then the three browser suites one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log, and run them on the committed tree. If a fix follows the gate, rerun the full gate, or say in the report exactly which suites were not rerun. Report every failure you saw, including ones that passed on a rerun.

Reply `DONE task/186 <sha>` or `PARTIAL task/186 <sha>` with the reason.
