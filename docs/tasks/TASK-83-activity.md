# TASK-83: activity panel and live version notices (collab.activity, product p7)

Product p7: "Show the latest author next to status. Activity entries link to objects." Arch p22:
"Only authorized users see activity." The operation table lists `listActivity` (minimum role
viewer, `after` cursor, empty string first) but the server has no route and the demo no panel. The
server already writes an audit row per commit. Also closes the TASK-82 gap: a new named version is
not announced live.

Write directories: `packages/model/src/http.ts` (the `listActivity` body), `packages/model/src/wire.ts` (resource kinds only), `contracts-draft/`
(schema, generated `openapi.json`, `verify.test.ts`), `apps/server/`, `apps/demo/src/`, and a new
`apps/demo/e2e/shared-activity.test.ts` added to the shared-server config's `testMatch` and the
default config's `testIgnore`. OpenCode is in `tools/perf/`: stay out. Never check out, restore or
stash any file. Delete scratch copies when done.

Read: `docs/design/screens.md` `collab.activity`; `docs/specs/product.md` p7 rows and the Roles
table; `docs/specs/sync-and-server.md` "HTTP" (versions, activity row: pages with `after`) and
"WebSocket frames" (`resource.changed` carries kind and id only); `contracts-draft/storage.sql`
audit table and `apps/server/src/storage.ts` audit writes; TASK-79 and TASK-82 as patterns for a
drafted body, a server route and a panel. CLAUDE.md hard rules 5, 8.

## Behaviour

- `listActivity` `[draft]` body: entries newest first with actor (id and name), time, kind (for
  example commit, restore, version), affected object ids, outcome and, for a commit, its history
  description when one was submitted; `next` cursor or none. Never document content, comment
  bodies or asset bytes. Page size bounded. Every member role may read; removed members and other
  rooms are denied.
- The server sends `resource.changed` (kind `activity`, and kind `version` when a named version
  is created) to the room only; the versions panel (TASK-82) refetches on the version notice.
- Activity panel on a shared board: who, what, when, each entry linking to its object (selecting
  and focusing it on the canvas; a deleted object says so); "Load more" pages with the cursor; live
  refresh on the notice. The inspector shows the latest author next to an object's status.
- Phone: under More as a bottom sheet; 44 × 44 targets; accessible names start with the visible
  text.

## Tests

Server Vitest: entries for commits, a restore and a version; pagination with `after`; no content
in entries; role and room checks; notices in-room only. Shared-server Playwright, desktop and
phone: Yuki moves a card and Ian's panel shows "Yuki" with a link that focuses the card; a version
created by one member appears live in the other's versions panel; the inspector shows the latest
author; axe passes. One mutation per guarantee. Runtime-verify with desktop and phone screenshots.

## Report

`docs/tasks/reports/TASK-83-codex.md`, Prettier-formatted, with `npm run check`, both browser
suites' output, the drafted body and screenshot paths. State that physical devices are not
verified.
