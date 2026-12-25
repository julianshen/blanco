# TASK-187: Update message follow-ups (R8-D)

Follow-ups from the reviews of TASK-186 (#79). On 2026-12-25 the owner said to follow the coordinator's suggestions; the coordinator had listed these follow-ups without choosing among them, so the selection below is the coordinator's. Part A fixes two wrong messages. Part B establishes facts and proposes options, with no product change. Part C adds tests and browser evidence.

- **Base:** `origin/main` at `b8215c4` or later. **Branch:** `task/187`. **Report:** `docs/tasks/reports/TASK-187-<agent>.md`. **Evidence:** `/tmp/blanco-task187-evidence/`.
- No new user-visible strings in Part A. If a fix seems to need one, stop and reply `PARTIAL`.

## Part A: behaviour

`apps/demo/src/offline-reload.ts`, `offline-status.tsx` and `insert-image.tsx`:

1. **The waiting message survives a dropped connection.** Today: Update times out and shows "Waiting for the board to confirm insertion of {name}…"; the connection drops; the waiting row is hidden while offline (`visibleInsertions` in `insert-image.tsx`), so the message clears and does not return on reconnect, although the insertion is still unconfirmed. Required: while that insertion is unconfirmed, the message stays or returns when the row returns, and the existing endings still apply ("The image was added. Try again." only after the board confirms it; the failure message if it is refused). It must still never name a finished file. The fix from #79 must hold: a row that is only hidden is not reported as added.
2. **The failure text leaves with the failed row.** Today: after a timeout or refusal caused by a failed insertion, "The image could not be added. Retry or dismiss the insertion." stays in the Update message after Dismiss insertion or Retry insertion removes the failed row. Required: when no failed row remains, that text is removed, or replaced by whatever now applies (the waiting message after a Retry). Check the photo and upload failure texts from `imageFailure()` for the same pattern and fix them the same way if they share it. It must not remove a save error, another refusal or the edit warning.

Each change has a test that fails on the base. Show those runs.

## Part B: establish and propose, no product change

For each, record what happens now (observed in a test or browser run, not inferred) and propose one or two options with the strings they would need. The owner decides.

1. "The image was added. Try again." while a second upload has failed, or after the picker closed with another upload unfinished.
2. A confirmation that arrives while the waiting row is hidden offline: what is announced to a screen reader user, and when.

## Part C: tests and browser evidence

1. A dedicated unit test for a plain confirmation after the timeout: one waiting insertion, timeout, confirmation, then "The image was added. Try again." It fails when the "added" branch is removed. Show the mutation run.
2. Browser, shared board, for Part A item 1: timeout with a waiting insertion, go offline, come back, and the message is shown again; then the board confirms and the message changes. If this cannot be held open reliably without sleeps, say so and keep the jsdom test.
3. Browser, for Part A item 2: Dismiss after a failed insertion clears the text. One screenshot at 390 × 844 and one at 1440 × 900 of the Update message before and after.
4. The TASK-186 fix-round cases have only run in jsdom (row hidden offline, picker closed, second upload). Run each in a real browser if it can be done deterministically and record the result; this may share scenarios with Part B.

Not in this task: showing a late refusal of an older edit when a newer one was refused at once, a Dismiss for a shared photo upload that keeps failing, the "Waiting for image insertion" row, a Fab Apply with nothing to change, the photo queue's second registration, and the TASK-178 and TASK-180 leftovers.

If a test exposes a bug where work can be lost, stop and reply `PARTIAL`. If no work is lost, save the failing test as a patch under `docs/tasks/reports/TASK-187-deferred/`, list it in the report and continue.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off.
- Work on the Mac in your own worktree: `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t187 -b task/187 origin/main`, then `npm ci` inside it. Never edit or switch branches in `~/prj/blanco`.
- One commit per Part A item, one or more for Part C. Commit on `task/187` only, and never push.
- Run focused lint on new test files before the gate.
- Before the gate, review your own diff for regressions next to each change. Hard rule 8 applies: no message may say an image was added before the board confirms it.
- In the report, mark each claim as observed or inferred, and say which tests were red before a fix and which only document behaviour.
- Say "not verified" for physical phones, real IME and screen readers.
- **Gate:** `npm run check` with the CI lint heap setting from `.github/workflows/ci.yml`, then the three browser suites one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log, and run them on the committed tree. If a fix follows the gate, rerun the full gate, or say in the report exactly which suites were not rerun. Report every failure you saw, including ones that passed on a rerun.

Reply `DONE task/187 <sha>` or `PARTIAL task/187 <sha>` with the reason.
