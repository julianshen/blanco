# TASK-56: server S3 restart, reconnect, checkpoints, restore and undo

## Result

Implemented S3 in `apps/server`. A fresh or stale client gets `welcome`, `reset` at a checkpoint,
the tail after it, and `ready`; a matching epoch gets only the missing commits. Checkpoints are
written at the configured commit/byte threshold and survive restart with the tail, receipts and
tombstones. Versions can be created, listed, previewed and restored; restore starts a new epoch,
creates a private checkpoint at `seq=0`, keeps a pre-restore version and sends `reset` to connected
clients. `history.undo` and `history.redo` are expanded and checked on the server, with last-writer,
rule-checked skips and one transaction per request.

The scoped server suite passed 58 tests before the TASK56 fixes and 68 tests after them; the
current full root check passes 94 files and 1135 tests. The S5 shared-client end-to-end run is still deferred by TASK51-CP-01. No test-only callbacks were
added to production handlers; the TASK51-06 source scan still passes.

## Files

- `apps/server/src/recovery.ts`: checkpoint limits and builder, operation byte count and state URL.
- `apps/server/src/events.ts`: production `ResetBus` used by restore and the WebSocket gateway.
- `apps/server/src/undo.ts`: last-writer overlap, inverse expansion, rule-checked skips and
  indivisible placement groups.
- `apps/server/src/versions.ts`: draft HTTP response types for the undrafted versions routes.
- `apps/server/src/storage.ts`: checkpoint documents, checkpoint/version/restore methods,
  tombstone restoration, commit lookup and history links.
- `apps/server/src/submit.ts`: checkpoint after commit, restart from checkpoint plus tail,
  history expansion, permanent old-epoch rejects.
- `apps/server/src/ws.ts`: reset/tail/ready handshake and reset fan-out.
- `apps/server/src/http.ts`: `GET …/state`, versions list/create/preview/restore.
- `apps/server/src/config.ts`: `CHECKPOINT_COMMITS` (500) and `CHECKPOINT_BYTES` (5 MiB).
- `apps/server/src/capabilities.ts`: advertises `offlineQueue` and `history`.
- `apps/server/src/recovery.test.ts`: new S3 tests.
- `apps/server/src/test-support.ts`, `validation.ts`, `submit.test.ts`, `regressions.test.ts`: harness,
  checkpoint schema validation and the S3 capability expectations.
- `apps/server/README.md`: S3 startup, routes, settings and WebSocket description.
- `docs/tasks/reports/TASK-56-opencode.md`.

## Behaviour

- **Handshake.** `hello` with `epoch=0` or another epoch receives `welcome`, `reset` at the latest
  checkpoint (created at the head if none exists), commits after the checkpoint, then `ready`. A
  matching epoch with `since` receives the missing commits and `ready` without a reset. Catch-up,
  reset and live publication stay under the same room lock as TASK51-04.
- **State.** The state URL is `/api/v1/boards/{id}/state?epoch=&seq=`. It returns the frozen
  checkpoint document: `format`, `version`, `boardId`, `epoch`, `seq`, `engine`, `rulesVersion`,
  canonical scene digest, scene, tombstones and empty `engineState`. Private rule state is never
  included. Any member may read it.
- **Checkpoints.** After a commit, the server counts commits and normalized operation bytes since
  the latest checkpoint. At 500 commits or 5 MiB it writes a checkpoint document and verifies its
  canonical digest. `ensureRoom` starts from the latest valid checkpoint and replays the tail,
  applying `restored` ids before a commit and adding removed ids to tombstones.
- **Restart.** Receipts, commits, checkpoints, versions and tombstones live in PGlite. Restarting
  with the same database rebuilds from checkpoint plus tail and keeps deduplication and
  resurrection refusal.
- **Restore.** `POST /versions` pins the current checkpoint; `GET /versions` lists; preview returns
  the live `expectedEpoch`/`expectedSeq` and the version's state URL; `POST …/restore` checks both,
  starts a new epoch, creates a private `seq=0` checkpoint from the version, records a
  `Before restore` version, and publishes `reset` to the room. Old-epoch submits are permanent
  `STALE_EPOCH` rejects and replay their stored rejection.
- **Undo/redo.** A history operation must be alone. Undo targets the original transaction; redo
  accepts either the undo transaction or the original transaction when the history link exists.
  The target must belong to the submitting actor and the current epoch. The server keeps a
  transaction's inverse operations only while no later commit wrote an overlapping field, keeps
  `node.place` (pose, parent, order) together, dry-runs each inverse group through the real rules,
  skips a group whose rule would fail with that reason, and commits the accepted groups as one
  transaction with `applied`, `partial` or `noop`. Undoing a deletion restores the node and clears
  its tombstone; redoing a deletion removes it again.
