# TASK-46 — IndexedDB layout changes with other tabs open

## Files

- `packages/local/src/idb.ts` — bound the blocked wait, close old connections, fence invalidated handles, and release abandoned requests without upgrading.
- `packages/local/src/backend.ts` — expose the optional IndexedDB preflight and version-change subscription to the local adapter.
- `packages/local/src/idb-backend.ts` — preflight the database open and read only the stores used when reopening a local board.
- `packages/local/src/adapter.ts` — preflight before Web Locks, maintain the version status, and reject queued and later writes after invalidation.
- `packages/local/src/idb-backend.test.ts` — cover the genuine v1 layout, Web Locks ordering, transaction outcomes, renewal, blocked opens and retries, and downgrade.
- `apps/demo/e2e/idb-upgrade.html` — provide a same-origin fixture for seeding v1 before the app loads.
- `apps/demo/e2e/idb-upgrade.test.ts` — exercise upgrade, preserved data, and a durable v2 edit in two Chromium pages.
- `docs/tasks/reports/TASK-46-codex.md` — record the handoff and checks.

## Antigravity handoff

Kept Antigravity’s 5-second blocked timer, downgrade error mapping, per-handle version event routing, additive store creation, session status transition, and initial Web Lock release on invalidation. Kept the downgrade and late-connection-close tests and the structure of the two-page scenario.

The original unit fixture opened the old session through the v2 factory, and the browser fixture let current code build v2 stores under a v1 version number. The replacements start with all v1 stores and confirm that `txnDrafts` is absent. The test-first runs reproduced a v1 board falling back to tab-only mode, a v2 session that acquired a read-only lease status before triggering the upgrade, a renewal that replaced the version status, a stale handle that could reopen, a queued write that reached the backend, and a timed-out request that upgraded once unblocked. A separate failing retry check showed that a second request could queue behind the abandoned open without receiving its own `blocked` event.

The final tests use real fake-indexeddb transactions for both completion and abort. They record the transaction event before the backend resolves and verify the resulting node, journal, board head, and session sequence. Chromium verified that the old page became **View only**, the new page reopened the same scene, and its next edit survived reload.

## Exports

- `LocalBackend.prepare(boardId)` lets IndexedDB trigger a version change and let the old page release its Web Lock before the new page attempts ownership.
- `LocalBackend.onVersionChange(listener)` returns a cleanup and delivers invalidation to sessions subscribing after the event.
- Internal `createDatabaseHandle` and `DatabaseHandle` own the connection and the invalidation subscription. Internal `openProblem` and `isVersionOpenFailure` carry version failures through the existing `Problem` interface and keep the adapter from treating them as generic storage refusal. `VERSION_CHANGED_MESSAGE` gives invalidated sessions and handles the same reload instruction.

## Commands

| Command                                                                                               | Output                                    |
| ----------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `npx vitest run packages/local/src`                                                                   | 6 files passed, 81 tests passed           |
| `npm run typecheck -w @blanco/local -w @blanco/demo`                                                  | Both TypeScript projects exited 0         |
| `npx eslint packages/local apps/demo/e2e/idb-upgrade.test.ts --max-warnings 0`                        | Exit 0, no diagnostics                    |
| `npx prettier --check packages/local apps/demo/e2e/idb-upgrade.* docs/tasks/reports/TASK-46-codex.md` | All matched files use Prettier code style |
| `git diff --check`                                                                                    | Exit 0, no diagnostics                    |
| `npm run e2e -w @blanco/demo -- e2e/idb-upgrade.test.ts e2e/stage.test.ts e2e/start.test.ts`          | 12 passed, including TASK-18 and TASK-46  |

Chromium used a temporary copy of HEAD with the TASK-46 files overlaid. TypeScript, ESLint, and the local unit suite ran in the main checkout.

## Guesses

- After a blocked open times out, retries on that backend return the same failure until IndexedDB releases the abandoned request. This keeps a retry from waiting behind an open that IndexedDB cannot cancel while it is queued.
- Browsers without Web Locks continue to use the existing expiring IndexedDB lease. An old lease can keep a reopened board read-only until expiry, even after the layout has upgraded.

## Contract problems

None. The existing session status and store declarations cover the required version change.

## Not verified

Firefox, WebKit, and a two-tab browser upgrade without Web Locks. The refused-to-close and downgrade cases were checked with fake-indexeddb.
