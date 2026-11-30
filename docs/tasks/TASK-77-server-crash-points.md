# TASK-77: crash points and restart on the reference server (T-04)

Found by the TASK-72 audit (gap 6). Today's T-04 coverage stops a server in-process; nothing kills
the process at the three named points and compares everything after restart, and asset state is not
part of the comparison.

Write directories: `apps/server/` only. Codex is writing TASK-76 in `packages/shared-client/`,
`apps/demo/src/` and `apps/demo/e2e/shared-server.test.ts`: stay out. The client half of T-07
(offline queue overflow) waits for TASK-76. Never check out, restore or stash any file. No test-only
callbacks or test-mode branches in production handlers (TASK51-06): compose the real server with a
test-side storage decorator or PGlite boundary spy in a test-only entry file under
`apps/server/src/testing/` (or the test file itself), run that in a child process, and kill it
with `SIGKILL`. Delete scratch copies when done.

Read: `docs/specs/acceptance.md` T-04 and T-07 (with the R-22 reductions);
`docs/specs/sync-and-server.md` "Submission" (ack only after the DB commit), "Storage" and the
object-storage-down rule; `docs/tasks/reports/TASK-72-opencode.md` T-04 and T-07 rows (what exists,
with lines); `apps/server/src/submit.test.ts`, `recovery.test.ts`, `server.test.ts`,
`assets.test.ts` and `test-support.ts`; CLAUDE.md hard rules 8, 9, 10.

## Behaviour (tests)

Vitest, real PGlite on a data directory, real WebSocket clients, a server child process killed with
`SIGKILL` at each point:

1. before the DB commit of a submit: after restart the transaction is absent, no receipt exists,
   and resending the same `txnId` commits it once;
2. after the commit and before `ack`: after restart the commit and receipt exist, and resending the
   same `txnId` and payload gets the stored `ack` with the original `seq`, not a second commit;
   a different payload under that `txnId` is rejected;
3. after `ack` and before broadcast: the other client, on reconnect, catches up to exactly that
   commit once.

For each, compare before and after restart: scene digest, `seq` and epoch, receipts, activity
entries, and assets (a reservation pending at the kill stays pending and can be completed; a ready
asset is still readable with the same bytes). Add a kill during an asset `PUT`: no asset is ready
with partial bytes, and the retry completes it. Cross-room reads and writes after restart are still
denied. If a case shows a real defect, fix it test first and say so.

## Report

`docs/tasks/reports/TASK-77-opencode.md`, Prettier-formatted, with `npm run check` output and one
mutation per point (for example, send `ack` before the commit) shown to fail.