- **Capabilities.** Welcome and the HTTP board body advertise exactly `offlineQueue` and `history`.

## Tests

`apps/server/src/recovery.test.ts` covers:

1. Fresh/stale reset with schema-valid state, digest, empty engine state and tail reconstruction;
   incremental reconnect gets only the missing commit.
2. Checkpoint at the configured threshold, digest, restart from checkpoint plus tail, receipt
   replay and tombstone refusal.
3. Versions create/replay/list/preview, wrong and right restore baselines, restore retry
   idempotence, connected-client reset, new state and permanent old-epoch rejection.
4. Undo: author-only refusal, last-writer noop with a skipped field, partial undo with the
   skipped field, redo, indivisible placement, one transaction per history request.
5. A WIP-limit undo is skipped with `WIP limit exceeded: 3 > 2`, the scene is unchanged and the
   history request commits once.
6. Undoing a deletion restores the node and clears its tombstone.
7. State never contains private rule state.
8. State and versions enforce viewer, editor and owner roles.
9. The documented 500-commit and 5 MiB thresholds.

## Commands

| Command                                                                                | Result                                                          |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `npx vitest run apps/server/src --maxWorkers=3 --no-color`                             | 4 files, 57 tests passed (13.9 s).                              |
| `npm run typecheck -w @blanco/server`                                                  | Exit 0.                                                         |
| `npx eslint apps/server --max-warnings 0`                                              | Exit 0, no diagnostics.                                         |
| `npx prettier --check apps/server`                                                     | All matched files formatted.                                    |
| `npm run check`                                                                        | Exit 0; 94 files, 1115 tests passed.                            |
| `DATABASE_URL=memory:// DEMO_IDENTITY_ENABLED=1 PORT=8787 npm start -w @blanco/server` | Health returned `{"status":"ok"}`; port 8787 closed afterwards. |

## Mutations

Each mutation ran in a copy at `/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/opencode/t56-verify`
and was restored (`cmp`).

| Guarantee                         | Mutation                                                         | Failing regression                                                  |
| --------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------- |
| Fresh/stale reset                 | `const reset = false`.                                           | Handshake test: no `reset` frame.                                   |
| Checkpoint threshold              | `maybeCheckpoint` returns immediately.                           | Checkpoint test: no checkpoint at seq 2.                            |
| Checkpoint digest                 | `buildCheckpoint` writes 64 zero hex characters as the digest.   | Checkpoint digest assertion.                                        |
| Restart from checkpoint plus tail | Same checkpoint mutation; restart test sees no checkpoint.       | Restart reset/seq assertion.                                        |
| Restore baseline                  | Remove the HTTP guard alone.                                     | Survived: the storage `UPDATE … WHERE epoch/head` guard catches it. |
| Restore baseline                  | Remove both the HTTP guard and the storage epoch/head predicate. | Wrong-baseline restore becomes 200 instead of 409.                  |
| Reset fan-out                     | Remove `resetBus.publish` in restore.                            | Connected client never receives the epoch-2 reset.                  |
| Old-epoch reject                  | Remove the `STALE_EPOCH` branch in submit.                       | Old-epoch transaction commits instead of rejecting.                 |
| Last writer                       | Disable the later-commit overlap check.                          | Stale undo applies instead of `noop`.                               |
| WIP skip                          | Treat a failed dry run as accepted.                              | Final history transaction rejects instead of `noop` + reason.       |
| Author only                       | Remove the target-actor check.                                   | Another actor's undo commits instead of `PERMISSION_DENIED`.        |
| Access roles                      | Remove the owner preview guard.                                  | Editor preview becomes 200 instead of 403.                          |
| Capability pin                    | Advertise only `offlineQueue`.                                   | Welcome capability test fails.                                      |
| State privacy                     | Add a `privateState` field to the state response.                | Checkpoint schema/privacy assertion fails.                          |
| Deletion undo                     | Stop exempting restored ids from the tombstone check.            | Deletion undo is rejected and the tombstone remains.                |

## Contract problems

### TASK56-CP-01: the checkpoint document has no drafted storage home

`contracts-draft/storage.sql` has `checkpoints.object_key` but no document column or object-store
port. The demo stores the checkpoint JSON in a server-local `checkpoint_documents` table keyed by the
same id. This is not exported as a public type, but the draft DDL or an object-store contract should
define where the checkpoint document lives.

### TASK56-CP-02: the versions HTTP bodies are not drafted

`contracts-draft/openapi.json` marks `listVersions`, `createVersion`, `previewRestore` and
`restoreVersion` as "Body not drafted", and `createVersion` has no request body. The server uses
local draft interfaces in `apps/server/src/versions.ts`
(`VersionSummary`, `VersionList`, `VersionCreate`, `VersionPreview`, `VersionRestore`) and accepts an
optional `{name}`. These are not package declarations and need a contract ruling before a client can
rely on them.

