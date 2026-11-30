# TASK-68: invites, members and CORS on the reference server

## Result

Implemented the seven drafted invite/member routes, exact-origin CORS for `ALLOWED_ORIGINS`, the
invite DDL columns and the TR-46 fixture update. The server suite passes 84 tests and the full
Vitest run passes 1206. The scoped format, lint and typecheck checks pass. The root `npm run check`
currently stops on two pre-existing lint errors in files Codex is editing for TASK-67
(`packages/react/src/board-chrome.tsx`, `plugins/kanban/src/inspector.tsx`), and the all-workspace
typecheck fails in `apps/demo`; both are outside this task's write scope and untouched.

## Files

- `apps/server/src/http.ts`: seven routes, role checks, CORS preflight and response headers,
  secret HMAC/derivation, room-locked mutations.
- `apps/server/src/storage.ts`: invite/member storage transactions, idempotency receipts,
  `acl_rev` increments, migration ALTERs for existing databases.
- `apps/server/src/events.ts`: production `AclBus` for role changes and removals.
- `apps/server/src/ws.ts`: `role.changed` to the affected socket, disconnect on removal.
- `apps/server/src/config.ts`, `server.ts`: required `INVITE_SECRET_KEY`, bus wiring.
- `apps/server/src/test-support.ts`: test key, response headers, new storage delegate methods.
- `apps/server/src/invites.test.ts`: nine new tests (test-first).
- `apps/server/README.md`: required key, CORS notes, seven routes, demo-identity text.
- `contracts-draft/storage.sql`: `max_uses`, `use_count`, required `expires_at`, board index.
- `contracts-draft/examples/scene.json`: every Kanban card gains `deadline: null` and object-shaped
  `checklist`, keeping IDs and text.

## Behaviour

- **Invites.** Owner-only list/create/revoke. The secret is
  `HMAC-SHA256(INVITE_SECRET_KEY, inviteId)` as base64url; only `SHA-256(secret)` is stored. A
  repeated `createInvite` with the same key and body returns the same secret (the receipt stores
  only `{inviteId}` and the HMAC is recomputed); a changed body is `ID_REUSE`. Expiry must be in the
  future; `maxUses` defaults to 1. Redemption is any authenticated identity with the secret in the
  JSON body, checked under the room lock for expiry, revocation and use limit; it adds the
  membership, consumes one use and increments `acl_rev`. Replay never consumes another use or
  recreates a removed membership.
- **Members.** Any member lists. Owners change roles and remove members under the room lock; both
  keep at least one owner, increment `acl_rev` and notify or disconnect the affected open sockets
  immediately. Repeat revocations keep the original time.
- **CORS.** `OPTIONS` for an `ALLOWED_ORIGINS` origin returns 204 with the exact
  `Access-Control-Allow-Origin` (never `*`), allow methods and `authorization, content-type,
idempotency-key`. Actual responses carry the same exact origin and `Vary: Origin`. Other origins
  are refused without CORS headers. The WebSocket Origin check is unchanged.
- **Fixture.** The five Kanban cards now carry the current optional `deadline` and the
  stable-id keyed `checklist`, so the server rules accept the example directly.

## Tests

`apps/server/src/invites.test.ts` covers: owner vs editor list/create/revoke; secret only in the
create response; create replay secret and `ID_REUSE`; no secret in list/redeem/error responses or
stderr; redemption role, membership, `acl_rev` and replay; expired, revoked, exhausted and
already-member cases; revoke idempotence and owner-only; `listMembers` membership; role change and
removal notifications, disconnect, demoted-write refusal, last-owner refusal; CORS allowed and
refused preflight plus actual response headers; `INVITE_SECRET_KEY` required at startup; and the
updated fixture accepted by the real rules. `contracts-draft/verify.test.ts` (129 tests, including
the scene fixture schema/semantics) also passes.

## Commands

```text
$ npx vitest run apps/server/src/invites.test.ts --no-color
Test Files  1 passed (1)
     Tests  9 passed (9)

$ npx vitest run apps/server contracts-draft/verify.test.ts --no-color
Test Files  6 passed (6)
     Tests  213 passed (213)

$ npx vitest run --no-color
Test Files  95 passed (95)
     Tests  1206 passed (1206)

$ npx eslint apps/server --max-warnings 0
(exit 0)
$ npm run typecheck -w @blanco/server
(exit 0)
$ npx prettier --check apps/server
All matched files use Prettier code style!
```

`npm run check` currently stops after a clean `format:check`:

```text
$ npm run check
> prettier --check .          All matched files use Prettier code style!
> eslint . --max-warnings 0
packages/react/src/board-chrome.tsx
  249:29  Unsafe call of a type that could not be resolved
plugins/kanban/src/inspector.tsx
  183:77  Prefer using nullish coalescing operator (??) instead of a logical or (||)
✖ 2 problems (2 errors)
```

The all-workspace `npm run typecheck` also fails in `apps/demo`. Both files and `apps/demo` are
Codex's TASK-65/67 work and were left untouched; the server, worker and contracts workspaces
typecheck cleanly.

## Mutations

Each was applied alone in a scratch copy outside the repository, the named test run, then restored.

