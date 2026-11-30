# TASK-65: the demo opens a shared board on the reference server (S5 of `PLAN-server.md`)

Write directories: `apps/demo/src/` and `apps/demo/e2e/` (new `shared-server*` tests and a Playwright
config or project that starts the server), `apps/demo/package.json` for scripts, and
`apps/server/README.md` for the two-browser instructions. Do not edit `apps/server/src` or
`packages/*`; if the client and server disagree, reproduce it and report it as a finding with the
frames, rather than patching either side. Never check out, restore or stash any file. OpenCode is
editing `apps/server/src/recovery.test.ts` and will verify TASK-61 in `packages/model`,
`contracts-draft`, `packages/shared-client` and `apps/server/src`.

Read: `docs/tasks/PLAN-server.md` (S5 and "Sequencing notes"); `docs/specs/acceptance.md` B-01,
B-05, T-03, T-06 and the shared fixtures (demo identities); `apps/server/README.md`;
`packages/shared-client/src/index.ts` (`createSharedAdapter`, `createWebSocketTransport`) and
`contracts.ts` (`SharedAdapterOptions`); `apps/demo/src/index.tsx` (today local only);
`apps/demo/e2e/presence-page.tsx` (how a page builds a shared session against the in-memory
authority). CLAUDE.md hard rules 8, 9, 10.

## Behaviour `[draft]`

- The demo gains a "shared board" entry: given a server base URL (default same origin in dev via a
  Vite proxy to the server port, or `?server=` for another compatible service, B-05), it signs in
  with a demo identity, creates a board or opens one by link, gets a ticket and opens a session
  through `createSharedAdapter` and the WebSocket transport. The local demo stays the default and
  unchanged.
- The header shows the shared session's status (online, offline with pending count, syncing,
  synced, read-only with reason), using the existing status UI; "Synced" only after the server's
  ack (hard rule 8).
- A role link opens the board with that role (viewer and commenter cannot edit, and the server
  refuses their writes too).

## Tests

Playwright, real server started by the test harness on a free port with an in-memory or temp-dir
database and `DEMO_IDENTITY_ENABLED=1`; two browser contexts as Ian and Yuki:

- both open the same board; Ian moves a card, Yuki sees it; Yuki edits a title, Ian sees it;
- Ian goes offline (context offline), edits, comes back; the edit syncs once (same txnId) and
  "Synced" appears only after the ack;
- the server restarts mid-session (same database): both reconnect and converge, no lost or
  doubled commit;
- a viewer link cannot edit and a forged raw write from the viewer is refused by the server;
- a version restore by the owner resets both views to the restored state, and an offline edit made
  before the restore becomes a draft, not a resend.
  Also run the existing shared-client unit suite unchanged. State plainly that physical devices are
  not verified (owner decision: desktop browsers only).

## Report

`docs/tasks/reports/TASK-65-codex.md`, Prettier-formatted, with the commands to reproduce,
scoped done-check output, and every client/server disagreement found, with frames.
