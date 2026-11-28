# TASK-10 Report: `@blanco/local` IndexedDB backend

## Files

- `packages/local/package.json` (added `"fake-indexeddb": "^6.0.0"` in `devDependencies`)
- `package-lock.json` (updated by `npm install`)
- `packages/local/src/backend.ts` (added `affected` and `removed` to `TransactionWrite`)
- `packages/local/src/adapter.ts` (populated `affected` and `removed` on `TransactionWrite` from `output.applied`)
- `packages/local/src/idb-backend.ts`
- `packages/local/src/idb-backend.test.ts`
- `packages/local/src/index.ts` (re-exported `./idb-backend`)

## Exports

- `IndexedDbBackendOptions` (`idb-backend.ts`, `[draft]`): `{ readonly factory: IDBFactory; readonly name?: string }` so callers/tests inject an `IDBFactory` with no module-level mutable state.
- `createIndexedDbBackend` (`idb-backend.ts`, `[draft]`): IndexedDB-backed `LocalBackend` creating `LOCAL_DB_NAME` (`"blanco"`) at `LOCAL_DB_VERSION` (`1`) with all `LOCAL_STORES` and indexes, reading in `REOPEN_ORDER`, enforcing lease tokens and idempotency inside `WRITE_GROUPS.applyTransaction` + `leases`, writing only `affected` / deleting `removed` nodes and edges, mapping `QuotaExceededError` to `QUOTA`, and resolving only on `transaction.oncomplete` (hard rule 8).
- `TransactionWrite.affected`, `TransactionWrite.removed` (`backend.ts`, `[draft]`): incremental write sets supplied by `adapter.ts`.

## Commands

- `npm install`: linked `fake-indexeddb@^6.0.0` (`added 1 package`, exit 0).
- `npx vitest run packages/local/src`: `Test Files  2 passed (2) / Tests  41 passed (41)` (`local.test.ts`: 25, `idb-backend.test.ts`: 16).
- `npm run typecheck -w @blanco/local`: `> @blanco/local@0.0.0 typecheck / > tsc --noEmit -p tsconfig.json` (exit 0).
- `npx eslint packages/local/src --max-warnings 0`: exit 0 (0 errors, 0 warnings).
- `npx prettier --check packages/local/src`: `All matched files use Prettier code style!` (exit 0).

## Guesses

- `IndexedDbBackendOptions` and `createIndexedDbBackend` are tagged `[draft]`.
- `releaseLease` clears `tabId` to `""` while retaining `token`, so a subsequent `takeLease` increments `token + 1` even after a clean close (matching `memory-backend.ts` behaviour).
- `boardPrefixRange` uses `IDBKeyRange.bound([boardId], [boardId, []])` when global `IDBKeyRange` is present and falls back to `getAll()` + `boardId` filtering when `IDBKeyRange` is absent from `globalThis` (e.g., Node/Vitest with `fake-indexeddb` without `/auto`).

## Contract problems

- **Storage-refused open in `adapter.ts`:** `TASK-10-indexeddb.md` notes `"If indexedDB.open fails or is blocked, load returns UNAVAILABLE (the adapter then reports 'This tab only'; check what adapter.ts does and report it if it does not)."`. In `packages/local/src/adapter.ts`, `open()` calls `backend.takeLease` before `backend.load`, and returns `{ ok: false, problem }` (`UNAVAILABLE`) when either fails rather than opening an in-memory `"This tab only"` session (`{ kind: "local", durable: false }`). Keeping `adapter.ts` as-is means the host/demo layer handles `UNAVAILABLE` by offering `"This tab only"` or falling back to `createMemoryBackend()`.
- `load()` currently sets `assets: []` on the reconstructed `Scene`, as `asset.attach` is not yet enabled in `adapter.ts`.

## Not verified

- Real browser IndexedDB (`QuotaExceededError` from actual browser quota exhaustion and `onblocked` across real browser tabs).
- Root `npm run check` (prohibited by `docs/tasks/README.md` while other agents share the working tree).

## Fixes

Implemented the coordinator's review ruling in `docs/tasks/TASK-10-indexeddb.md`:

