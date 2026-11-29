# TASK-46: IndexedDB layout changes with other tabs open

Write directories: `packages/local/src/` (not `store.ts`), and new files under `apps/demo/e2e/`
(`idb-upgrade*`). Never check out, restore or stash any file. Codex is editing `packages/react`,
`packages/konva` and `packages/shared-client`; do not touch them.

Read: `docs/reviews/DISPOSITION.md` "Still open" (the local store item about an older tab holding
the database open during a layout change); `docs/specs/architecture.md` p12 (local storage, one
writer tab); `packages/local/src/idb-backend.ts`, `idb.ts`, `adapter.ts`; `packages/local/src/store.ts`
(`LOCAL_DB_VERSION` is now 2); `packages/session/src/contracts.ts` (`SessionStatus` read-only
reason `"version"`); TASK-18 (Web Locks tab ownership). Hard rule 8.

## Problem

`LOCAL_DB_VERSION` went from 1 to 2. A tab opened before the upgrade holds a version 1 connection.
A new tab's `open(name, 2)` is then blocked until every old connection closes, and neither tab says
anything to the user.

## Behaviour `[draft]`

- **Old tab:** on `versionchange`, finish or abort in-flight writes (an aborted write reports
  `UNAVAILABLE`, never success), close the connection, and switch the session status to
  `read-only` with reason `"version"`. Later writes return `UNAVAILABLE` without touching storage.
  The existing header copy for that status applies; the user reloads to continue.
- **New tab:** on `blocked`, keep waiting (the old tab closes itself as above). If the open has not
  succeeded within 5 s `[draft]`, the adapter's open fails with `UNAVAILABLE` and a message that
  another Blanco tab is still open on an older version.
- A database already at a newer version than this code (a downgrade) opens nothing and fails with
  `INCOMPATIBLE_VERSION`. Data is never deleted to make an open succeed.
- The upgrade keeps all data: version 1 stores and records are untouched, and missing stores are
  created.

## Tests

- Unit (fake-indexeddb): a version 1 connection receives `versionchange` when a version 2 open
  starts, closes, and its session reports read-only `"version"`; the version 2 open then succeeds
  with the old data intact; an in-flight write at that moment does not report success unless it
  committed; the 5 s timeout path when the old connection refuses to close; a downgrade fails with
  `INCOMPATIBLE_VERSION` and leaves the database unchanged.
- Playwright: open the demo in two pages of one browser context, with the first page's database
  created at version 1 (create it through a test hook or a version 1 open before the app loads),
  then load the second at version 2. The first shows the read-only state and the second opens
  writable with the first page's board.

## Report

`docs/tasks/reports/TASK-46-antigravity.md`, Prettier-formatted, with the scoped done-check output.
