# TASK-10: IndexedDB backend in `packages/local`

Write directory: `packages/local/src/` (new files `idb-backend.ts`, `idb-backend.test.ts`; small
changes to `backend.ts`, `adapter.ts` and `memory-backend.ts` described below; never `store.ts`).
Add `fake-indexeddb` as a `devDependency` of `packages/local` (owner decision, 2026-11-29) and
run `npm install` once at the root.

Read: `docs/specs/architecture.md` "Local storage"; `docs/specs/contracts.md` "Local store"
(write groups, reopen order, crash table); `packages/local/src/store.ts` (the layout of record),
`backend.ts`, `adapter.ts`, `memory-backend.ts`, `local.test.ts`.

The package's tsconfig already has DOM types (IndexedDB). No module-level mutable state: the
backend is created by `createIndexedDbBackend({ factory: IDBFactory, name?: string })`, so tests
pass a fresh `fake-indexeddb` factory per test.

## 1. Write only what changed

Add `affected: readonly Id[]` and `removed: readonly Id[]` to `TransactionWrite` (`[draft]`),
filled by `adapter.ts` from the pipeline output. The memory backend may ignore them. The
IndexedDB backend writes the board record, the journal record, the private-state writes, and only
the affected nodes and edges, deleting the removed ones. A test proves a one-node change on a
1,000-node board writes one node record (count `put` calls through a wrapped factory or by
reading store contents before and after).

## 2. The backend

- Open the database `LOCAL_DB_NAME` at `LOCAL_DB_VERSION`, creating every store of
  `LOCAL_STORES` with its key path and indexes in `onupgradeneeded`.
- `applyTransaction` is one IndexedDB transaction over the stores of
  `WRITE_GROUPS.applyTransaction` plus `leases`. Inside it, read the lease; if the stored token
  is not the claim's, abort and return `UNAVAILABLE`. Map `QuotaExceededError` to `QUOTA` and
  any other abort or error to `UNAVAILABLE`. Resolve only on `complete`, never on request
  success (hard rule 8).
- `load` reads in `REOPEN_ORDER` within one read transaction and rebuilds the scene.
- `takeLease` and `renewLease` read and write `leases` in one transaction (`WRITE_GROUPS.takeLease`).
  A lease older than `LEASE.expiresAfter` is taken over with `token + 1`.
- If `indexedDB.open` fails or is blocked, `load` returns `UNAVAILABLE` (the adapter then reports
  "This tab only"; check what `adapter.ts` does and report it if it does not).

## Tests

- Run `defineAdapterContract` against `createLocalAdapter` with the IndexedDB backend.
- Rerun the existing `local.test.ts` scenarios that matter for storage against this backend:
  write failure rollback (inject `QuotaExceededError` through a wrapped factory), fencing between
  two adapters sharing one factory, idempotency across reopen, reopen equality.
- hard rule 8: `applyTransaction` has not resolved when the request succeeds but the transaction
  has not completed (use a wrapped factory to delay `complete`).
- Records written match the `store.ts` types (read raw records back and check their keys).
- Private state written in a transaction is present after reopen; a `null` write deletes it.

## Review ruling (coordinator)

From `reports/TASK-10-antigravity.md`, contract problem 1. `SessionStatus` now has
`tabOnly?: true` on the `local` variant (committed).

- When the backend's first `takeLease` or `load` returns `UNAVAILABLE`, `createLocalAdapter` still
  opens a session. It keeps the board in memory only (use the memory backend internally), its
  status is `{ kind: "local", durable: false, tabOnly: true }` for its whole life, receipts settle
  `applied`, and `export` stays declared so the user can save a native file (arch p12).
- `QUOTA` or any other problem at open still fails the open.
- Tests: an IndexedDB factory whose `open` fails gives a tab-only session that edits and reports
  `tabOnly`; a second adapter on the same failing factory starts empty.
- `assets: []` on load: accepted until assets are enabled.

## Review ruling 2 (after verification)

From `reports/TASK-10-verify-codex.md`. Fix all four, each with a test that fails today.

- **IDB10-01:** a `QuotaExceededError` that arrives on the transaction's `error` or `abort` event
  (not only on a request) maps to `QUOTA`.
- **IDB10-02:** only `UNAVAILABLE` at open selects the tab-only fallback; `QUOTA` while taking the
  lease fails the open with `QUOTA`.
- **IDB10-03:** `Scene.plugins` round-trips through save and reopen (hard rule 11, P-05). Store it
  on the board record's existing fields if one fits; if none does, report it as a contract problem
  and keep it in memory-backend parity meanwhile.
- **IDB10-04:** a blocked or timed-out open closes the connection if it later succeeds.