- **Tab-only fallback (`packages/local/src/adapter.ts`):** When `backend.takeLease` or `backend.load` returns `UNAVAILABLE` during `open()` (and the request is not aborted), `createLocalAdapter` releases any acquired lease and opens an in-memory session backed by a fresh `createMemoryBackend()` whose `status()` is `{ kind: "local", durable: false, tabOnly: true }` until closed, whose receipts settle `applied`, and whose `capabilities` retain `"export"`. `QUOTA` and other errors still fail `open()`.
- **Tests (`packages/local/src/idb-backend.test.ts`, `packages/local/src/local.test.ts`):**
  - Added `"arch p12: failing indexedDB.open falls back to a tab-only session with export; a second adapter starts empty; QUOTA still fails open"` in `idb-backend.test.ts`.
  - Updated `"arch p12: failed load releases its lease and backend instances are independent"` in `local.test.ts` to inject `"QUOTA"` on `load` (since `"UNAVAILABLE"` now opens tab-only).

### Done-check output after fixes

- `npx vitest run packages/local/src`: `Test Files  2 passed (2) / Tests  42 passed (42)` (`local.test.ts`: 25, `idb-backend.test.ts`: 17)
- `npm run typecheck -w @blanco/local`: `> @blanco/local@0.0.0 typecheck / > tsc --noEmit -p tsconfig.json` (exit 0)
- `npx eslint packages/local/src --max-warnings 0`: exit 0 (0 errors, 0 warnings)
- `npx prettier --check packages/local/src`: `All matched files use Prettier code style!` (exit 0)

## Fixes 2

Addressed defects `IDB10-01` through `IDB10-04` from `docs/tasks/reports/TASK-10-verify-codex.md` per "Review ruling 2 (after verification)" in `docs/tasks/TASK-10-indexeddb.md`:

- **IDB10-01 (`packages/local/src/idb-backend.ts` `runTx`):** Updated `tx.onerror` to capture `(event.target as { readonly error?: unknown } | null)?.error ?? tx.error` into `requestError` without settling early, and updated `tx.onabort` to reject with `bodyError ?? tx.error ?? requestError`. Asynchronous `QuotaExceededError` arriving on transaction `error`/`abort` events now maps to `"QUOTA"` via `mapErrorCode`.
  - Regression test: `IDB10-01: maps async QuotaExceededError on transaction error/abort to QUOTA` in `packages/local/src/idb-backend.test.ts`.
- **IDB10-02 (`packages/local/src/idb-backend.ts` `takeLease`, `renewLease`):** Updated both catch blocks to classify errors with `mapErrorCode(error)` instead of hardcoding `"UNAVAILABLE"`, preserving `"QUOTA"` so `createLocalAdapter.open` fails open with `"QUOTA"` rather than falling back to tab-only.
  - Regression test: `IDB10-02: QuotaExceededError in takeLease preserves QUOTA instead of UNAVAILABLE tab-only fallback` in `packages/local/src/idb-backend.test.ts`.
- **IDB10-03 (`packages/local/src/idb-backend.ts` `load`, `packages/local/src/adapter.ts` `submit`):** Mapped `Scene.plugins` (`readonly ScenePluginRef[]`) to and from `BoardRecord.pluginVersions` (`Record<string, string>`). `adapter.ts` writes `pluginVersions` from `scene.plugins` when present, and `idb-backend.ts` `load()` reconstructs `scene.plugins` when `board.pluginVersions` has entries.
  - Regression test: `IDB10-03: Scene.plugins round-trips through save and reopen` in `packages/local/src/idb-backend.test.ts`.
- **IDB10-04 (`packages/local/src/idb-backend.ts` `openDatabase`, `getDb`):** Added an `abandoned` flag in `openDatabase` set on `onerror`/`onblocked` so a late `onsuccess` immediately calls `request.result.close()` instead of leaking the connection, and installed `request.result.onversionchange` to invalidate `dbPromise` and close the connection.
  - Regression test: `IDB10-04: blocked open closes late-arriving connection and versionchange invalidates cached db` in `packages/local/src/idb-backend.test.ts`.

### Scoped done-check (after Fixes 2)

- `npx vitest run packages/local/src`: 2 files passed, 46 tests passed (`packages/local/src/local.test.ts`: 25, `packages/local/src/idb-backend.test.ts`: 21).
- `npm run typecheck -w @blanco/local`: passed.
- `npx eslint packages/local/src --max-warnings 0`: passed (0 errors, 0 warnings).
- `npx prettier --check packages/local/src`: passed.
