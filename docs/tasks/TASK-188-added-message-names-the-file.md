# TASK-188: The "added" message names the file (R8-E)

Owner decisions of 2026-12-25 on the two options in `docs/tasks/reports/TASK-187-codex.md`, plus the review follow-ups from #82.

- **Decision 1:** after an Update timeout, the success message names the confirmed file: `{name} was added. Try again.` While another upload is unfinished, the existing "Still waiting for a save or image upload. Keep this tab open and try again." is shown instead. No combined "added and failed" message.
- **Decision 2:** a confirmation that arrives while offline keeps today's behaviour: the message changes when the confirmation arrives. No change.

- **Base:** `origin/main` at `e25ec3c` or later. **Branch:** `task/188`. **Report:** `docs/tasks/reports/TASK-188-<agent>.md`. **Evidence:** `/tmp/blanco-task188-evidence/`.
- The one new string is `[draft]`. Replace "The image was added. Try again." in the Copy table in `docs/design/design-system.md`. No other new strings; if a change seems to need one, stop and reply `PARTIAL`.

## Part A: establish first

After a timeout that named image A, a second upload B is permanently refused (the picker shows "Store refused file") and A is then confirmed. Press Update again. Record, as observed in a test or a browser run, whether Update proceeds or is refused, and with what message.

- If it proceeds, continue with Part B.
- If it is refused, "Try again" is wrong advice in that state. If an existing refusal string can be shown instead of the success message, do that in Part B and say so. If not, stop and reply `PARTIAL` with the facts.

## Part B: behaviour

`apps/demo/src/offline-reload.ts`, `offline-status.tsx` and, if needed, `insert-image.tsx`:

1. **The success message names the file.** `{name} was added. Try again.` uses the name of the insertion that the timeout message named and that the board has confirmed. It never names a file that is not confirmed (hard rule 8), and the #79 and #82 rules still hold: a row that is only hidden offline is not reported as added.
2. **Waiting wins over success.** While another upload or insertion is unfinished, the existing waiting message is shown (as today). When it finishes, what then applies is shown. Establish what today's code shows when the picker closes with another upload unfinished, and keep the message true: with the name in it, the success message may stay.
3. **An offline stall does not blame the board.** Today: Update is pressed while offline with a waiting insertion in the outbox, and the save stalls past 15 s; the message says "Waiting for the board to confirm insertion of {name}…" although the save is what stalled. Required: the general "Still waiting for a save or image upload…" message, as before #82. The #82 behaviour must hold: after a timeout that happened online, the named message survives a dropped connection.

Each change has a test that fails on the base. Show those runs. The two tests in `docs/tasks/reports/TASK-187-deferred/second-file.patch` describe the old options; rewrite them for Decision 1 and delete the patch.

## Part C: tests only

1. A unit test for this sequence: the timeout names A, B fails, A is confirmed, the user dismisses B. No success message appears after the Dismiss. It must fail when the `trackInsertions === "waiting"` guard in `offline-reload.ts` is removed. Show the mutation run.
2. A documenting unit test: dismissing a failed row while another upload is pending, with no Update running. Record what is shown.
3. `apps/demo/e2e/offline.test.ts`, near line 980: replace the negative check after the drop with a positive one (the alert contains "confirm insertion of pixel.png" while the row is hidden).
4. Browser: one run on a shared board that ends with the new string naming the file, with a screenshot at 390 × 844 and one at 1440 × 900. Extend the existing #82 test if that is simplest.

Not in this task: a late refusal of an older edit that is never shown, a Dismiss for a shared photo upload that keeps failing, the "Waiting for image insertion" row, a Fab Apply with nothing to change, the photo queue's second registration, and the TASK-178 and TASK-180 leftovers.

If a test exposes a bug where work can be lost, stop and reply `PARTIAL`. If no work is lost, save the failing test as a patch under `docs/tasks/reports/TASK-188-deferred/`, list it in the report and continue.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off.
- Work on the Mac in your own worktree: `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t188 -b task/188 origin/main`, then `npm ci` inside it. Never edit or switch branches in `~/prj/blanco`.
- One commit per Part B item, one or more for Part C. Commit on `task/188` only, and never push.
- Run focused lint on new test files before the gate.
- Before the gate, review your own diff for regressions next to each change.
- In the report, mark each claim as observed or inferred, and say which tests were red before a fix and which only document behaviour.
- Say "not verified" for physical phones, real IME and screen readers.
- **Gate:** `npm run check` with the CI lint heap setting from `.github/workflows/ci.yml`, then the three browser suites one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log, and run them on the committed tree. If a fix follows the gate, rerun the full gate, or say in the report exactly which suites were not rerun. Report every failure you saw, including ones that passed on a rerun.

Reply `DONE task/188 <sha>` or `PARTIAL task/188 <sha>` with the reason.
