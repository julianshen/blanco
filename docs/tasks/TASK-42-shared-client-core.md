# TASK-42: shared-board adapter, phase 1 (connection, pending queue, recovery)

Write directory: `packages/shared-client/src/` only, plus its `package.json` if a dependency is
needed (say why). Do not edit `packages/session`, `packages/model` or any other package; if a
declaration is missing, stop and report it as a contract problem. Never check out, restore or
stash any file.

Read: `docs/specs/sync-and-server.md` "Session states", "Submission", "Conflicts" (deletion,
structural), "TR-46" failure paths 1 and 3, "WebSocket frames", "Reference limits";
`docs/specs/revisions.md` R-13 and R-18 (both are the rules of record here); `packages/session/src/contracts.ts`
and `contract.ts` (the adapter contract suite); `packages/model/src/wire.ts` (frames, `Txn`,
`Problem`); `packages/rules` (`runTransaction`); `packages/local/src/adapter.ts` for how an adapter
is built in this repo. CLAUDE.md hard rules 3, 4, 8, 9, 10.

## Scope of phase 1

In: the session state machine, handshake (incremental and reset paths), submit with speculative
layers, `ack`/`commit` in either order, sequence gaps, rejection with `dependsOn` invalidation,
epoch barrier, reconnect with backoff, checkpoint reconciliation, and `text()` through
`text.replaceIf` over the whole field (no `richTextMerge`).

Out (later phases, leave absent and do not declare the capability): `presence`, `resources`,
`history`, Yjs text, durable pending storage across page reloads, assets beyond returning
`UNAVAILABLE`.

## Design (coordinator decisions, `[draft]`)

- `createSharedAdapter(options)` with injected ports, no globals (hard rule 3):
  - `transport.connect(url): Connection` where `Connection` has `send(frame)`, `close()` and
    listeners for message and close. A browser `WebSocket` implementation lives beside it.
  - `issueTicket(boardId): Promise<Result<{ url, ticket }>>` and `fetchState(stateUrl)`, both
    injected (the HTTP client is not part of this task).
  - `rules` (shapes and domain rules, the same ones the server uses), `newId`, `actor`, `clock`
    and `random` (for backoff jitter) so tests are deterministic.
- **Projection:** confirmed state at watermark `(epoch, seq)` plus each pending transaction's
  speculative layer, replayed in order through `runTransaction`. `snapshot()` is the projection.
  A remote commit applies to the confirmed state, then pending layers replay on top; a layer that
  no longer validates is removed and rejected locally with the pipeline's problem.
- **Status:** `opening` until the first `ready`; `online { pending }` only after the matching
  checkpoint and the contiguous prefix through `ready` are applied (R-18 item 4); `offline
{ pending }` while disconnected; `read-only { reason: "role" | "epoch" }` per
  `welcome`/`role.changed`. Hard rule 8: a receipt settles only on `ack`, never on local apply.
- **Watermarks are `(epoch, seq)` pairs** (R-18 item 2, R-13). Duplicate commits within one epoch
  are ignored; a gap is buffered and triggers resync.
- **Retry:** a pending transaction is resent under its original id after reconnect (hard rule 9).
  The server's `Problem.retryable` decides whether a reject is final. Problems the client creates
  itself use: `UNAVAILABLE` and `RATE_LIMITED` retryable, all others not.
- **Epoch barrier (R-18 item 3):** on an epoch change, move every pending transaction into
  drafts at once (kept for copying, never resent automatically), and discard any checkpoint fetch
  or buffered frame from an older handshake generation.
- **Checkpoint reconciliation (R-18 item 5)** exactly as written.
- **Deletion wins:** a pending edit to an object a commit removed is rejected with `DELETED`
  and the client never recreates it (TR-46 failure path 3).
- **Limits:** enforce 100 ops per transaction and the 512 KiB frame before sending (`TOO_LARGE`).
- Backoff: exponential from 500 ms to 30 s with full jitter `[draft]`; every reconnect asks for a
  fresh ticket.

## Fake authority (test support, in `src/testing/`)

An in-memory server speaking the frames: receipts deduplicated on `(boardId, txnId)` with digest
comparison (`ID_REUSE`), validation through `runTransaction` with the same rules, `head+1`
commits, epochs and reset with a frozen state, and controls to drop, delay, duplicate or reorder
frames, sever the connection and change the epoch. It is a test double, not the reference server.

## Tests

- The adapter contract suite from `packages/session/src/contract.ts` passes.
- TR-46 failure path 1: `ack` lost after commit; reconnect resends the same id; one effect.
- `ack` before `commit` and `commit` before `ack` give the same final state and receipt.
- A rejected transaction invalidates its `dependsOn` successors; unrelated pending work survives.
- Epoch change while transactions are pending: they become drafts, nothing is resent, the view
  equals the new epoch's state.
- Reset path: frames arriving during the checkpoint fetch are buffered and applied in order; a
  superseded fetch is discarded.
- R-18 item 5: a pending transaction already inside the checkpoint is not applied twice.
- Not online before `ready`.
- **Model check:** a seeded run of at least 500 random schedules over two clients and the fake
  authority (submits, drops, duplicates, reorders, disconnects, epoch changes). After quiescence:
  every client's snapshot `canonicalJson` equals the authority's state, every accepted
  transaction took effect once, no draft was resent, and statuses ended `online`.

## Report

`docs/tasks/reports/TASK-42-codex.md`, Prettier-formatted, with the scoped done-check output
(vitest, typecheck, eslint, prettier for `packages/shared-client`) and any contract problems.

## Contract ruling (TASK42-C01)

New coordinator declarations in `packages/session/src/contracts.ts`: `Draft`, `DraftPort` and
`Session.drafts?`. The shared adapter declares `drafts`. A transaction isolated by an epoch change,
a final rejection or a deletion becomes one `Draft` with its `problem`, the ops as submitted, the
affected ids, and the text of each field it wrote. `subscribe` fires whenever the list changes;
`discard` removes one. Phase 1 captures only submitted text: an unconfirmed IME composition stays in
the input layer (hard rule 7) and is that layer's to keep when its binding is invalidated. Drafts
live in memory in phase 1; durable drafts come with durable pending storage. The local adapter does
not declare `drafts`.
