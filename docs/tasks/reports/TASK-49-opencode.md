# TASK-49: demo server skeleton (S1)

## Verdict

Implemented and verified. `apps/server` is a working demo-grade S1 service: `node:http` plus `ws`,
PGlite behind an in-process storage port, Ajv 8 against the draft schemas, the five S1 HTTP routes,
single-use WebSocket tickets, `hello`/`ready`, room isolation, and explicit reset. `npm run check`
passes and the README startup and reset steps work from a clean checkout.

Only `apps/server` and the root lockfile changed. Codex's TASK-48 files in `packages/react` and
`apps/demo/e2e/drafts*` were not touched.

## Files

- `apps/server/package.json` and `apps/server/tsconfig.json`
- `apps/server/README.md`
- `apps/server/src/{auth,config,http,index,problems,reset,server,storage,validation,ws}.ts`
- `apps/server/src/server.test.ts`
- `apps/server/src/regressions.test.ts`
- `apps/server/src/test-support.ts`
- `package-lock.json` (through `npm install`)

Dependencies added to `@blanco/server`: `ws@^8.23.1`, `@electric-sql/pglite@^0.6.1`,
`ajv@^8.20.0`, and dev-only `@types/ws@^8.18.2` and `tsx@^4.23.15`.

## Behaviour

- **Process.** One HTTP server on `PORT` (default 8787) with the WebSocket upgrade on the same
  port. `PUBLIC_API_BASE`, `ALLOWED_ORIGINS`, `DATABASE_URL` (`memory://` or a directory),
  `DEMO_IDENTITY_ENABLED`, `TICKET_TTL_MS` and `TOKEN_TTL_MS` come from the environment. SIGINT and
  SIGTERM close open sockets, the HTTP server and PGlite.
- **Storage port.** `StoragePort` in `src/storage.ts`, with `PgliteStorage` as the only
  implementation. On first start it reads `contracts-draft/storage.sql` from disk and applies it;
  if `boards` already exists it opens the database as is. `npm run reset -w @blanco/server` removes
  the data directory and is a no-op for `memory://`.
- **HTTP under `/api/v1`.** `GET /health` returns only `{status}`. `POST /demo/sessions` issues the
  four demo identities only when the flag is on. `POST /boards` requires a bearer token and an
  `Idempotency-Key`, creates the board and owner in one transaction, replays the stored response for
  the same key and body, and returns `ID_REUSE` for a different body. `GET /boards/{id}` requires
  membership and returns the caller's role, capabilities, export policy and assets.
  `POST /boards/{id}/sessions` stores a hashed ticket in `ws_tickets` and returns its path in
  `channels.ws`.
- **Auth and origin.** Demo bearer tokens are HMAC-signed per process. Every board route checks the
  bearer token and membership; non-members get `NOT_FOUND`, so a board's existence is not
  disclosed. A disallowed `Origin` gets `PERMISSION_DENIED` on HTTP, and the WebSocket upgrade is
  refused with HTTP 403 and the same Problem before a 101 is sent.
- **WebSocket.** `hello` must be the first frame and must carry an unused, unexpired ticket for the
  board in the path; the server replies `ready` with the board epoch and head. `ping`/`pong` work.
  Reused, expired and other-board tickets, a missing hello and an invalid frame close with an
  `error` frame carrying a registry problem; a bad Origin is refused before the upgrade. `submit` is answered with a `reject` using
  `UNAVAILABLE` (there is no not-implemented code) and is never acknowledged. `presence.set` is
  accepted and ignored until S4.
- **Runtime imports.** `start`, `dev` and `reset` run through `tsx`, so the server imports
  `@blanco/model` at runtime like any workspace package. `CAPABILITIES`, `PROBLEM_STATUS` and
  `HTTP_BODY_NAMES` come from the package; there are no runtime copies.

## Tests

`apps/server/src/server.test.ts` runs each case against a fresh in-memory PGlite, with an injected
clock and an allowed Origin.

