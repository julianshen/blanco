# TASK-06: local session core in `packages/local`

Write directory: `packages/local/src/`. Depends on `@blanco/model`, `@blanco/geometry`,
`@blanco/rules`, `@blanco/session`. No DOM types in the core (the IndexedDB backend is TASK-07).
Starts after TASK-04 and TASK-05 are accepted.

Read: `CLAUDE.md` hard rules 3, 4, 8, 9; `docs/specs/architecture.md` "SDK contract", "Adapters",
"Local storage"; `docs/specs/contracts.md` "Capabilities" and "Local store" (reopen order, crash
table, local undo); `packages/local/src/store.ts`; `packages/session/src/contracts.ts` and
`contract.ts`; `packages/rules/src/pipeline.ts`.

Not in this task: IndexedDB, undo and redo (`history.*` is rejected with `VALIDATION` for now),
assets (the port answers `UNAVAILABLE`; `assets` is not yet declared), publishing a board.

## Shape

```ts
/** Storage the core writes through. One call is one atomic write group (store.ts WRITE_GROUPS). */
export interface LocalBackend {
  load(boardId: Id): Promise<Result<LoadedBoard | null>>;
  applyTransaction(write: TransactionWrite, lease: LeaseClaim): Promise<Result<void>>;
  takeLease(boardId: Id, tabId: string, now: number): Promise<Result<LeaseOutcome>>;
  renewLease(claim: LeaseClaim, now: number): Promise<Result<LeaseOutcome>>;
  releaseLease(claim: LeaseClaim): Promise<void>;
}
export interface LocalClock {
  now(): number;
  every(ms: number, run: () => void): Cleanup;
}
export function createLocalAdapter(options: {
  backend: LocalBackend;
  rules: RuleSet;
  clock: LocalClock;
  actorId: Id;
  tabId: string;
}): Adapter;
export function createMemoryBackend(options?: {
  fail?: (group: string) => ProblemCode | null;
}): LocalBackend;
```

Define `LoadedBoard`, `TransactionWrite`, `LeaseClaim` and `LeaseOutcome` yourself from the
records in `store.ts`. Tag them `[draft]`.

## Behaviour

1. **Open.** Take the lease. If another tab holds an unexpired lease, open with status
   `{ kind: "read-only", reason: "lease" }` and refuse every submit with `PERMISSION_DENIED`.
   Otherwise load the board, or start from an empty scene if there is none. Renew the lease every
   `LEASE.renewEvery` through `clock.every`. Role is `owner`. Capabilities: `history`, `export`.
2. **Submit.** Synchronous. Run `runTransaction` against the current in-memory scene (confirmed
   plus pending). A rejection returns `ok: false` with the problem and changes nothing.
   Otherwise update the in-memory scene at once, notify subscribers with `source: "local"`, and
   return a receipt with `local: "volatile"`.
3. **Write queue.** Writes run one at a time in submission order. When a write commits, that
   transaction leaves `pendingIds`, `seq` becomes its local sequence, and `settled` resolves
   `{ seq, epoch: 0, outcome: "applied", skipped: [] }`. Status is `{ kind: "local",
durable: true }` only while nothing is pending (hard rule 8).
4. **Write failure.** If a write fails with `QUOTA` or `UNAVAILABLE`, that transaction and every
   later one still pending are rolled back newest first using their inverses, subscribers are
   notified once with `source: "correction"` and the union of affected ids, and each of their
   receipts settles with the problem. Nothing that was committed is touched.
5. **Fencing.** Every `applyTransaction` carries the lease claim. If the backend finds a larger
   token stored, the write fails with `UNAVAILABLE`, step 4 applies, and the session becomes
   read-only with reason `lease`.
6. **Idempotency (hard rule 9).** Keep the digest (`sha256Utf8` of the canonical JSON of the ops)
   of every transaction id seen, including those loaded from the journal. Same id and digest:
   return the original receipt, with no second effect. Same id, different digest: `ok: false`
   with `ID_REUSE`.
7. **Text.** `text(at)` returns a binding over the in-memory scene. `replace` submits
   `text.replaceIf` with the hash of the current text. Anchors are opaque strings that shift when
   any binding of the same session changes that field (two editors share one session, D-05), and
   `indexOf` returns null once the range containing the anchor is replaced.
8. **Close.** Waits for the write queue, releases the lease, stops renewal, drops listeners.
   Twice is safe. Receipts still pending when the backend fails during close settle with
   `UNAVAILABLE`.
9. **Reopen.** A new adapter on the same memory backend sees every committed transaction and
   none that was rolled back, and refuses a reused `txnId` with a different digest.

## Tests

- Run `defineAdapterContract` from `@blanco/session` against the local adapter with the memory
  backend, using a small test plugin as in TASK-04.
- hard rule 8: with a backend whose write is held open, status is not durable and `seq` has not
  advanced; after it commits, both change.
- Write failure: three transactions, the second write fails with `QUOTA`. The first stays, the
  second and third are rolled back with one correction change, both settle `QUOTA`, and the
  scene equals the state after the first.
- Fencing: a second adapter (tab B) takes the lease after expiry by advancing the fake clock;
  tab A's next write fails, its pending work rolls back, and it becomes read-only.
- Second tab before expiry opens read-only and refuses submits.
- Idempotency across reopen.
- Anchors: two bindings on one field; a replace through one shifts the other's anchors.
- D-05: two sessions on two boards share nothing (no module-level state).

## Review ruling (coordinator)

From `reports/TASK-06-codex.md`, contract problems 1 to 4.

1. `store.ts` now declares a `privateState` store (`PrivateStateRecord`, key `boardId, key`) in
   the `applyTransaction` write group and in `REOPEN_ORDER`. Persist plan private writes there;
   a `null` write deletes the record. Drop your own extension.
2. `JournalRecord` now has `submitted` and `digest`. Use them for hard rule 9 and drop
   `LocalJournal`'s extra fields.
3. Do not declare `history` until undo and redo exist. Capabilities are `["export"]` for now.
4. Receipts as immutable observations: accepted.
