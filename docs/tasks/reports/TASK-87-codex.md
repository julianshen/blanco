# TASK-87 protocol 2 and authoritative undo heads

The server implements R-25 personal history. Its current-epoch stacks and revision are scoped to
the actor and stored with the commit, receipt and history link. Undo and Redo check both the revision
and current target under the room lock. The server looks up receipts before checking history and
rechecks live membership before returning a receipt. A permitted identical retry returns the
original outcome even if the heads have moved. Changed content under the same ID returns
`ID_REUSE`. A stale head or revision returns `CONFLICT` with “History changed. Refresh and try
again.”

`GET /api/v1/boards/{boardId}/history/me` reads the member role, board watermark and caller's
history from one SQL statement. It sends `Cache-Control: private, no-store`. The server caps
each stack at 100 entries, exposes `expired` beyond the retained history, and clears the stacks
on a named restore. An acknowledged write of an unchanged value advances the room watermark and
leaves the history revision and heads intact. The existing same-epoch deletion undo reset still
applies. Private-writing
Workshop votes and standalone text inverses stay out of the stacks. Private-writing votes clear
Redo.

## Contract decisions

- Chose direction-specific `SubmitOp` and `SubmitTxn`. Local history keeps its existing `Op` and
  `Txn`. Protocol 2 validates a single history operation with a required nonnegative integer
  `expectedRevision`. The shared adapter handshake and test frames use protocol 2. TASK-88 owns
  constructing live shared history requests with the authority's revision.
- A protocol 1 hello gets the existing `INCOMPATIBLE_VERSION` problem before welcome. The server
  closes that connection with the existing policy-close path.
- Added `actor_history` to the reference DDL. An existing protocol 1 demo database needs explicit
  recreation under R-22. Persistent protocol 2 databases retain heads across restart.

## Files

- `packages/model/src/wire.ts` and `http.ts` declare the version, submit types and HTTP response.
- `contracts-draft/` contains the client frame, model and HTTP schemas, TR-46 exchange fixture,
  DDL and contract tests. `openapi.json` was regenerated with the contract test generator.
- `apps/server/src/` contains the stack transition logic, storage changes, submit checks,
  history route and WebSocket version gate. Its recovery, crash and server tests exercise
  R-25, C-04, T-03, T-06 and TR-46 T4 and use protocol 2 hello frames.
- `packages/shared-client/src/` and `apps/demo/e2e/shared-server-wire.test.ts` contain the
  handshake and test-frame type changes. The adapter's temporary type assertion preserves
  existing request bytes until TASK-88 supplies the observed revision.

## Verification

```text
$ npm run test -- contracts-draft/verify.test.ts -t R-25
Before implementation: 2 failed. Protocol 2 did not validate and the history response schema was absent.

$ npm run test -- apps/server/src/recovery.test.ts -t 'authoritative heads|refuses protocol 1'
Before implementation: 2 failed. The history route was missing and protocol 1 received no error.

$ WRITE_OPENAPI=1 npm run test -- contracts-draft/verify.test.ts
136 passed

$ npm run test -- apps/server/src/recovery.test.ts
28 passed

$ npm run test -- apps/server/src/submit.test.ts -t 'concurrent retry waits|a submit racing'
3 passed

$ VITEST_MAX_WORKERS=3 npm run check
All matched files use Prettier code style!
eslint . --max-warnings 0
npm run typecheck --workspaces --if-present
Checkpoint verification failed
Test Files  106 passed (106)
Tests       1280 passed (1280)
Duration    39.39s
exit 0

$ npm run e2e:shared -w apps/demo -- --output /tmp/blanco-task87-shared-verified
1 failed, 26 passed (1.7m)

$ npm run e2e -w apps/demo -- --output /tmp/blanco-task87-demo-verified
183 passed (1.8m)
exit 0
```

The checkpoint message came from the recovery tests. The default demo suite ran in a disposable
copy with port 4187 because port 4173 was occupied. The shared browser suite failed at the existing TASK65-05/TASK65-03 Undo click. A wire capture in
a disposable copy confirmed that the client sends a `history.undo` op with `txnId` and without
`expectedRevision`. The protocol 2 server returns `VALIDATION` (“The frame is invalid”) and
sends no undo ack. The server's protocol 2 integration tests pass with the revision present. The
browser test still exercises the existing client behavior and requires the TASK-88 client work.

## Mutation evidence

Ran one change at a time against the matching integration test in a disposable copy. All four
mutations failed the targeted assertion.

| Mutation                                                       | Observed failure                                                                   |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Drop the revision comparison                                   | A stale revision received an applied ack in place of `CONFLICT`.                   |
| Check the current revision before returning the stored receipt | The identical retry received `CONFLICT` after the first request changed the heads. |
| Keep all Undo entries                                          | After 100 undos the oldest entry was still offered instead of `expired`.           |
| Treat every normalized write as a changed edit                 | An unchanged value displaced the Undo head and advanced the history revision.      |

The disposable copy was deleted.