| Test                                                            | Covers                                                              |
| --------------------------------------------------------------- | ------------------------------------------------------------------- |
| `B-01: health reports status only`                              | health body schema and `{status:"ok"}`.                             |
| `B-01: demo identities issue tokens only when the flag is on`   | enabled, unknown identity and disabled flag.                        |
| `B-01: board creation is idempotent...`                         | same key/body replay, same key/other body `ID_REUSE`, new key.      |
| `A-05: every board route checks membership...`                  | owner, editor, commenter, viewer, non-member, anonymous, bad token. |
| `arch p22: the Origin allowlist covers HTTP and the upgrade`    | HTTP 403 and a refused upgrade status, never 101.                   |
| `A-05: a ticket is single use and expires...`                   | `ready`, reuse, and expiry through the injected clock.              |
| `A-05: a ticket for another board and a missing hello...`       | cross-board ticket and non-hello first frame.                       |
| `B-02: a socket for board A never receives a frame for board B` | two boards, three sockets, ordered ping/pong proof.                 |
| `S2 placeholder: submit is rejected and never acknowledged`     | `reject` with `UNAVAILABLE`, no `ack`.                              |
| `arch p18: an invalid frame closes with a registry problem`     | malformed JSON and `VALIDATION`.                                    |
| `B-01: the draft schemas reject malformed bodies`               | Ajv rejects invalid request bodies; HTTP 400 `VALIDATION`.          |
| `Operations: graceful shutdown closes open sockets`             | close code 1001 and database shutdown.                              |
| `B-04: a restart keeps boards in the same PGlite directory`     | create, close, reopen the same directory, read the board.           |

Every request body is validated before sending, and every response body and WebSocket frame is
validated against the draft schemas in the helpers.

## Commands

| Command                                   | Result                                                        |
| ----------------------------------------- | ------------------------------------------------------------- |
| `npx vitest run apps/server/src`          | 2 files, 21 tests passed                                      |
| `npm run typecheck -w @blanco/server`     | exit 0                                                        |
| `npx eslint apps/server --max-warnings 0` | exit 0, no diagnostics                                        |
| `npx prettier --check apps/server`        | all matched files use Prettier code style                     |
| `npm run check`                           | exit 0; format, lint, typecheck and 88 files / 963 tests pass |

`npm run check` ended with:

```text
Checking formatting...
All matched files use Prettier code style!

 Test Files  88 passed (88)
      Tests  963 passed (963)
   Duration  7.90s (tests 67%, environment 15%, import 12%, transform 5%, worker 1%)
```

### Clean-checkout startup and reset

A clean copy was created with `git archive HEAD` (`f06299a`) in
`/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/opencode/t49-clean-fixes.8wQWKE`, with only this
task's `apps/server` and `package-lock.json` overlaid, then `npm install`. From that copy:

- `DATABASE_URL=memory:// DEMO_IDENTITY_ENABLED=1 npm start -w @blanco/server` logged
  `> tsx src/index.ts` and `blanco server listening on http://127.0.0.1:8787`; the health route
  returned `{"status":"ok"}`; a demo session and a board were created.
- `npm run dev -w @blanco/server` served health through `tsx watch`.
- A durable `DATABASE_URL` directory kept its board (`Fixes clean durable`) across a SIGTERM stop
  and a second start.
- `DATABASE_URL=<dir> npm run reset -w @blanco/server` printed `Removed <dir>` and the directory
  was gone.

## Contract problems and draft choices

- **No WebSocket path in the OpenAPI document.** Only `sessionTicket.channels.ws` constrains the
  path to an origin-relative string. The server chooses `/api/v1/boards/{id}/ws` and advertises it
  in `channels.ws`. This is a missing literal path, not an invented body shape.
- **`demo/sessions` is POST-only.** The brief says it "lists and issues" identities, but the
  OpenAPI document has no GET list operation. The four identities are documented in the README.
- **No role-to-capability mapping.** R-21 defines capabilities as adapter capabilities, not
  permissions, and the draft has no mapping. S1 advertises no capabilities (the board schema allows
  an empty list) and reports the effective role separately. A role-gated matrix would need a
  product ruling; later phases add the capabilities they implement.
- **No `NOT_IMPLEMENTED` problem code.** `submit` uses `UNAVAILABLE` with `retryable: false`.
- **No named problem for disabled demo identities.** The route returns `NOT_FOUND` so a disabled
  feature is not disclosed.
- **No HTTP route to add members.** S1 creates the owner membership only; role checks in tests use
  the storage port, and invites/members are deferred as the plan says.
- **`PUBLIC_API_BASE` is not used for routing.** Routes stay at `/api/v1`, matching the OpenAPI
  server URL; the setting is documented as diagnostic.

## Not verified

- Physical devices, browsers and real WSS/TLS. The tests use Node `ws` and `http`, not a browser.
- A production PostgreSQL, horizontal scaling, rate limits, quotas, backup and observability beyond
  the startup log (all relaxed by R-22).
- S2 and later: submit, receipts, rule revalidation, broadcast, presence relay, assets and restore.

## Fixes

**TASK49-C01 applied.** No runtime copies of `@blanco/model` constants remain. `tsx` was added to
`@blanco/server`, and `start`, `dev` and `reset` now run:

- `start`: `tsx src/index.ts`
- `dev`: `tsx watch src/index.ts`
- `reset`: `tsx src/reset.ts`

