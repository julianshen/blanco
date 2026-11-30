# TASK-77 report: crash points and restart on the reference server

Status: implemented and verified. Four real-process crash cases run against a PGlite directory and
real WebSocket clients. No production defect was found; no handler gained a test hook.

## Added

- `apps/server/src/testing/crash-entry.ts`: a test-only entry that composes the real `startServer`
  with a storage decorator. `before-commit` kills the process before `PgliteStorage.commit`;
  `after-commit` kills after it returns. An optional asset-store decorator writes half of the target
  bytes and then kills during `PUT`.
- `apps/server/src/crash.test.ts`: spawns that entry with `tsx`, kills it with `SIGKILL`, inspects
  the same database with PGlite, restarts the real server, reuses the same database and asset
  directory, and verifies recovery.

## Cases

Point 1, before the commit:

- Setup writes a ready asset and leaves a second asset pending. The submit is killed before the DB
  transaction.
- After the kill the board is at `head = 0`; commits, receipts and audit entries are empty; the
  submitter received neither `commit` nor `ack`.
- After restart the board is still at `head = 0`. Resending the same `txnId` and payload returns
  `ack` at `seq = 1`; the final database has exactly one commit, one receipt and one audit entry.
- The ready asset reads back byte-equal, the pending asset is still pending, then completes on
  `PUT` and reads back byte-equal. Cross-room session and asset requests return 404.

Point 2, after the commit and before `ack`:

- The kill happens after the real transaction returns. The database already has `head = 1`, one
  commit, one accepted receipt at `seq = 1`, one audit entry and the expected scene digest.
- After restart, resending the same payload returns the stored `ack` at the original `seq = 1`, not
  a second commit. A different payload under the same `txnId` is rejected with `ID_REUSE`.
- Final commits, receipts, audit entries and scene digest equal the post-kill snapshot. Asset
  behaviour and cross-room denial match point 1.

Point 3, after `ack` and before the other client gets the broadcast:

- The other client connects through a test-side WebSocket relay. The relay forwards
  `welcome`/`ready`, holds the first `commit`, and the submitter’s `ack` is observed before the
  kill. The relay has not delivered the commit to the observer when the child dies.
- After restart the observer reconnects to the real server with `epoch = 1, since = 0` and receives
  exactly one `commit` at `seq = 1`, then `ready`. The final database matches the post-kill
  snapshot for epoch, head, scene digest, commits, receipts and audit entries; assets and
  cross-room checks match point 1.

The relay is test-side only because the current server writes the broadcast before returning the
`ack`; the case still kills the real server after the submitter has the `ack` and before the other
client sees the commit. It proves the reconnect path, not a production hook.

Asset `PUT` crash:

- The decorated store writes half the target bytes and kills the child. After restart the asset row
  is still `pending`, `GET` reports 409, retrying `PUT` returns 204, and the bytes and digest match
  the original. No state ever records partial bytes as ready.

For every case the comparison covers board epoch and head, replayed scene digest, commit rows,
receipt rows, audit rows and asset rows. T-07’s offline queue overflow is not attempted here; the
brief defers it to TASK-76.

## Verification

```text
$ npm run check
 Test Files  101 passed (101)
      Tests  1246 passed (1246)
```

The crash file alone passes 4/4. Existing server tests also pass (9 files, 109 tests).

## Mutations

Each mutation was applied in a disposable copy outside the repository; the unmodified copy passed
the same command first.

| Point | Mutation                                       | Failing assertion                                                     |
| ----- | ---------------------------------------------- | --------------------------------------------------------------------- |
| 1     | Call `publish(commit)` before `storage.commit` | A commit frame reached the submitter before the kill                  |
| 2     | Store `input.receipt.seq + 1` in `receipts`    | Stored receipt `seq` was 2 instead of 1 after the kill                |
| 3     | Send each catch-up `commit` twice              | The reconnecting observer received two `commit` frames instead of one |

The first two mutate production code in the copy; the third mutates the catch-up loop in `ws.ts`.
All three failed the corresponding case and the restored copy passed.

## Not covered

Physical devices and hardware IME are unrelated to this service case. The client half of T-07 stays
with TASK-76.

## Scratch files

The disposable copies and temporary mutation files were deleted. Only `apps/server/src/crash.test.ts`
and `apps/server/src/testing/crash-entry.ts` were added.
