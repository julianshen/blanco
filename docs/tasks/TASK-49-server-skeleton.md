# TASK-49: demo server skeleton (S1 of `docs/tasks/PLAN-server.md`)

Write directories: `apps/server/` only (its `package.json`, `tsconfig.json`, `src/`, and a
`README.md` with startup and reset instructions). Adding `ws`, `@electric-sql/pglite` and `ajv` to
`apps/server/package.json` is in scope; run `npm install` from the repo root so the lockfile
updates, and nothing else. Do not edit any other workspace, `contracts-draft/`, or
`tools/eslint/policy.js`; report a missing contract or boundary entry as a problem. Never check
out, restore or stash any file. Other agents are editing `packages/react`, `apps/demo/e2e/drafts*`,
`packages/local/src/undo.test.ts` and `packages/konva/src/image.test.ts`.

Read: `docs/tasks/PLAN-server.md` (decisions: `node:http` with `ws`, PGlite behind a storage
port); `docs/specs/revisions.md` R-22 (what is relaxed and what is not); `docs/specs/sync-and-server.md`
"Session states", "HTTP", "WebSocket frames", "Reference limits", "Storage", "Security" and
"Operations"; `contracts-draft/storage.sql`, `contracts-draft/openapi.json` (health,
`demo/sessions`, `POST /boards`, `GET /boards/{id}`, `POST /boards/{id}/sessions`),
`contracts-draft/schemas/client-frame.schema.json` and `server-frame.schema.json` (`hello`,
`ready`, `error`/problem frames); `docs/specs/acceptance.md` B-01, B-02, B-05 and A-05;
`packages/shared-client/src/websocket.ts` (what the client sends and expects);
`tools/eslint/policy.js` `@blanco/server` (model, geometry, rules, plugin `./rules`, Node
builtins; never UI). CLAUDE.md hard rules 9 and 10 apply from S2 on; nothing here may claim them.

## Behaviour

- **Process:** one HTTP server on `PORT` (default 8787), WebSocket upgrade on the same port at the
  path the OpenAPI document gives. Settings from the environment as in "Operations":
  `PUBLIC_API_BASE`, `ALLOWED_ORIGINS`, `DATABASE_URL` (here a PGlite data directory; `memory://`
  for tests), `DEMO_IDENTITY_ENABLED`. Graceful shutdown closes sockets and the database.
- **Storage port:** an interface inside `apps/server/src` with one PGlite implementation. On first
  start, apply `contracts-draft/storage.sql` read from disk (do not import the workspace). An
  existing database is opened as is; a restart never recreates it. Reset is an explicit script
  (`npm run reset -w @blanco/server`) documented in the README.
- **HTTP (`/api/v1`):** `GET /health` reports status only (no versions, no counts). `demo/sessions`
  lists and issues the seed identities (Ian and Yuki editors, a viewer, a commenter) only when
  `DEMO_IDENTITY_ENABLED` is on, otherwise the named problem. `POST /boards` creates an empty board
  with its owner atomically, honouring `Idempotency-Key` through `http_idempotency`. `GET
/boards/{id}` returns capabilities for the caller's role. `POST /boards/{id}/sessions` issues a
  single-use, short-lived ticket stored in `ws_tickets`. Bodies and problems follow the draft
  schemas exactly; validate requests and responses with Ajv 8 against them in tests.
- **Auth:** a demo bearer token from `demo/sessions`; every board route checks membership and
  role. Origin allowlist on HTTP and the upgrade. Credentials never appear in errors or logs.
- **WebSocket:** accept `hello` only with a valid, unused, unexpired ticket for that board, then
  reply `ready` with the board's epoch and seq. A reused, expired or other-board ticket, a missing
  Origin match or an invalid frame closes with the problem from the draft registry. Room isolation:
  a socket for board A never receives anything for board B. `submit` is answered with a
  not-implemented problem for now (S2 delivers it); it must never be acknowledged.

## Tests

Node tests under `apps/server/src` (Vitest, no browser), each against a fresh in-memory PGlite:
health shape; demo identities refused when the flag is off; board creation is idempotent with the
same key and conflicts with a different body; role checks on every board route (viewer,
commenter, editor, non-member); ticket single use and expiry (inject the clock); `hello` with
good, reused, expired and other-board tickets; Origin refusal; two boards isolated; restart keeps
data (close and reopen the same PGlite directory in a temp dir); every request and response body
validated against the draft schemas. Plus one test that `submit` is never acknowledged.

## Report

`docs/tasks/reports/TASK-49-<agent>.md`, Prettier-formatted, with `npm run check` output and the
README's startup steps run from a clean checkout. List any draft schema or OpenAPI gap you hit as
a contract problem rather than working around it.

## Contract rulings (TASK49-C01 to C03)

- **C01:** do not keep runtime copies of `@blanco/model` constants. Add `tsx` to `@blanco/server`
  and run `start`, `dev` and `reset` through it, so the server imports `@blanco/model` (and in S2
  `@blanco/rules` and plugin `./rules`) at runtime like any other package. Delete
  `src/contracts.ts` and its drift test.
- **C02:** the WebSocket path `/api/v1/boards/{id}/ws`, advertised in `sessionTicket.channels.ws`,
  is accepted as a `[draft]` choice. The coordinator adds it to `contracts-draft/openapi.json`.
- **C03:** `submit` answered with `UNAVAILABLE`, `retryable: false` is accepted for S1. Disabled demo
  identities answering `NOT_FOUND` is accepted.