### TASK56-CP-03: the state route query is not declared

The `getState` operation description says "Query epoch and seq select a frozen checkpoint", but the
path declares no query parameters. The server implements `?epoch=&seq=`; the OpenAPI document should
declare them.

### TASK56-CP-04: undo/redo target semantics and private rule writes

The wire names `history.undo` and `history.redo` are draft. The server defines undo as targeting the
original transaction and redo as accepting the undo transaction or the original transaction with a
stored history link. `commits` does not persist `privateWrites`, so undo of private rule state (for
example a workshop vote budget) is not implemented. A contract ruling should settle both.

### TASK56-CP-05: recovery metadata extends the commit table

The server adds a local `commits.restored` JSONB column and a `history_links` table to replay
restored tombstones and resolve redo targets. The draft `commits` table has no field for either. It
should be added to the DDL, or the design should move the information into a declared column.

## New strings

- Version: `Version N`, `Before restore`.
- Undo/redo: `Only the author can undo this transaction`, `A newer transaction changed this field`,
  `The transaction belongs to another epoch`, `Nothing to undo`, `Nothing to redo`,
  `A history operation must be alone`.
- HTTP: `Role cannot create versions`, `Only an owner can preview a restore`,
  `Only an owner can restore`, `The board changed since the preview`,
  `No checkpoint at that epoch and seq`, `epoch and seq are required`, `Version not found`.
- README settings: `CHECKPOINT_COMMITS`, `CHECKPOINT_BYTES`.

## Not verified

- Physical devices, real TLS/WSS and browser CORS; this is a Node service check.
- The real `@blanco/shared-client` adapter E2E remains S5 (TASK51-CP-01); these tests use raw
  WebSocket clients.
- Multi-process databases, process death during a disk write, backup restore, upgrades and rate
  limits (R-22).
- The checkpoint object store is a local PGlite table, not a real object store.
- Undo/redo of private rule writes, text-engine checkpoints (`engineState` is empty in S3), assets
  and presence, which are later phases.
- The full root check passed while other agents were still editing `apps/demo` and TASK-60 files;
  it may change until those changes settle.

## Fixes

Fixed TASK56-01 to TASK56-09 in `apps/server`, each with a regression in
`apps/server/src/recovery.test.ts`. Nine of the ten new regressions failed on the pre-fix tree;
the tenth is the restart guard that kills the “ignore the checkpoint” mutation Codex reported.

| Finding   | Fix                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TASK56-01 | The reset bus now sends `reset` then `ready(epoch, seq)` for the new checkpoint while the restore still holds the room lock. The connected-client regression receives both before the first epoch-2 commit and ack.                                                                                                                                                                                                  |
| TASK56-02 | A deletion undo no longer broadcasts an unreplayable `node.add`. The commit atomically writes a checkpoint at the new head with the tombstone already removed, its outbox entry is a `reset`, and the room receives `reset` and `ready`; ordinary raw `node.add` of a deleted ID is still refused. The client’s normal reset path installs the authoritative state and tombstone set.                                |
| TASK56-03 | An `edge.put` is now an overlapping whole-edge write. A later edge property write blocks the old edge body from being restored, and a later `edge.put` blocks an earlier property write. Both directions have a regression.                                                                                                                                                                                          |
| TASK56-04 | `planInverse` validates the whole writer-eligible inverse first. Only an aggregate refusal falls back to the per-operation skip path. The two-card WIP-1 swap is undone as one valid transaction, and the single blocked move still returns `noop` with its reason.                                                                                                                                                  |
| TASK56-05 | Before a checkpoint is written, the server replays the last checkpoint and every stored commit through the head and compares the canonical scene digest and tombstone set with the live projection. A mismatch refuses the new checkpoint and keeps the safe baseline. A restart test also requires the nonempty restored `seq=0` checkpoint to be used by the in-memory projection, not only by the state endpoint. |
| TASK56-06 | `historyLink` and the outbox entry travel inside the commit transaction. There is no post-commit link write. A faulted link insert rolls back the commit, head change, receipt and outbox; the retry commits once and leaves one link.                                                                                                                                                                               |
| TASK56-07 | Version-creation receipts use `POST /boards/{boardId}/versions` with the concrete board id substituted. Two boards can use the same actor, key and body and each get its own version and checkpoint.                                                                                                                                                                                                                 |
| TASK56-08 | Restore closes every `blanco.workshop.round` in the restored document and recomputes the digest. The new epoch has no copied private rule state, so an old vote is refused and a newly created round accepts votes.                                                                                                                                                                                                  |
| TASK56-09 | A same-epoch `hello` with `since > head` takes the reset path; a matching cursor at the head still stays incremental.                                                                                                                                                                                                                                                                                                |

