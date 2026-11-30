# TASK-65 — Demo on the reference server

The demo now opens shared boards through the real HTTP and WebSocket APIs. The local gallery is
still the default. The shared entry signs in with a demo identity, creates or opens a room,
obtains one-use tickets, and stores pending work in IndexedDB. The board uses the existing React
save state. Its connection indicator distinguishes Online, Syncing, Offline and Read-only.

## Files

- `apps/demo/src/index.tsx` routes shared URLs to a separate entry.
- `apps/demo/src/start-page.tsx` links to the shared entry from the local gallery.
- `apps/demo/src/start.css` styles the gallery link with the existing design tokens.
- `apps/demo/src/shared-board.tsx` renders the launcher, status, links and board.
- `apps/demo/src/shared-board.css` lays out the shared launcher and header.
- `apps/demo/src/shared-server-api.ts` wires demo auth, scoped HTTP, WebSocket tickets,
  checkpoint reads and the durable queue.
- `apps/demo/vite.config.mjs` proxies HTTP and WebSocket requests in development.
- `apps/demo/package.json` adds `e2e:shared`.
- `apps/demo/playwright.config.mjs` keeps the real-server tests in their own suite.
- `apps/demo/e2e/shared-server.config.mjs` runs that suite on desktop Chromium.
- `apps/demo/e2e/shared-server-process.test.ts` manages the Vite and service processes, database,
  demo memberships and restart.
- `apps/demo/e2e/shared-server-wire.test.ts` prepares the fixture, records sanitized frames, and
  lets a test discard the first ack and sever the browser link.
- `apps/demo/e2e/shared-server.test.ts` verifies the real browser journeys and reproduces the
  membership and cross-origin limits.
- `apps/server/README.md` documents the two-browser workflow and the two ways to select an upstream.
- `docs/tasks/reports/TASK-65-codex.md` records the scope, tests and findings.

## Exports

- `SharedBoard` mounts one shared route with session lifetime bound to the page.
- `SharedRoute`, `DemoIdentity`, `sharedRoute` and `sharedLink` describe and encode the demo
  room URL. The URL carries neither the bearer token nor the one-use ticket.
- `sharedApi` keeps bearer tokens in memory, scopes HTTP to the chosen origin and disables redirects.
- `openSharedBoard` opens the SDK session and supplies the server export policy and the
  capabilities common to the SDK and service.
- Test helpers `SharedServerFixture` and `launchSharedServer` start and restart the real process.
  `request` and `identity` exercise the HTTP routes. `seedKanban` and `rawSubmit` use the
  real ticket and socket. `watchRoom` records both directions and omits ticket credentials.

## Commands

The first red run failed waiting for the missing **Shared board** link. With the current Kanban
fields applied to the old fixture, all five test-first scenarios failed at the missing entry or
shared board heading. A follow-up red run failed waiting for the missing **Online** indicator.

```text
$ npm run e2e:shared -w @blanco/demo -- --reporter=line,json
  7 passed (43.9s)

$ npm run e2e -w @blanco/demo -- --reporter=line
  147 passed (1.8m, temporary copy)

$ npm run e2e:offline -w @blanco/demo -- --reporter=line
  3 passed (4.8s, temporary copy)

$ npx --no-install vitest run packages/shared-client --no-color
 Test Files  2 passed (2)
      Tests  61 passed (61)

$ npx --no-install vitest run apps/demo --no-color
 Test Files  3 passed (3)
      Tests  3 passed (3)

$ npm run typecheck -w @blanco/demo
> tsc --noEmit -p tsconfig.json

$ npx --no-install eslint apps/demo --max-warnings 0
(exit 0, no output)

$ npx --no-install prettier --check apps/demo apps/server/README.md docs/tasks/reports/TASK-65-codex.md
Checking formatting...
All matched files use Prettier code style!
```

The offline suite built the demo successfully. Vite warned that some minified chunks exceed 500 kB.

Run `npm run e2e:shared -w @blanco/demo` to reproduce on a fresh test database. To save the
redacted HTTP and WebSocket attachments, run the suite with the JSON reporter.

```sh
PLAYWRIGHT_JSON_OUTPUT_FILE=/tmp/blanco-shared-server.json \
  npm run e2e:shared -w @blanco/demo -- --reporter=line,json
```

## Browser evidence

