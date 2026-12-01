# TASK-104 report: WebSocket close codes and default retryability

Status: implemented and verified. No commit made. Codex's TASK-103 files were not touched.

## Audit

### Server room-socket closes

| Path                                                     | First frame                              | Close now                          | Before                                 |
| -------------------------------------------------------- | ---------------------------------------- | ---------------------------------- | -------------------------------------- |
| Binary frame, or frame over 512 KiB (`closeWithProblem`) | `error` `VALIDATION` / `TOO_LARGE`       | `1008`, reason is the problem code | `error`, then `1008` with the code     |
| Invalid JSON                                             | `error` `VALIDATION`                     | `1008` `VALIDATION`                | same                                   |
| `hello` with protocol 1                                  | `error` `INCOMPATIBLE_VERSION`           | `1008` `INCOMPATIBLE_VERSION`      | same                                   |
| Schema-invalid client frame                              | `error` `VALIDATION`                     | `1008` `VALIDATION`                | same                                   |
| Non-hello before ready, or a second `hello`              | `error` `UNAUTHENTICATED` / `VALIDATION` | `1008`, reason is the code         | same                                   |
| Invalid or expired ticket                                | `error` `UNAUTHENTICATED`                | `1008` `UNAUTHENTICATED`           | same                                   |
| Actor is not a member at `hello`                         | `error` `PERMISSION_DENIED`              | `1008` `PERMISSION_DENIED`         | same                                   |
| `submit` or `presence.set` before `hello` finishes       | `error` `UNAUTHENTICATED`                | `1008` `UNAUTHENTICATED`           | same                                   |
| Unexpected handler exception                             | `error` `UNAVAILABLE`                    | `1011` `UNAVAILABLE`               | `1008` `UNAVAILABLE` (retryable frame) |
| ACL bus reports `role: null`                             | `role.changed { role: null }`            | `1008` `Access removed`            | same                                   |
| Gateway shutdown                                         | none                                     | `1001` `Server shutting down`      | same                                   |
| Presence payload over 4 KiB                              | `error` `TOO_LARGE`                      | stays open                         | same                                   |
| Upgrade with a bad Origin or path                        | HTTP 403 `Problem` / 404                 | no socket close                    | same                                   |

### Client reactions

| Signal                                    | Before                                        | Now                                                              |
| ----------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------- |
| `error` frame                             | retry when `retryable`, otherwise finish      | same, plus `UNAUTHENTICATED` gets one fresh ticket and reconnect |
| `reject` frame                            | retry when `retryable`, otherwise isolate     | same                                                             |
| `role.changed { role: null }`             | finish                                        | same                                                             |
| `welcome` from another actor              | finish                                        | same                                                             |
| `welcome` with an older epoch             | retry                                         | same                                                             |
| Socket close without a usable error frame | retry every close                             | classify the close code and reason                               |
| Ticket request failure                    | retry when `retryable`, otherwise finish      | same                                                             |
| Checkpoint fetch failure                  | retry when `retryable`, otherwise finish      | same                                                             |
| Handshake or receipt timeout, send throw  | retry                                         | same                                                             |
| Epoch change                              | barrier, read-only, resync old work to drafts | same                                                             |

The transport used to discard close metadata and report every close as `onClose()` with no
arguments. It now reports `{ code, reason }`.

## Contract

The contract is `[draft]` in `docs/specs/sync-and-server.md` under "Close codes and
retryability (R-26) [draft]", with revision entry `R-26` (`proposed`, owner architecture) in
`docs/specs/revisions.md`.

- `1001` (`Server shutting down`): no frame first; reconnect with exponential backoff and jitter.
- `1008` with a problem code: an `error` frame with that `Problem` is sent first; follow the
  per-code action.
- `1008` (`Access removed`): `role.changed { role: null }` is sent first; stop and show, no
  reconnect.
- `1011` with a problem code: a retryable `Problem` `error` frame is sent first; reconnect with
  backoff.
- `1006` is transport-level only; the client treats it like `1001`.

`PROBLEM_RETRYABLE` next to `PROBLEM_CODES` in `packages/model/src/wire.ts` is the single default.
The server `problem()` builder uses it unless the caller passes an explicit value. The shared
client's local `failure()` helper uses the same table. On the wire, an explicit `retryable` on a
`Problem` wins over the default.

| Code                   | HTTP | Default retryable | Socket action                                                   |
| ---------------------- | ---- | ----------------- | --------------------------------------------------------------- |
| `QUOTA`                | 413  | no                | Stop and show                                                   |
| `UNAVAILABLE`          | 503  | yes               | Reconnect with backoff                                          |
| `ID_REUSE`             | 409  | no                | Stop and show                                                   |
| `CONFLICT`             | 409  | no                | Isolate and resync; a close stops and shows                     |
| `UNAUTHENTICATED`      | 401  | no                | Fresh ticket and reconnect once; a second before `ready` stops  |
| `PERMISSION_DENIED`    | 403  | no                | Stop and show; a non-null `role.changed` goes read-only instead |
| `NOT_FOUND`            | 404  | no                | Stop and show                                                   |
| `INCOMPATIBLE_VERSION` | 409  | no                | Stop and show; never reconnect                                  |
| `VALIDATION`           | 400  | no                | Stop and show                                                   |
| `RULE_VIOLATION`       | 422  | no                | Isolate the transaction; a close stops and shows                |
| `STALE_EPOCH`          | 409  | no                | Move old work to drafts and resync; never resend                |
| `DELETED`              | 404  | no                | Stop and show, keep the draft                                   |
| `TOO_LARGE`            | 413  | no                | Stop and show                                                   |
| `RATE_LIMITED`         | 429  | yes               | Reconnect with backoff                                          |

