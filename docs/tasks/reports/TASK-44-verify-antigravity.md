# TASK-44 Independent Verification Report

**Verdict:** Pass. All scoped checks, existing contract/adapter tests, 5 independent E2E/atomicity/upgrade probes, and 6 targeted mutation tests passed. No defects or rule violations were found.

## Done-check output

Executed in `/Users/julianshen/prj/blanco` without modifying any repository source file:

- `npx prettier --check packages/shared-client/src packages/local/src apps/demo/src/pending-store-compat.ts`: **All matched files use Prettier code style!**
- `npx vitest run packages/shared-client packages/local`: **8 test files passed, 121 tests passed** (`shared-adapter.test.ts` 42/42 including 500 seeded close/reopen schedules, `websocket.test.ts` 5/5, `pending-store.test.ts` 5/5, `idb-backend.test.ts` 21/21, `local.test.ts` 25/25, `undo.test.ts` 15/15, `assets.test.ts` 5/5, `ownership.test.ts` 3/3).
- `npm run typecheck -w @blanco/shared-client -w @blanco/local -w @blanco/demo`: **all three workspaces exited 0**.
- `npx eslint packages/shared-client/src packages/local/src apps/demo/src/pending-store-compat.ts --max-warnings 0`: **exited 0, zero warnings**.
- Independent E2E & IndexedDB probe suite (`task44-verify-probe.test.ts` in `/tmp/blanco-task44-verify`): **5 passed (5)**.

## Invariant coverage

| Invariant                                                                                    | Test                                                                                                                                                        | Can it fail?                                                          |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| TR-46 failure path 2 E2E (offline submit, close, reopen, reconnect: one effect, original id) | `task44-verify-probe.test.ts`: `TR-46 failure path 2 E2E with IndexedDbPendingStore...`; `shared-adapter.test.ts` durable reopen & 500-schedule model check | Yes                                                                   |
| Another actor's work never loads (`arch p22`)                                                | `task44-verify-probe.test.ts` (actor `b` sees `pendingIds: []` on same store); `pending-store.test.ts`                                                      | Yes (killed by `M3_actor_filter_drop`)                                |
| Cross-actor same-id collision returns `ID_REUSE` (`TASK44-C03`, `arch p22`, `R-18 item 1`)   | `pending-store.test.ts`; verified in `pending-store.ts` (`queue()` checks `outbox?.actorId === scope.actorId`)                                              | Yes (killed by `M6_cross_actor_id_reuse`)                             |
| Old-epoch work reopens as drafts (`old-epoch`) and is never resent (`R-18 item 3`)           | `task44-verify-probe.test.ts`: `old-epoch work reopens as drafts and is never resent`; `pending-store.test.ts`                                              | Yes (killed by `M4_old_epoch_draft_reason`)                           |
| `isolateShared` commits atomically on mid-tx abort                                           | `task44-verify-probe.test.ts`: `isolateShared commits atomically: aborting midway rolls back txnDrafts and drafts`; `pending-store.test.ts`                 | Yes                                                                   |
| Version 1 IndexedDB database upgrades to version 2 with data intact                          | `task44-verify-probe.test.ts`: `version 1 database upgrades to version 2 with data intact`; `pending-store.test.ts`                                         | Yes                                                                   |
| Presence throttle keeps latest value, oversize rejected, never advances `seq`                | `task44-verify-probe.test.ts`: `presence throttle keeps latest value, never advances seq...`; `shared-adapter.test.ts` (`C-07`)                             | Yes (killed by `M1_presence_drop_throttle`, `M2_presence_drop_limit`) |
| Resources forward HTTP result & fire `("*", "")` reconnect requery                           | `task44-verify-probe.test.ts`; `shared-adapter.test.ts`                                                                                                     | Yes (killed by `M5_resource_drop_reconnect`)                          |

## Mutants

Executed in `/tmp/blanco-task44-verify` (deleted after verification):

| Mutant                       | Change                                                                                        | Result     |
| ---------------------------- | --------------------------------------------------------------------------------------------- | ---------- |
| `M1_presence_drop_throttle`  | Bypass `if (delay > 0)` in `presence.ts`                                                      | **KILLED** |
| `M2_presence_drop_limit`     | Raise `LIMITS.presenceBytes` check to `1_000_000` in `presence.ts`                            | **KILLED** |
| `M3_actor_filter_drop`       | Remove `r.actorId === scope.actorId &&` in `pending-store.ts` `load()`                        | **KILLED** |
| `M4_old_epoch_draft_reason`  | Map `STALE_EPOCH` to `"rejected"` instead of `"old-epoch"` in `pending-store.ts`              | **KILLED** |
| `M5_resource_drop_reconnect` | Remove `this.resourceChanges.emit({ kind: "*", id: "" })` in `shared-adapter.ts`              | **KILLED** |
| `M6_cross_actor_id_reuse`    | Return `ok(undefined)` instead of `idConflict` on cross-actor collision in `pending-store.ts` | **KILLED** |

## Defects

- **None.** The `TASK44-C03` design is sound against `arch p22` and `R-18 item 1`: `load()` filters strictly by `(boardId, actorId)` so another actor's work never loads, while `queue()` enforces `(boardId, epoch, txnId)` uniqueness with `ID_REUSE` on cross-actor same-ID collision.

## Rule violations

- **None.** `packages/local/src/store.ts`, `packages/session`, and `packages/model` are unchanged; `PendingStore` is declared in `packages/shared-client/src/pending-store.ts` with a structural twin in `packages/local/src/pending-store.ts` (neither package imports the other) and a type-only compatibility check in `apps/demo/src/pending-store-compat.ts`; no module-level mutable state was introduced.

## Not checked

- Real browser IndexedDB shutdown and production HTTP/WebSocket endpoints (verified against `fake-indexeddb`, `createAuthority`, and injected HTTP/WS doubles).