- Ian's initial `hello(epoch=0,since=0)` received `welcome(epoch=1,head=1)`,
  `reset(epoch=1,seq=1)` and `ready(epoch=1,seq=1)`. Ian's Kanban drag sent one
  `domain.run(blanco.kanban.move)`. Yuki saw the moved card on commit 2. Her title change
  sent one `text.replaceIf`, and Ian saw it on commit 3.
- Ian edited with his browser offline. His header showed one pending change and Yuki still
  saw the confirmed title. The first ack was discarded in the browser harness. The title reached
  Yuki and Ian still showed **Syncing** and one pending change. The server then restarted on the
  same database. Ian's retry matched the original submit field for field, including the txn ID.
  The server returned the same ack at sequence 2 and never broadcast a second commit. Both
  browsers displayed **Synced** and the authoritative board head stayed at 2.
- The viewer and commenter links opened the room with the server's read-only roles. The same
  raw `text.replaceIf` that would be valid for an editor returned `reject` with
  `PERMISSION_DENIED` for each reader. Neither reader received an ack or a commit for the attempted
  write.
- Ian pinned a version using the HTTP API, changed the title, and restored using the preview
  watermarks. His open socket received `reset(epoch=2,seq=0)` and `ready(epoch=2,seq=0)`.
  Yuki reconnected with `hello(epoch=1,since=2)` and received `welcome(epoch=2,head=0)`,
  `reset(epoch=2,seq=0)` and `ready(epoch=2,seq=0)`. Both views showed the pinned title and Yuki's
  old-epoch text was available to copy in Drafts. Her client sent zero submit frames.

## Guesses

- `?shared=1&room=<id>&identity=<demo actor>` is the demo URL. `?server=<HTTP origin>` selects
  another compatible endpoint and is preserved in role links. Pending work is stored in a
  database scoped to the selected origin. With the same-origin proxy, use a distinct frontend
  origin when switching to an unrelated deployment with overlapping board IDs.
- **Syncing** means the shared session is online with unconfirmed work. **Synced** comes from
  the existing save-state UI once the queue is settled. A fresh board with no local edits
  shows **Synced** after its confirmed baseline is installed.
- Version pin and restore in the desktop test use the owner's real HTTP routes.

## Contract problems

### TASK65-01 — Identity links require an existing membership

After Ian creates a board, a fresh Yuki browser can sign in but cannot open the room. The
service accepts a role only from its persisted membership. S3 exposes no invitation or member
creation API. The rejection occurs before a WebSocket ticket is requested.

```text
POST /api/v1/demo/sessions {"identity":"yuki"} → 200
GET /api/v1/boards/<room> → 404
{"code":"NOT_FOUND","message":"Board not found","requestId":"<redacted>","retryable":false}
```

The test fixture and README provision memberships in the disposable database while the service
is stopped. A role link is an identity selector for a pre-provisioned room.

### TASK65-02 — The reference service lacks browser CORS support

A distinct allowed browser origin still fails at cross-origin sign-in. The actual preflight
response has no `Access-Control-Allow-Origin` header.

```text
OPTIONS /api/v1/demo/sessions
Origin: <demo origin>
Access-Control-Request-Method: POST
Access-Control-Request-Headers: content-type

HTTP 404
{"code":"NOT_FOUND","message":"No such route","requestId":"<redacted>","retryable":false}
```

The browser shows `UNAVAILABLE · Could not reach the shared board server`, before any ticket or
WebSocket frame. The integration uses the same-origin Vite proxy with both HTTP and WS. The
browser test also verifies the explicit URL override through that origin.

### TASK65-03 — SDK capabilities differ from the service's welcome

The observed welcome advertises `"capabilities":["offlineQueue","history"]`. The shared SDK session
declares `["offlineQueue","presence"]`, and exposes no shared history port. The demo presents
their common capability, `offlineQueue`, and does not display a presence or history control that
the combined path cannot support. SDK capability negotiation was outside this task's scope.

### TASK65-04 — The draft TR-46 fixture predates current Kanban fields

Submitting its original card records as a fixture produces the following abbreviated frame.

```json
{
  "t": "reject",
  "txnId": "seed-kanban",
  "problem": {
    "code": "VALIDATION",
    "message": "deadline must be string or null; checklist must be keyed by stable item id",
    "requestId": "<redacted>",
    "retryable": false,
    "affected": ["TR-41"]
  }
}
```

