# TASK-193: a reloaded board resends the same transaction (R8-J)

Approved by the owner on 2026-12-28. Hard rules 8 and 9, R-18, C-06.

- **Base:** `origin/main` at `dbd9ea1` or later. **Branch:** `task/193`. **Report:** `docs/tasks/reports/TASK-193-<agent>.md`. **Evidence:** `/tmp/blanco-task193-evidence/`.
- Measurements that found the bug: `/tmp/blanco-task192-evidence/pending-sync/` and "Pending sync after a reload" in `docs/tasks/reports/TASK-192-codex.md` (#96).

## The bug

After a reload soon after a change, a shared board stays on "Pending sync · 1 change" although the server saved the change. `submit()` in `packages/shared-client/src/shared-adapter.ts` sends the description inside the transaction. The IndexedDB store (`packages/local/src/pending-store.ts:152–164`) returns it beside the transaction instead. `restorePending` (`shared-adapter.ts:451–457`) puts it back only for history operations, so an ordinary change is resent without it. The server compares the whole payload and answers `ID_REUSE`. The adapter ignores that because it has seen the commit, and keeps waiting for an ACK.

## 1. Resend exactly what was sent

- A restored transaction must be identical, in every field the server compares, to the one first submitted. Fix it at the smallest correct place: the store returning what it was given, or the adapter rebuilding it. Say which and why.
- Compare every field of `SubmitTxn` through store and restore, not only the description: for example an empty description, an empty `dependsOn`, text operations and asset operations. Fix any other mismatch you can show. List each field with its result.
- Entries already waiting in people's browsers must clear after the fix, with no change to the IndexedDB schema version.
- A change queued offline and first sent after a reload must keep its description. By reading, it is lost today; confirm it.

## 2. Tests, red first

- Unit, with the real IndexedDB store and the test authority: the change is committed, the client closes before the ACK, reopens and resends; the payload is identical, the server ACKs it, and the outbox reaches 0. One effect only (hard rule 9). Check that the test authority compares payloads as strictly as `apps/server/src/submit.ts`; if it does not, say so and make it.
- Unit: a stored entry in the shape today's code writes is cleared after reopening.
- Unit: an offline change keeps its description after a reload.
- Browser: on a real shared server, add a sticky, reload while it is in flight, and expect "Synced". Repeat it 30 times with `--repeat-each=30 --retries=0` and report the count.
- After #96 is on `main`, rebase and make R7-C in `apps/demo/e2e/photo-reload.test.ts` expect "Synced" after the reload.

## 3. Report only

An older build may have sent an offline change without its description after a reload. If that browser then updates before the ACK, the fixed client resends it with the description, which could again give `ID_REUSE`. Say whether this can happen, how the header would look, and what could clear it. Do not build a fix for it.

## Stop and reply `PARTIAL` if

- the fix needs a change to the server, the wire protocol, `contracts-draft/`, a public type or the IndexedDB schema version;
- it seems to need treating `ID_REUSE` or a commit as an ACK, which is an owner decision (hard rule 8);
- you find a case where work is lost.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off.
- Work on the Mac in your own worktree: `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t193 -b task/193 origin/main`, then `npm ci` inside it. Never edit or switch branches in `~/prj/blanco`.
- Commit on `task/193` only, and never push.
- Run focused lint on new test files before the gate.
- Before the gate, review your own diff for regressions next to each change.
- In the report, mark each claim as observed or inferred, and say which tests were red before the change.
- Say "not verified" for physical phones, real IME and screen readers.
- **Gate:** `npm run check` with the CI lint heap setting from `.github/workflows/ci.yml`, then the three browser suites one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log, and run them on the committed tree. If a fix follows the gate, rerun the full gate, or say in the report exactly which suites were not rerun. Report every failure you saw, including ones that passed on a rerun.

Reply `DONE task/193 <sha>` or `PARTIAL task/193 <sha>` with the reason.
