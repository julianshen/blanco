# TASK-44 shared client phase 2

Implemented live presence, HTTP resource delegation, and opt-in durable pending work. The IndexedDB port uses the coordinator's version 2 layout. It writes the outbox and journal atomically, persists the send marker before transmission, and waits for transaction completion before reporting a storage transition. Reopen restores only the requesting actor's entries, catches up through Ready, then retries the original wire transaction. Older-epoch work becomes copyable drafts. A covering checkpoint and a lost ACK still produce one authority-side effect.

Presence coalesces outgoing updates to the latest value, validates the UTF-8 payload before sending, expires other members, and refreshes the local value on Ready after reconnect. Resource calls forward the injected HTTP result unchanged. Resource subscribers receive the specific changed resource and one invalidation after reconnect.

## Files

- `packages/shared-client/src/index.ts`
- `packages/shared-client/src/phase2-contracts.ts`
- `packages/shared-client/src/pending-store.ts`
- `packages/shared-client/src/presence.ts`
- `packages/shared-client/src/shared-adapter.ts`
- `packages/shared-client/src/shared-adapter.test.ts`
- `packages/shared-client/src/testing/authority.ts`
- `packages/shared-client/src/text.ts`
- `packages/shared-client/src/websocket.ts`
- `packages/shared-client/src/websocket.test.ts`
- `packages/local/src/idb.ts`
- `packages/local/src/idb-backend.ts`
- `packages/local/src/index.ts`
- `packages/local/src/pending-store.ts`
- `packages/local/src/pending-store.test.ts`
- `apps/demo/src/pending-store-compat.ts`
- `docs/tasks/reports/TASK-44-codex.md`

## Exports

- Shared `PendingStore`, `PendingScope`, `PendingRecord`, and `PendingSnapshot` describe load, queue, transmission, settlement, isolation, and discard in terms of public model and session types.
- `createMemoryPendingStore()` provides a host-owned in-memory implementation that can be retained across adapter opens.
- The root shared `SharedAdapterOptions` extends the existing connection options with injected HTTP and pending-store ports. `SharedClientAdapter` and `SharedClientSession` describe the shared adapter's definite presence and resource ports and the typed presence validation result.
- Local `createIndexedDbPendingStore()` implements the same structural port using the existing store declarations. Neither package imports the other.
- Demo `CompatibleIndexedDbPendingStore` is a type-only assignability check at the permitted cross-package boundary.
- Internal local IndexedDB helpers are shared with the existing local backend. Internal shared helpers handle timer-bound presence and recover submitted text literals from the normalized journal.

## Commands

| Command                                                                                                   | Observed result                                                                                                                                                                                                       |
| --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Initial focused Vitest run for presence, resources, reopen and version 2 storage                          | Seven failures before implementation.                                                                                                                                                                                 |
| `npx vitest run packages/shared-client/src packages/local/src`                                            | 8 files passed, 121 tests passed. Includes the adapter contract and 500 seeded two-client schedules with close and reopen.                                                                                            |
| `npm run typecheck -w @blanco/shared-client -w @blanco/local -w @blanco/demo`                             | All three TypeScript checks exited 0, including the demo compatibility assignment.                                                                                                                                    |
| `npx eslint packages/shared-client packages/local apps/demo/src/pending-store-compat.ts --max-warnings 0` | Exit 0, no output.                                                                                                                                                                                                    |
| `npx prettier --check packages/shared-client packages/local apps/demo/src/pending-store-compat.ts`        | All matched files use Prettier code style.                                                                                                                                                                            |
| `npx vitest run apps/demo/src/task44-idb-integration.test.ts` in the temporary composition copy           | 1 file passed, 2 tests passed. The shared adapter and fake authority reopen against fake IndexedDB, check that the original ID sends once after Ready, and check a restored old-epoch text draft and actor isolation. |

The IndexedDB tests cover version 1 to 2 upgrade without data loss, scope validation, old-epoch and deleted-target reason mapping, two transaction drafts sharing a field, and a quota abort after the transaction-draft write. The abort leaves the outbox and journal intact.

## Guesses

- **[draft] Store lifetime and recovery.** The durable and host-owned in-memory stores are injected. Omitting the store preserves phase 1 session-scoped memory behavior. An open with saved pending work obtains its confirmed baseline from the authority before replay. This port persists pending journals and drafts.
- **[draft] Timers and notifications.** Presence uses the requested 30-second expiry, 67 ms minimum spacing, and the newest live session's value for each actor. The reconnect invalidation sent to resource listeners is `("*", "")`. An HTTP port is optional for existing hosts and an unavailable port returns `UNAVAILABLE`.
- **[draft] Field drafts.** The field table retains one row per actor and field. Discard removes the field row written by that transaction draft and restores a surviving draft for the same field when applicable. The transaction-draft store remains the complete source for `Session.drafts`.
- **[draft] Storage failures.** Failed persistence settles the affected session's outstanding receipts with the storage problem and stops queued writes. A later open can recover earlier committed storage. The write-ahead sent marker can cause an extra idempotent retry if the process stops before actually sending.

## Contract problems

- **TASK44-C01 resolved by `6d573cb`.** IndexedDB version 2 persists typed transaction drafts and field-draft copies in `isolateShared`. `store.ts` was used as declared.
- **TASK44-C02 remains on the generic session type.** The concrete shared session returns `Result<void>` from presence `set`, including `TOO_LARGE` for oversized payloads. The existing generic `PresencePort.set` is typed as returning `void`. Code that only knows `Session` cannot observe the typed result without a session contract ruling.
- **TASK44-C03 uses the existing outbox and journal keys.** Actor-filtered reads and an atomic `ID_REUSE` on a same-board, same-epoch, same-ID cross-actor collision prevent another actor from reading or replacing that pending work. This follows the authority's shared transaction-ID namespace and preserves the current schema.

## Not verified

The persistence runs use fake IndexedDB, and the transport tests use a fake authority and a socket double. No production HTTP service or browser IndexedDB shutdown was exercised. The working-tree integration probe lived outside the repository so it could compose both packages without adding a cross-package test dependency.