| Guarantee                               | Mutation                                            | Observed failure                                          |
| --------------------------------------- | --------------------------------------------------- | --------------------------------------------------------- |
| Owner-only role checks                  | Removed the owner check from `listInvites`          | Editor list returned 200 instead of 403.                  |
| Secret never in errors                  | Echoed the secret in the redeem `NOT_FOUND` message | Expired-invite error body contained the secret.           |
| Replayed create returns the same secret | Made `inviteSecret` return fresh random bytes       | Replay returned a different secret.                       |
| Expiry enforced                         | Removed the redeem expiry check                     | Expired invite redeemed with 200.                         |
| Last-owner invariant                    | Removed the last-owner guard in `setMemberRole`     | Demoting the only owner returned 200 instead of 422.      |
| Role change reaches open sockets        | Removed the `AclBus` publish on role change         | The socket never received `role.changed`; test timed out. |
| CORS preflight/actual headers           | Removed both `Access-Control-Allow-Origin` writes   | Preflight response had no exact-origin header.            |
| Updated TR-46 fixture                   | Reverted `deadline`/`checklist` on all cards        | Fixture lost `deadline`; server rules rejected it.        |
| Invite DDL columns                      | Removed `max_uses` from the DDL and the migration   | Create failed with a SQL error; the create test failed.   |
| `acl_rev` on redemption                 | Removed the redeem `acl_rev` increment              | `aclRev` stayed at the pre-redemption value.              |

## Contract and integration notes

- **`INVITE_SECRET_KEY` is now required at startup.** `startTestServer` supplies a test key. The
  shared-server Playwright fixture in `apps/demo/e2e/shared-server-process.test.ts` does not set it
  yet, so that e2e suite will fail to start the service until its child environment includes the key;
  `apps/demo` is outside this task's write scope.
- The committed `apps/demo/e2e/shared-server.test.ts` B-05 case asserts the old unhandled preflight
  (`404`, no CORS header). It now needs to expect the allowed preflight and response headers; this
  is the CORS half of TASK65-02 and belongs to the demo owner.
- The invite-creation idempotency receipt stores only the invite ID, never the secret; the secret is
  recomputed from the HMAC key on replay. Existing databases receive the new invite columns through
  idempotent `ALTER TABLE` statements during `init`; null legacy expiries are set before `NOT NULL`.
- No test-only hooks were added to production handlers. The `AclBus` is production wiring alongside
  `ResetBus`.

## Not verified

- The Playwright shared-server suite and the demo UI were not rerun here because `apps/demo` and
  `packages/react` are being edited by Codex; the suite also needs the two integration changes noted
  above.
- A separately deployed cross-origin service, physical devices and browser TLS/WSS.

## Fixes

Codex's TASK68-01 to TASK68-04 are fixed in `apps/server/src/http.ts`. Each reproduction is now a
regression in `apps/server/src/invites.test.ts`; all four failed on the pre-fix tree and pass now.
No test-only hooks were added to production handlers. The queue tests use a `withSetMemberRole`
storage decorator added to the test harness `apps/server/src/test-support.ts`.

| Finding   | Fix                                                                                                                                                                                                                                    | Regression                                                                                                     |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| TASK68-01 | `authorizeOwner` re-reads the board and the caller's membership inside the room lock for create-invite, revoke-invite, role change and removal, before any idempotent replay.                                                          | `apps/server/src/invites.test.ts:574` — “TASK68-01: a queued create-invite rechecks the caller after demotion” |
| TASK68-02 | Redemption now reads `deps.clock.now()` inside the room lock, after the in-lock receipt check, and passes it to `storage.redeemInvite`.                                                                                                | `:607` — “TASK68-02: a redemption queued across expiry uses the in-lock clock”                                 |
| TASK68-03 | After in-lock authorization, create-invite resolves a matching receipt and replays it before applying the future-expiry rule; only a new invite checks `expiresAt > now` and uses the in-lock clock.                                   | `:644` — “TASK68-03: a matching create receipt replays after expiry”                                           |
| TASK68-04 | Redeem checks the authenticated actor's receipt digest before looking up the submitted secret; a changed body returns `ID_REUSE` before any secret or storage work, while the in-lock receipt check and one-use atomic storage remain. | `:665` — “TASK68-04: a changed redeem body under the same key is `ID_REUSE`”                                   |

Before the fixes, in a scratch copy of the pre-fix tree with only the new regressions copied in:

```text
FAIL  apps/server/src/invites.test.ts > TASK68-01: a queued create-invite rechecks the caller after demotion
AssertionError: expected 201 to be 403 // Object.is equality
FAIL  apps/server/src/invites.test.ts > TASK68-02: a redemption queued across expiry uses the in-lock clock
AssertionError: expected 200 to be 404 // Object.is equality
FAIL  apps/server/src/invites.test.ts > TASK68-03: a matching create receipt replays after expiry
AssertionError: expected 400 to be 201 // Object.is equality
FAIL  apps/server/src/invites.test.ts > TASK68-04: a changed redeem body under the same key is ID_REUSE
AssertionError: expected 404 to be 409 // Object.is equality
Tests  4 failed | 9 skipped (13)
```

After the fixes:

```text
$ npx --no-install vitest run apps/server/src/invites.test.ts --no-color
Test Files  1 passed (1)
     Tests  13 passed (13)

$ npx --no-install vitest run apps/server --no-color
Test Files  5 passed (5)
     Tests  88 passed (88)

$ npm run check
> prettier --check .          All matched files use Prettier code style!
> eslint . --max-warnings 0   (exit 0)
> npm run typecheck --workspaces --if-present   (exit 0 for all workspaces)
> vitest run
Test Files  95 passed (95)
     Tests  1210 passed (1210)
```

The red runs used the same four tests; the queue tests hold the room with a gated
`setMemberRole` and then assert the demoted caller's create is refused and the
expiry-crossing redemption consumes nothing. The full check exits 0.