The deletion-undo checkpoint is replayed against its previous safe baseline after the commit; a mismatch deletes it and suppresses the reset, so no unverified checkpoint is published.

### TASK56-02 note

No public tombstone-clearing operation exists in the draft model. Rather than invent a server-only
op shape, the undo is published on the client’s normal reset path: the authority removes the
tombstone in the new checkpoint and the checkpoint document carries the resulting tombstone set.
The deletion add is not sent as a live commit. A future draft op for authoritative restoration can
replace this path without changing the wire rules now.

### Commands

| Command                                                    | Result                               |
| ---------------------------------------------------------- | ------------------------------------ |
| `npx vitest run apps/server/src --maxWorkers=3 --no-color` | 4 files, 68 tests passed.            |
| `npm run typecheck -w @blanco/server`                      | Exit 0.                              |
| `npx eslint apps/server --max-warnings 0`                  | Exit 0, no diagnostics.              |
| `npx prettier --check apps/server`                         | All matched files formatted.         |
| `npm run check`                                            | Exit 0; 94 files, 1135 tests passed. |

`npm run check` output:

```text
Test Files  94 passed (94)
     Tests  1135 passed (1135)
  Duration  19.37s
```

The pre-fix curated run in the copy reported `9 failed | 1 passed` for the TASK56 probes. The
remaining passing probe is the new checkpoint-cutover/restart guard; ignoring the checkpoint in
room construction makes it fail, which is the mutation Codex reported.

## Fixes 2 (Codex)

- **TASK56-02.** Live delivery and catch-up both use a same-epoch `reset` and `ready` when
  their cursor crosses a deletion undo. The verified checkpoint retains the restored object's
  ID and clears that object's tombstone. A reconnect starts with that checkpoint or a later
  verified checkpoint and receives ordinary commits only after the checkpoint watermark.
  A client already at the restoration watermark stays on incremental catch-up. Ordinary
  submits still cannot add a tombstoned ID.
- **TASK56-10.** The deletion-undo transaction stores its commit, accepted receipt, history
  link, and checkpoint-required outbox intent together. It stores no checkpoint or
  externally readable reset URL. After verification, a separate transaction creates the
  checkpoint, resolves the covered intents, and writes the reset outbox event. State,
  reconnect and version pinning can then use the checkpoint. A mismatch logs a fixed
  message without record content, keeps the prior checkpoint current, and preserves the
  durable ack. The room withholds frames beyond an undisclosed restoration until it can
  publish one verified reset through a later checkpoint attempt.
- **TASK56-11.** Edge body writes overlap edge properties while named text occupies a separate
  address. An endpoint edit and a label edit can each be undone across the other. An
  ordinary edge-body inverse does not clear a tombstone or require a checkpoint.
- **TASK56-12.** Checkpoint verification checks base identity, contiguous stored sequences
  through the expected head, canonical scene digest and tombstones. A missing overwritten
  write fails verification even when the final scene has the expected digest.

The reset and ready frames use the existing wire contract. A dedicated restore operation
on the wire is a possible follow-up and is outside S3. Test failures are injected with
storage decorators and a stderr spy. No test callbacks were added to production handlers.

### Red-first evidence

Before production changes, the strengthened TASK56-02 regression and the new TASK56-10,
TASK56-11 and TASK56-12 cases failed on the previous behavior. TASK56-11 is parameterized over
both text and endpoint writes.

```text
$ npx --no-install vitest run apps/server/src/recovery.test.ts -t 'TASK56-02|TASK56-10|TASK56-11|TASK56-12' --no-color
TASK56-02: reconnect received commit with node.add where the live stream had reset
TASK56-10: AssertionError: expected 200 to be 404 // Object.is equality
TASK56-11: both cases received a noop ack where an applied ack was expected
TASK56-12: latest checkpoint was 3 where the previous seq 0 checkpoint was expected
Tests  5 failed | 19 skipped (24)
```

The final regressions also check live and reconnect reset equivalence, catch-up of a
subsequent ordinary commit, an unchanged durable receipt after verification failure,
refusal to pin an unverified version, and recovery of connected peers when verification
can complete.

### Commands

The full check ran in a copy outside the repository to avoid concurrent changes during
the run. Format, lint, workspace typecheck, and all Vitest tests passed.

```text
$ npm run check
> npm run format:check && npm run lint && npm run typecheck && npm run test
All matched files use Prettier code style!
Test Files  94 passed (94)
     Tests  1139 passed (1139)
  Duration  17.96s
```

The server suite reported 72 passing tests in four files. The real shared-client browser
run remains S5.
