# TASK-44 shared client phase 2

Stopped at the storage contract review, as the brief directs when a required field is missing. TR-46 failure path 2 requires recovery of pending work and drafts after reopen. The declared IndexedDB layout cannot round-trip a transaction draft exposed through `Session.drafts`. [Task brief](../TASK-44-shared-client-phase2.md) · [TR-46](../../specs/sync-and-server.md#tr-46)

## Files

- `docs/tasks/reports/TASK-44-codex.md`

## Exports

No exports added. The addendum's dependency boundary is compatible with declaring the two ports independently from public model and session types and checking assignability in the demo. The compatibility check awaits the storage contract ruling.

## Commands

- `npx prettier --write docs/tasks/reports/TASK-44-codex.md` formatted this report.
- `npx prettier --check docs/tasks/reports/TASK-44-codex.md` reported that all matched files use Prettier code style.
- No package done-checks ran because implementation stopped before adding tests or changing code.

## Guesses

None.

## Contract problems

### TASK44-C01 — DraftRecord cannot persist a transaction draft

`DraftRecord` stores one addressed field's text, a timestamp, and a coarse reason. Its key is `[boardId, actorId, nodeId, fieldKey]`. A session `Draft` needs the original transaction ID and epoch, submitted operations, affected IDs, full problem, optional description, and zero or more submitted text fields. An isolated offline `node.place` has zero text fields, so there is no valid field row for it. Two transactions from different epochs writing the same field also have the same field-draft key. After reopen the adapter could neither reconstruct both transaction drafts nor discard one by its transaction ID. Retaining the journal supplies submitted ops and epoch, but the current journal and outbox records do not carry the draft's problem or associate field-draft rows with a transaction. [IndexedDB records and keys](../../../packages/local/src/store.ts) · [Session draft declaration](../../../packages/session/src/contracts.ts)

**Ruling needed.** Define a durable transaction-draft record keyed by board, actor, epoch and transaction ID. Keep the field-level `DraftRecord` for text recovery, and define how its writes, the transaction draft and outbox removal commit atomically. The schema and migration are outside this task's current write scope.

### TASK44-C02 — PresencePort has no declared failure result

The brief requires local rejection with `TOO_LARGE` for an oversized presence payload. `PresencePort.set(value)` returns `void`, and the port has no error channel. A caller cannot receive a typed failure through the existing contract. Decide whether to return `Result<void>` or specify another error surface. [PresencePort](../../../packages/session/src/contracts.ts) · [Reference limits](../../specs/sync-and-server.md#reference-limits-p18)

### TASK44-C03 — Actor binding and the existing shared outbox key need an explicit interpretation

`OutboxRecord` and `JournalRecord` carry `actorId`, which supports actor-filtered recovery, but both primary keys are `[boardId, epoch, txnId]`. Two actors using the same caller-supplied transaction ID in a board epoch address the same rows. Confirm whether the phase 2 store must preserve both queues independently, which requires actor-qualified storage keys, or should preserve the existing keys and reject a cross-actor collision atomically without replacing the original record. The latter is consistent with authority-wide transaction deduplication by board and transaction ID. [Local keys](../../../packages/local/src/store.ts) · [Submission and deduplication](../../specs/sync-and-server.md#submission-p14)

## Not verified

Phase 2 behavior, the IndexedDB reopen tests, and structural port compatibility were not verified. The shared client, local adapter, demo compatibility file, and uncommitted TASK-38 files were left untouched.