Where the old code disagreed, the fix follows the existing frame behaviour: retryable problems
still reconnect, and permanent protocol, auth and permission problems no longer reconnect forever
after the close event. The server's uncaught-handler close moved from `1008` to `1011`, because its
`UNAVAILABLE` problem is retryable.

## Files

- `packages/model/src/wire.ts`: `PROBLEM_RETRYABLE`.
- `apps/server/src/problems.ts`: builder default from the table, explicit value still wins.
- `apps/server/src/ws.ts`: `1008`/`1011` choice, named close constants, unchanged `1001` and
  `Access removed` paths.
- `packages/shared-client/src/contracts.ts`: `ConnectionClose` on `onClose`.
- `packages/shared-client/src/websocket.ts`: forwards the close code and reason.
- `packages/shared-client/src/close-codes.ts`: close classification.
- `packages/shared-client/src/shared-adapter.ts`: acts on a close, re-authenticates once on
  `UNAUTHENTICATED`, stops on a second before `ready`, and resets the allowance on `ready`.
- `packages/shared-client/src/values.ts`: defaults from the table.
- `packages/shared-client/src/testing/authority.ts`: can close with a code and reason.
- `apps/server/src/close-codes.test.ts`, `packages/shared-client/src/close-codes.test.ts`.
- `contracts-draft/src/openapi.ts`, `contracts-draft/openapi.json`: `x-problem-retryable`.
- `docs/specs/sync-and-server.md`, `docs/specs/revisions.md`,
  `docs/reviews/DISPOSITION.md`.

No `apps/demo/src` change: no shown state changed.

## Tests

- `apps/server/src/close-codes.test.ts`, citing OC-04:
  - every `PROBLEM_CODES` entry has a boolean default;
  - the builder uses the default and an explicit value overrides it;
  - invalid JSON, invalid frame, binary frame, oversized frame, protocol 1, a pre-hello frame,
    an expired ticket, a removed member and an unexpected handler failure each send the documented
    `error` frame and close code/reason;
  - access removal sends `role.changed { role: null }` then `1008` `Access removed`;
  - shutdown closes with `1001` and its reason;
  - an oversized presence error stays open and is not retryable.
- `packages/shared-client/src/close-codes.test.ts`, citing OC-04:
  - retryable close reconnects with backoff;
  - auth close gets a fresh ticket and reconnects;
  - a second `UNAUTHENTICATED` before `ready` stops and does not loop;
  - `UNAUTHENTICATED`, `ready`, `UNAUTHENTICATED` re-authenticates again;
  - permission-removed close stops and never reconnects;
  - incompatible-version close stops and never reconnects;
  - shutdown close reconnects with backoff.
- Existing `websocket.test.ts` still passes with close metadata.

Mutation results, each reverted with the edit tool:

- `PROBLEM_RETRYABLE.UNAVAILABLE = false`: `apps/server/src/close-codes.test.ts` failed 2 tests
  (explicit default expected `true`; the handler-failure test expected a retryable frame).
- `classifyClose` reconnects on `INCOMPATIBLE_VERSION`: `packages/shared-client/src/close-codes.test.ts`
  failed the incompatible-version test (`offline` instead of `closed`).
- Removing the one-reauthentication cap (`if (false)` in `reauthenticate`): the second-
  `UNAUTHENTICATED` test failed with `offline` instead of `closed`.

## Checks

```text
VITEST_MAX_WORKERS=3 npm run check
Test Files  121 passed (121)
     Tests  1370 passed (1370)
```

Format, lint (zero warnings, no suppressions) and every workspace typecheck also passed in that
run. An earlier full run failed only Codex's in-progress `apps/server/src/order-key.test.ts`; after
Codex finished, that file passed 8/8 and the full check above was green.

Browser suites:

```text
npm run e2e:shared -w apps/demo
31 passed (1.6m)

npm run e2e -w apps/demo (temp config, port 4297)
187 passed (2.0m)
```

Ports 4173 and 4174 were occupied. The shared suite uses free ports; the default suite ran through
a temporary Playwright config on port 4297 in this working tree, and the temp config and output
were deleted. No screenshots: no user-visible state changed. Physical devices were not verified;
the browser runs are Chromium desktop and phone viewports.

## Disposition

`docs/reviews/DISPOSITION.md` OC-04 now records the defaults, close codes and client actions
(R-26). The "Parked with the backend" bullet for OC-04 is removed. The ack-before-commit worked
examples remain open, so the row stays `partly`. Codex's order-key parked bullet was not touched.

## Parallel work

TASK-103's `apps/server/src/submit.ts`, `recovery.ts`, `undo.ts`, `order-key.ts`,
`order-key.test.ts`, `authority-rules.ts`, task file and report were left alone. They appear in
`git status` from Codex's work, not this task.
