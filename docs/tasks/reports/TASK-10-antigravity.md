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