`src/contracts.ts` and `src/contracts.test.ts` were deleted; `CAPABILITIES`, `PROBLEM_STATUS` and
`HTTP_BODY_NAMES` are imported from `@blanco/model` at runtime.

| Check                                     | Result                                                         |
| ----------------------------------------- | -------------------------------------------------------------- |
| `npm start -w @blanco/server`             | served `/api/v1/health` through `tsx`; no runtime copy needed. |
| `npm run dev -w @blanco/server`           | served `/api/v1/health` through `tsx watch`.                   |
| `npm run reset -w @blanco/server`         | removed a `DATABASE_URL` directory through `tsx`.              |
| `npx vitest run apps/server/src`          | 1 file, 13 tests passed.                                       |
| `npm run typecheck -w @blanco/server`     | exit 0.                                                        |
| `npx eslint apps/server --max-warnings 0` | exit 0.                                                        |
| `npx prettier --check apps/server`        | all matched files use Prettier code style.                     |
| `npm run check`                           | exit 0; 87 files, 947 tests passed.                            |

The README startup and reset steps were rerun from a fresh clean `git archive HEAD` copy
(`f06299a`) with this task's `apps/server` and lockfile overlaid and `npm install` rerun; health,
board creation, `tsx watch` dev startup, durable restart and reset all passed.

**C02 and C03** are unchanged: `/api/v1/boards/{id}/ws` remains the advertised `channels.ws` path,
`submit` still uses `UNAVAILABLE` with `retryable: false`, and disabled demo identities still
answer `NOT_FOUND`.

## Fixes 2

All eight defects from `TASK-49-verify-codex.md` are fixed in `apps/server`, each with a regression
test in `apps/server/src/regressions.test.ts` (or the strengthened stock isolation test). The
regression suite was also run against the pre-fix copy in
`/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/opencode/t49-clean-fixes.8wQWKE`; all eight failed
there before the fixes.

| Defect                           | Fix                                                                                                                                                                                                                                   | Regression                                                                                                                                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TASK49-01 concurrent idempotency | The unique idempotency insert now lives inside the storage transaction. A loser rolls back, rereads the winner, replays its status/body for a matching digest and returns `ID_REUSE` for a different digest. The HTTP lookup is gone. | Two gated concurrent-request tests: same body gets two 201s with one board id; different bodies get 201 + 409 `ID_REUSE`. Before the fix: `[201, 503]` for both.                                                 |
| TASK49-02 two hellos             | The socket reserves `phase: "handshaking"` synchronously before the ticket await. A second hello is rejected without consuming its ticket or sending ready.                                                                           | Two valid tickets, first consume gated: one error and at most one ready, then the second ticket still works. Before: two ready frames.                                                                           |
| TASK49-03 Origin after upgrade   | `onUpgrade` checks Origin before `handleUpgrade` and writes HTTP 403 with the registry Problem. No 101 is sent.                                                                                                                       | `attemptUpgrade` rejects any 101; asserts 403 + `PERMISSION_DENIED`; approved and no-Origin sockets still get ready. Before: the helper saw an accepted handshake.                                               |
| TASK49-04 dropped socket promise | The message handler catches at the socket boundary, sends a sanitized `UNAVAILABLE` error and closes only that socket. No exception text or marker is logged.                                                                         | Fault-injected `consumeTicket` rejects; the failed socket gets the sanitized problem and closes, while a healthy room still pings and `/health` still works. Before: unhandled rejection with `INTERNAL_MARKER`. |
| TASK49-05 caller request id      | `requestId` now always calls the server id source and never reads `X-Request-Id`.                                                                                                                                                     | A bearer value sent as `X-Request-Id` never appears in the 404 Problem. Before: it was copied into `requestId`.                                                                                                  |
| TASK49-06 copied frame limit     | The WS boundary reads `LIMITS.frameBytes` from `@blanco/model`; the local constant is gone.                                                                                                                                           | The test mutates the model export to 256, sends exactly 256 bytes (pong) and 257 (error `TOO_LARGE`). Before: 257 still got `pong`.                                                                              |
| TASK49-07 isolation test race    | The stock B-02 test attaches all three collectors before submitting and fences all three sockets; same-room and other-room leaked frames are both caught.                                                                             | The strengthened test fails against a scratch mutant that forwards the rejection to every client; the old test's result depends on delivery timing.                                                              |
| TASK49-08 deferred capabilities  | `boardResponse` advertises the pinned `S1_CAPABILITIES` (`[]`); the role is still returned separately.                                                                                                                                | The board response capabilities are exactly `[]`. Before: the full eight-capability vocabulary.                                                                                                                  |