The tests preserve the fixture's stable IDs and text and supply `deadline: null` and
`checklist: {}` in the test setup. The original fixture remains available unchanged.

## Not verified

- Physical devices, device IME, on-screen keyboards and touch are unverified. This run used
  desktop Chromium.
- A separately deployed CORS-enabled compatible service was not tested. The test covers the
  origin override with the real service through Vite and the direct reference-service preflight
  refusal.

## Fixes

### TASK65-05 — live role on every host

The browser reproduction received `welcome(role=owner,head=0)` and still showed one
“View only” label. Both React regressions also failed with that stale label when the fixture
changed its role and notified just the status channel or just the scene channel.

`BoardProvider` now subscribes to both channels and reads the live effective role, including
any host restriction. It passes that role to the toolbar, header, canvas and inspector without
recreating the editor. Imperative write checks still read the live session at execution time.
The shared adapter also emits a new status snapshot when the role changes with identical
status kind and reason, for example viewer → commenter.

The real browser case starts from a fresh, empty board. The owner creates a sticky and
receives one durable commit and ack.

### TASK65-03 — negotiated capabilities and personal history

The shared session starts with no negotiated capabilities and intersects each welcome with
its implemented features. It disables presence traffic when the service omits presence
and exposes `HistoryPort` when welcome advertises history. The demo passes the HTTP export
policy when creating the SDK session and uses the same live session object in React.

History targets come from this session's confirmed submissions. The client waits for a
durable ack and its confirmed watermark, orders settlements by server sequence, and keeps
undo and redo requests outside optimistic scene projection. Targets are offered online when
there is no unsettled local work. A new epoch clears the targets. An authoritative partial
result records the actual undo or redo commit, and a no-op consumes the attempted target
without adding an inverse target. Authorization and inverse validation remain on the server.

The coordinator approved session-observed history. A fresh open cannot enumerate older
targets, and activity from another tab acting as the same user cannot supply history
linkage. The wire carries normalized commits and checkpoint state. A later wire ruling is
needed for that history.

The same browser test exercises Undo and Redo. Undo commits the removal at sequence 2.
Redo's ack at sequence 3 is accompanied by reset, and the checkpoint contains the restored
sticky with its original ID. The demo test harness uses a fresh invite key per temporary
database and reuses it across process restarts. The server checkout was left to OpenCode.

```text
$ npx --no-install vitest run packages/react/src/chrome.test.tsx packages/shared-client/src/shared-adapter.test.ts -t 'TASK65-0[35]' --no-color
Tests  5 failed | 58 skipped (before the fix)

$ npx --no-install vitest run packages/react packages/shared-client apps/demo --no-color
Test Files  14 passed (14)
     Tests  164 passed (164)

$ npm run e2e:shared -w @blanco/demo -- --output /tmp/blanco-task65-fixes-confirm --reporter=line
  8 passed (20.9s)

$ npm run typecheck -w @blanco/react -w @blanco/shared-client -w @blanco/demo
(exit 0 in all three workspaces)

$ npx --no-install eslint packages/react packages/shared-client apps/demo --max-warnings 0
(exit 0, no output)
```

Prettier checks passed for the modified files. Browser verification used desktop Chromium.

A later rerun against the checkout with OpenCode's TASK-68 changes passed the owner
create/undo/redo case again. It finished with 7 passed and 1 failed. The B-05 server-override
test still expects a 404 preflight with no CORS header. TASK-68 now answers that allowed
origin with 204. Updating the CORS scenario belongs to TASK65-02.

### TASK65-02 — browser coverage for the origin allowlist

The B-05 test serves the demo on the fixture's allowlisted frontend port and uses
`?server=` to target the backend on its own port. Ian signs in directly against that backend,
creates and opens a board, and sees **Online** and **Synced**. A separate case serves the same
demo on an unlisted loopback port. The request to the selected backend fails and the page
shows `UNAVAILABLE · Could not reach the shared board server`.

```text
$ npm run e2e:shared -w @blanco/demo -- --output /tmp/blanco-task65-cors-final --reporter=line
  9 passed (22.0s)

$ npm run check
 Test Files  95 passed (95)
      Tests  1206 passed (1206)
```
