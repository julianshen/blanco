# TASK-18 Report (Antigravity)

## Summary

Implemented Web Locks-backed tab ownership (`TabOwnership`, `webLocksOwnership`) in `packages/local/src/` and wired it into `apps/demo/src/index.ts`, removing the TASK-16 `LEASE.expiresAfter` reload workaround.

## Changes

- **`packages/local/src/ownership.ts`** & **`packages/local/src/index.ts`**:
  - Defined `TabOwnership` (`claim(boardId, { wait })`) and `webLocksOwnership(locks: LockManager)` using `navigator.locks.request` (`ifAvailable: true` when `wait: false`; `AbortController` with a 2,000 ms timeout when `wait: true`).
- **`packages/local/src/backend.ts`**, **`packages/local/src/memory-backend.ts`**, **`packages/local/src/idb-backend.ts`**:
  - Added optional `force?: boolean` to `LocalBackend.takeLease(boardId, tabId, now, force?)`. When `force === true` (after `TabOwnership.claim` succeeds), both backends issue `token + 1` even if an unexpired lease exists.
- **`packages/local/src/adapter.ts`**:
  - Added `ownership?: TabOwnership` to `LocalAdapterOptions`.
  - On `open()`, claims ownership without waiting first, then waits up to 2 s on reload contention; if claimed, calls `takeLease(..., true)`; if unclaimed, opens read-only (`{ kind: "read-only", reason: "lease" }`). Releases the ownership lock on `close()` and on aborted/failed open. Without `ownership`, behaviour is unchanged.
- **`apps/demo/src/index.ts`**:
  - Passed `webLocksOwnership(navigator.locks)` when `navigator.locks` is available and removed `reopenTimer` / `LEASE.expiresAfter` reload workaround.
- **`packages/local/src/ownership.test.ts`**:
  - Added unit tests for both `createMemoryBackend` and `createIndexedDbBackend` (takeover with higher token on unexpired lease, read-only on failed claim, stale writer fenced with `UNAVAILABLE` and rollback) plus `webLocksOwnership` mock test.
- **`apps/demo/e2e/stage.test.ts`**:
  - Removed the 20 s reload timeout in test 1 and added `D-03, TASK-18: reload stays writable via Web Locks; second tab is read-only until first closes`.

## Scoped Done-Check

- `npx vitest run packages/local/src apps/demo/src`: 6 files passed, 70 tests passed
- `npm run typecheck -w @blanco/local` and `npm run typecheck -w @blanco/demo`: passed
- `npx eslint packages/local/src apps/demo --max-warnings 0`: passed
- `npx prettier --check packages/local/src apps/demo/src apps/demo/e2e`: passed
- `npm run e2e -w @blanco/demo`: 3 passed (4.9s)
