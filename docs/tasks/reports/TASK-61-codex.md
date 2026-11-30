# TASK-61 — History descriptions on the wire

P-03 history descriptions now travel from SubmitOptions through the authoritative commit and
catch-up. The existing React caption uses the description on remote attribution. The schema,
client and server retain compatibility with transactions and commits that omit it.

## Files

- `packages/model/src/wire.ts` adds optional `description` to `Txn` and `CommitFrame`.
- `contracts-draft/schemas/model.schema.json` defines the shared constraint and applies it to
  `Txn`. The client-frame submit uses that definition and the server-frame commit references the
  same constraint.
- `contracts-draft/verify.test.ts` exercises both frame schemas with the same valid and invalid
  values and verifies that the fields remain optional.
- `packages/shared-client/src/shared-adapter.ts` sends and fingerprints the description, retries
  with the original wire transaction, and attributes remote commits from their wire description.
- `packages/shared-client/src/values.ts` and `websocket.ts` enforce the constraint when sending
  and receiving. `testing/authority.ts` carries the description through its commit frames.
- `packages/shared-client/src/shared-adapter.test.ts` and `websocket.test.ts` cover peer
  attribution, retries, legacy queue entries and malformed descriptions.
- `apps/server/src/storage.ts` adds a nullable column to existing databases and stores the
  description with the commit. `submit.ts` and `ws.ts` send the same value live and on catch-up.
- `apps/server/src/submit.test.ts` checks sender and observer broadcasts, durable storage,
  catch-up after restart, duplicate receipts, `ID_REUSE` for changed descriptions, and
  `VALIDATION` for malformed descriptions.

## Exports

The existing model exports `Txn` and `CommitFrame` each gain one optional string field. No new
public functions or React changes were needed. The existing inspector test
`TASK-60: desktop attribution follows the affected object, keeps focus, and expires` confirms
that React turns a received `Move object` description into “Ian just moved this sticky note.”

## Commands and results

Before the fix, the focused contract and shared-client run had 10 failures and 4 passes. The
schema rejected valid descriptions, the adapter omitted the field and the transport let invalid
commit descriptions through. The raw server run had 1 failure and 2 passes. The described
submit got an `error` frame where the test expected `commit` then `ack`. The separate lost-ack
retry test failed because the wire transaction omitted its description.

After the fix, the scoped model, contracts, shared-client and server typechecks passed.
The scoped server run passed all 75 tests. The full gate ran in a temporary copy outside the
repository and exited 0. Its condensed output follows.

```text
$ npm run check
> npm run format:check && npm run lint && npm run typecheck && npm run test

> prettier --check .
All matched files use Prettier code style!

> eslint . --max-warnings 0

> npm run typecheck --workspaces --if-present

> vitest run
Checkpoint verification failed

 Test Files  94 passed (94)
      Tests  1172 passed (1172)
   Duration  33.20s (tests 83%, transform 9%, import 4%, environment 4%)
```

The checkpoint message came from the existing mismatch regression, which passed.

## Draft decisions and limits

- The 200-character limit counts Unicode code points. Plain text can contain comparisons,
  newlines, and emoji. Validation rejects HTML/XML tags, declarations and comments, NUL, and
  unpaired surrogates. Accepted strings are stored verbatim.
- The description is part of transaction identity. Changing only the description under the
  same ID returns `ID_REUSE`. A legacy queued transaction retains its original wire payload
  even if its local display metadata already has a description.
- The S3 same-ID deletion undo still publishes via reset and ready. Reset carries no per-commit
  caption. A real browser shared-client connection to the server remains part of S5. TASK-61
  verified the shared-client, production server, and caption paths in their respective suites.