Commands after the fixes:

| Command                                                                      | Result                                    |
| ---------------------------------------------------------------------------- | ----------------------------------------- |
| `npx vitest run apps/server/src`                                             | 2 files, 21 tests passed                  |
| `npm run typecheck -w @blanco/server`                                        | exit 0                                    |
| `npx eslint apps/server --max-warnings 0`                                    | exit 0                                    |
| `npx prettier --check apps/server`                                           | all matched files use Prettier code style |
| `npm run check`                                                              | exit 0; 88 files, 963 tests passed        |
| `DATABASE_URL=memory:// DEMO_IDENTITY_ENABLED=1 npm start -w @blanco/server` | served `/api/v1/health` with `tsx`        |

`npm run check` ended with:

```text
Checking formatting...
All matched files use Prettier code style!

 Test Files  88 passed (88)
      Tests  963 passed (963)
   Duration  7.90s (tests 67%, environment 15%, import 12%, transform 5%, worker 1%)
```

C02 and C03 remain as ruled; no contract or model file was changed.

## Fixes 3

Both remaining items from the TASK-49 re-verify are addressed, test-first.

- **TASK49-07 — strengthened B-02.** The test now keeps three `recordFrames` recorders attached from
  before the submit, waits for the sender's `reject`, sends the first peer fence, waits for the first
  pong on every socket, sends a second peer fence and only then asserts. The accumulated frame lists
  are `[reject, pong, pong]` on the sender and `[pong, pong]` on the same-room peer and the other
  room. A deferred leak queued after a peer's first pong is therefore inside the observed window.
- **TASK49-09 — closed-socket room entry.** The hello handler now checks
  `socket.readyState === WebSocket.OPEN` immediately before setting ready, joining the room and
  sending `ready`. The gated two-hello test now closes the socket before releasing the first
  `consumeTicket`, then asserts `server.roomSize(boardId) === 0`. Before the fix that assertion
  failed with `expected 1 to be +0`; the closed socket had been joined. A `roomSize` accessor was
  added to the gateway and running-server handle for this test and diagnostics.

| Check                                     | Result                                                                                           |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `npx vitest run apps/server/src`          | 2 files, 21 tests passed                                                                         |
| `npm run typecheck -w @blanco/server`     | exit 0                                                                                           |
| `npx eslint apps/server --max-warnings 0` | exit 0                                                                                           |
| `npx prettier --check apps/server`        | all matched files use Prettier code style                                                        |
| Deferred-leak mutation in a scratch copy  | New B-02 fails with `[reject, pong, reject, …]`; the old B-02 passed under the same queued leak. |
| Close-before-release in the gated test    | Failed with room size 1 before the open check; passes with the check.                            |

The full `npm run check` is currently blocked outside this task by the in-progress TASK-50 file
`tools/types/public-types.test.js` (four of its cases fail). Whole-repo `npm run lint` and
`npm run typecheck` pass; 88 of 89 test files and 974 of 978 tests pass, and only the TASK-50 file
fails. No files outside `apps/server` and this report were changed.

## Fixes 4

**TASK49-07 is fixed by keeping the isolation recorders alive through shutdown.** B-02 now attaches
`recordFrames` before the submit, waits for the sender's rejection, fences once, waits for the first
pongs, fences a second time, and waits for the second pongs. It then calls `await server.close()`, waits for the three sockets' close events with every recorder
still attached, and asserts the accumulated frame lists afterward. Any frame
the server sends while a socket is open, including a timer-deferred one during the close sequence,
is in the recorded list; there is no sleep or quiet period.

A test-only gateway hook (`WebSocketTestHooks` on `ServerOptions`) and `deferredRoomLeak` in
`test-support.ts` let a regression inject a copy of the rejection into the other room after a timer.
The test awaits the delivery event, then closes and asserts the frame; it does not sleep. The
timer-deferred regression is next to B-02.

| Check                                          | Result                                                                                            |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `npx vitest run apps/server/src`               | 2 files, 22 tests passed                                                                          |
| `npm run typecheck -w @blanco/server`          | exit 0                                                                                            |
| `npx eslint apps/server --max-warnings 0`      | exit 0                                                                                            |
| `npx prettier --check apps/server`             | all matched files use Prettier code style                                                         |
| Old early-stop harness in scratch              | Regression fails: `expected ['pong','pong'] to include 'reject'`.                                 |
| B-02 no-leak assertion under the deferred leak | Fails with `['pong','pong','reject']` instead of `['pong','pong']`, proving the leak is observed. |

The full `npm run check` passed: format, lint, typecheck and 90 files / 999 tests. No files outside
`apps/server` and this report were changed.
