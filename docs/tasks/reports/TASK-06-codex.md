# TASK-06 — local session core

## Files

- `packages/local/src/backend.ts`: draft backend records, fencing claims/outcomes, LocalBackend and LocalClock.
- `packages/local/src/memory-backend.ts`: isolated in-memory backend with atomic snapshots/journal/private state and monotonically increasing fencing tokens.
- `packages/local/src/adapter.ts`: local adapter, lease lifecycle, synchronous submit, durable serial write queue, rollback and reopen deduplication.
- `packages/local/src/text.ts`: per-session shared text anchors, binding subscriptions and text.replaceIf submission.
- `packages/local/src/json.ts`: internal JSON isolation, canonical operation serialization and Problem construction.
- `packages/local/src/local.test.ts`: accepted adapter-contract harness and local-core regressions.
- `packages/local/src/index.ts`: exports backend contracts and adapter/backend factories.
- `docs/tasks/reports/TASK-06-codex.md`: this report.

`store.ts` is unchanged. No other package, dependencies or configuration was edited. No git add, commit, stash or checkout was run.

## Exports

- `LocalBackend`, `LocalClock`: the requested asynchronous storage boundary and injected time/renewal scheduler. No browser globals or explicit DOM types are introduced by the core.
- `LoadedBoard`, `TransactionWrite`, `LeaseClaim`, `LeaseOutcome`, `LocalJournal`: draft records based on BoardRecord, JournalRecord and LeaseRecord. A write contains its own confirmed scene and sequence, journal entry and staged private state. LocalJournal distinguishes original submitted operations/digest from expanded replay operations and keeps affected/removed IDs.
- `LocalAdapterOptions`, `createLocalAdapter`: Adapter with owner role and history/export capabilities. Submit calls runTransaction over the current optimistic scene and private state, immediately returns a volatile receipt and notifies local changes. Backend writes execute in submission order. Only a successful atomic write advances seq and settles that receipt; pending state is never reported durable.
- `createMemoryBackend`: independent board and lease maps per invocation, snapshot isolation at the storage boundary, contiguous write sequences, atomic write failure injection and backend-level transaction-ID checks. Lease counters survive release; takeover increases the token and stale claims cannot write, renew or release the current lease.

Internal text/JSON helpers are not re-exported from the package entrypoint.

## Commands

Tests were written before implementation; the first test run failed because adapter.ts did not yet exist. The final scoped done-check is:

```text
npx vitest run packages/local
Test Files  1 passed (1)
Tests       23 passed (23)
(exit 0)

npm run typecheck -w @blanco/local
> @blanco/local@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json
(exit 0)

npx eslint packages/local --max-warnings 0
(no output; exit 0)

npx prettier --check packages/local
Checking formatting...
All matched files use Prettier code style!
(exit 0)
```

Formatting writes targeted only the new/changed files inside packages/local/src/.

The accepted `defineAdapterContract` suite runs directly against the implementation and memory backend (10 tests). The 13 local tests cover:

- A held write keeps its receipt volatile, seq unchanged, pending ID visible and durable false until commit.
- Of three queued transactions, the second fails QUOTA: the first stays committed, the second and third settle QUOTA, and one correction notification reports their affected-ID union. Reopen sees only the first effect.
- A live competing lease opens read-only; an expired takeover fences the old writer, rolls back its pending write and makes it read-only.
- Same-ID retries return the identical receipt; reopened journal entries retain the original settlement and reject a different digest with ID_REUSE.
- Two bindings share anchor shifts; anchors strictly inside replaced text become invalid.
- Two boards and two backend instances remain independent.
- Close drains its queue, is idempotent, stops renewal and converts a close-time QUOTA failure to UNAVAILABLE for pending receipts.
- Staged private writes roll back with the public scene, persist on commit and survive reopen. A retry of a loaded domain command does not expand or increment private state again.
- Canonical operation digests ignore object insertion order, preserve array order and retain rejected-ID identity for the live session.
- Renewal prevents premature takeover; stale release cannot release a successor's lease.
- Failed load releases an acquired lease.
- History is rejected with VALIDATION; the asset port answers UNAVAILABLE and assets capability is absent.
- Failed text writes notify bindings once locally and once with corrected text.

## Guesses

Draft choices are recorded in the relevant new types/function comments:

- **Storage payload:** LoadedBoard holds a confirmed Scene, BoardRecord, ordered LocalJournal entries and a private-state object. TransactionWrite carries the full next snapshot and one journal entry. TASK-07 can project this into boards/nodes/edges records while preserving the atomic grouping. It must not persist a later optimistic scene in place of the write's captured scene.
- **Journal identity:** LocalJournal adds `digest`, `submittedOps`, `affected` and `removed`. The digest is SHA-256 of recursively key-sorted JSON of the original ops array; operation order is preserved. JournalRecord.ops stores normalized replay operations. No camera or other session state participates in the digest.
- **Private state:** the backend atomically stores staged private state alongside each public transaction. Failed suffixes restore the preceding private state as well as applying public inverses. Ordered null writes from the pipeline delete keys. A persistent private-state schema/write-group ruling is needed for TASK-07.
- **Fencing:** takeLease treats any active unexpired lease as held, including the same tab ID. Renew only refreshes an existing matching claim; it never takes over. Released leases retain their counter so a future lease cannot reuse a token. A backend UNAVAILABLE write triggers a renewal check to distinguish lease loss from other unavailable storage. A failed renewal conservatively makes the session read-only.
- **Generated IDs:** IDs combine tab ID, lease token and a per-session counter, skipping IDs already seen. Callers still control txnId for retries. Failed/rejected IDs are retained in memory; only journaled committed IDs survive reopen.
- **Anchors:** positions are UTF-16 string indices. Boundaries remain attached to the outside of replaced content, interior anchors invalidate, and insertion anchors move right. A binding replacement supplies its exact range; arbitrary raw text changes/corrections use a minimal common-prefix/suffix range. Invalidated anchors do not resurrect on correction. Binding release drops its listeners and owned anchors; session close drops all bindings.
- **Backend exceptions:** rejected backend promises map to UNAVAILABLE. Returned backend failures preserve their code except during close, when outstanding receipts receive UNAVAILABLE. Plugin callbacks invoked synchronously during submit retain the rules pipeline's exception behavior.

## Contract problems

1. **Private-state persistence is not declared by store.ts.** Rule plans may contain private writes, but LOCAL_STORES and WRITE_GROUPS.applyTransaction contain no private-state partition. The new draft backend payload makes atomicity explicit without changing protected declarations; TASK-07 needs an approved persistent representation.
2. **JournalRecord lacks a submitted-payload digest.** Normalized operations alone cannot establish identity for domain.run retries because expansion depends on scene/private state. LocalJournal extends the protected record with original submitted operations and their digest. TASK-07 must preserve these additions.
3. **History capability precedes undo implementation.** As explicitly instructed, the adapter declares history while rejecting history.undo/history.redo with VALIDATION. UI must not infer implemented undo/redo from this temporary capability declaration alone.
4. **Receipts are immutable observations.** A new receipt remains `local: "volatile"` even after settlement; durable completion is expressed through settled, snapshot.seq/pendingIds and SessionStatus. Loaded committed receipts are reconstructed with `local: "persisted"`. There is no mutable receipt-update contract.

No protected declaration was changed to conceal these gaps.

## Not verified

- No IndexedDB, browser reload/crash, actual disk quota, browser cross-tab locking or physical durability. Memory-backend tests demonstrate atomic core behavior under held writes and injected failures, not persistent storage guarantees.
- No shared backend, network deduplication, epochs, publication, assets, outbox/draft recovery or history implementation. This core opens local boards only and uses epoch 0.
- No real text CRDT or concurrent shared text engine. Anchors are session-local and not persisted.
- No cancellation of an already-running backend operation; an aborted open is checked between awaited steps and releases its acquired lease when those steps finish. The backend interface has no cancellation parameter.
- No adversarial mutation of readonly snapshots or plugin callback inputs, and no throwing subscriber callbacks. Inputs are JSON-copied on submission and memory storage reads/writes are isolated; returned scene structures are not recursively frozen.
- These tests use the current accepted session contract and current rules pipeline. No model/rules/session/editor files or root-wide checks were changed or run.

## Fixes

Adapted to the coordinator's TASK-06 review ruling and committed store declarations. This supersedes the original private-state/journal extensions and history capability discussion above.

- **Files changed:** `packages/local/src/backend.ts`, `adapter.ts`, `memory-backend.ts`, `local.test.ts`, and this report. `store.ts` was not edited.
- **Private state:** LoadedBoard now uses the declared `PrivateStateRecord[]`. TransactionWrite carries the pipeline's ordered `privateWrites`; the memory backend applies them to private-state records in the same atomic commit as scene, board and journal. Null deletes the record. The adapter reconstructs its optimistic lookup from these records. The custom persistent private-state snapshot format is removed.
- **Journal:** removed LocalJournal entirely. LoadedBoard and TransactionWrite use JournalRecord directly. Writes store original operations in `submitted`, their canonical SHA-256 in `digest`, and normalized operations in `ops`. The custom submittedOps/affected/removed fields are gone. Reopened receipt affected IDs and deletion tombstones are derived from normalized journal operations, with live IDs excluded from tombstones.
- **Capabilities:** now exactly `["export"]`. History operations still reject with VALIDATION, and assets remain unavailable. Receipt behavior is unchanged, as accepted.
- **Regression evidence:** before implementation, the revised capability and private-record tests failed on the previous behavior. Added coverage checks the approved journal fields, absence of custom fields, atomic private deletion including QUOTA rollback and reopen, and reconstruction of affected IDs/tombstones from the standard journal. Existing same-ID/different-digest and domain-command reopen tests continue to pass.

Scoped done-check:

```text
npx vitest run packages/local
Test Files  1 passed (1)
Tests       25 passed (25)
(exit 0)

npm run typecheck -w @blanco/local
> tsc --noEmit -p tsconfig.json
(exit 0)

npx eslint packages/local --max-warnings 0
(no output; exit 0)

npx prettier --check packages/local
Checking formatting...
All matched files use Prettier code style!
(exit 0)
```

Contract problems 1–3 above are resolved by the declarations and ruling. Persistent IndexedDB behavior remains TASK-07; these checks cover the local core and memory backend only. No other package or root-wide check was changed or run.
