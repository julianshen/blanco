# TASK-44: shared-board adapter, phase 2 (presence, resources, durable pending work)

Write directories: `packages/shared-client/src/` and `packages/local/src/` (not `store.ts`). Do not
edit `packages/session` or `packages/model`; report a missing declaration as a contract problem.
Never check out, restore or stash any file. Builds on the committed phase 1 (TASK-42).

Read: `docs/specs/sync-and-server.md` "WebSocket frames" (`presence.set`, `resource.changed`),
"Reference limits", "Session states" (reconnect), TR-46 failure path 2; `docs/specs/product.md`
C-07 and B-03; `docs/specs/architecture.md` p12 (local partitions) and p22 ("Bind pending work to
actor, room and epoch"); `packages/local/src/store.ts` (`OutboxRecord`, `DraftRecord`,
`REOPEN_ORDER`); `packages/session/src/contracts.ts` (`PresencePort`, `ResourcePort`, `DraftPort`).

## 1. Presence (`Session.presence`, declare the `presence` capability)

- `set(value)` sends `presence.set`, throttled to 15 updates per second (latest value wins, never a
  queue) and rejected locally above 4 KiB (`TOO_LARGE`). `set(null)` clears.
- `subscribe` reports the other members from server `presence.set` frames. A member whose value is
  `null`, or who is not refreshed for 30 s `[draft]`, is removed.
- Presence never advances the watermark and is never journaled (arch p18). After reconnect, resend
  the latest own value once `ready` arrives.

## 2. Resources (`Session.resources`)

- `call(operationId, input)` goes through an injected `http(operationId, input)` port (the HTTP
  client is not part of this task); `Problem.retryable` is passed through, never retried inside.
- `subscribe` fires on `resource.changed` with `kind` and `id`. After every reconnect, fire one
  `("*", "")` notification `[draft]` so hosts requery (arch p18 "Requery after reconnect").

## 3. Durable pending work and drafts (TR-46 failure path 2)

- New port in shared-client, `PendingStore`, with one implementation in memory (phase 1
  behaviour) and one in `packages/local` over the existing IndexedDB stores (`outbox`, `journal`,
  `drafts`). The local adapter package owns the schema; do not change `store.ts`. If a needed field
  is missing, stop and report.
- Every pending transaction is written before it is sent, keyed and bound to `(boardId, actorId,
epoch)`. On reopen the adapter restores pending work and drafts for the same actor and board, and
  `hello` catches up before anything is resent under its original id.
- Work bound to another actor is never loaded into this session (arch p22). Work from an older epoch
  reopens as drafts, never resent (R-18 item 3).
- A text draft from a rejected or deleted target is written as a `DraftRecord` with its reason.

## Tests

- Presence: throttling keeps the latest value; oversize is rejected; expiry and null remove a
  member; resend after reconnect; presence frames do not change `snapshot().seq`.
- Resources: call passes the problem through unchanged; notifications and the reconnect requery.
- Durable: submit offline, close, reopen with the IndexedDB store (fake-indexeddb), reconnect: each
  transaction has exactly one effect at the fake authority, with its original id. Another actor's
  outbox is not loaded. An old-epoch outbox becomes drafts. Extend the phase 1 model check with
  random close-and-reopen steps.
- The adapter contract suite still passes.

## Report

`docs/tasks/reports/TASK-44-codex.md`, Prettier-formatted, with the scoped done-check output for
both packages and any contract problems.

## Contract ruling (TASK44-C01)

Coordinator change in `packages/local/src/store.ts` (`LOCAL_DB_VERSION` 2): a new store `txnDrafts`
keyed `[boardId, actorId, epoch, txnId]` holding `TxnDraftRecord` (problem, description, ops,
affected ids, submitted texts, `isolatedAt`), and a write group `isolateShared` (`journal`,
`outbox`, `txnDrafts`, `drafts`). Isolating a pending transaction deletes its journal and outbox
records and writes its `TxnDraftRecord` plus one field `DraftRecord` per text it wrote, in that one
group. `discard` deletes the transaction draft and those field drafts in the same group.
Field-draft reasons map from the problem: `STALE_EPOCH` gives `old-epoch`, `DELETED` gives
`deleted-target`, anything else gives `rejected`. Reopen reads `txnDrafts` last (`REOPEN_ORDER`)
and loads only the session actor's records. The upgrade path already creates missing stores; add a
test that a version 1 database opens at version 2 with its data intact.
