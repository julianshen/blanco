# TASK-191: image error placement and three test gaps (R8-H)

Follow-ups from #89 and #91, chosen by the coordinator and approved by the owner on 2026-12-27. Small task: no new behaviour beyond item 1, no new user-visible strings, no SDK change.

- **Base:** `origin/main` at `c1eceb9` or later. **Branch:** `task/191`. **Report:** `docs/tasks/reports/TASK-191-<agent>.md`. **Evidence:** `/tmp/blanco-task191-evidence/`.
- If any item seems to need a new string, a change in `packages/` outside tests, or a change to another test's assertions, stop and reply `PARTIAL`.

## 1. A plain image error keeps its reservation

Since TASK-189 round 4, `apps/demo/src/insert-image.tsx` marks the image feedback container `data-blanco-occupied` only when it shows a button (`hasFeedbackActions`). The owner's decision covered only the transient "Waiting for image insertion" row, but the rule also dropped the reservation for a plain `error` (text only, for example a file that could not be read, or a non-retryable upload failure). On a narrow phone the Update message can now cover that error.

- Mark the container occupied when it shows a button **or** a plain `error`. Waiting and "Upload pending" rows stay unmarked, so they still do not pan the desktop camera. Rename the flag to say what it now means.
- Unit test, red before the change: a plain error renders inside `[data-blanco-occupied]`; a waiting-only row does not (the existing round-4 test).
- Browser, report only, no new test required: at 390 × 844 with the Update message showing and a plain image error, the two boxes do not overlap. Screenshot.

## 2. Two shared-client tests the #91 verifier found missing

Each line below was deleted by the verifier and every test still passed. Add a test that fails when it is deleted, and show that run.

- `packages/shared-client/src/assets.ts`, in `stage()`: `if (!acquired) this.discardStaged(assetId);`. Suggested case: stage, fail retryably, stage the same file again so it goes through `retry` and fails, then call `discardStaged` once; `problem()` is undefined and `prepareReload` succeeds.
- `packages/shared-client/src/shared-adapter.ts`, the `node.add` clause of the outbox guard (`op.op === "node.add" && op.node.assetIds.includes(id)`). Suggested case: add a `node.add` row to the existing "dismissal preserves the %s asset" test.

## 3. G-17 locked-object drag samples too early

`apps/demo/e2e/resize-transform.test.ts`, the test "G-17: a locked object shows no handles and a corner drag does nothing". It failed once in the TASK-189 round-2 gate (write count 1 before the gesture, 2 after) and passed on rerun. By reading, `before` is sampled right after selection, possibly before the `core.lock.set` write has reached the backend.

- Establish what `state(page).writes` counts and confirm or refute that reading. Record what you find.
- If confirmed, wait for the lock write with `expect.poll` (or the suite's existing wait helper) before sampling `before`. Do not change the assertions, and do not add sleeps or longer timeouts.
- Run that test 30 times on the branch with `--repeat-each=30 --retries=0`, and once more with the fix reverted if you can make it fail; report both counts.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off.
- Work on the Mac in your own worktree: `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t191 -b task/191 origin/main`, then `npm ci` inside it. Never edit or switch branches in `~/prj/blanco`.
- Commit on `task/191` only, and never push.
- Run focused lint on new test files before the gate.
- Before the gate, review your own diff for regressions next to each change.
- In the report, mark each claim as observed or inferred, and say which tests were red before the change.
- Say "not verified" for physical phones, real IME and screen readers.
- **Gate:** `npm run check` with the CI lint heap setting from `.github/workflows/ci.yml`, then the three browser suites one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log, and run them on the committed tree. If a fix follows the gate, rerun the full gate, or say in the report exactly which suites were not rerun. Report every failure you saw, including ones that passed on a rerun.

Reply `DONE task/191 <sha>` or `PARTIAL task/191 <sha>` with the reason.
