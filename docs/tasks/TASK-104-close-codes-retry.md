# TASK-104: WebSocket close codes and default retryability (OC-04, arch p17, p18)

DISPOSITION "Parked with the backend" lists the shared WebSocket close-code and default
retryability contract (OC-04, `docs/reviews/opencode.md`). Today:

- `apps/server/src/ws.ts` sends an `error` frame and closes with `1008` and the problem code as
  the reason (`closeWithProblem`), closes with `1008, "Access removed"` when a member is
  removed, and `1001` on shutdown.
- `Problem.retryable` is set per problem by whoever builds it; there is no per-code default.
- `packages/shared-client/src/websocket.ts` treats every close the same way.

## Work

1. Audit: list every place the server closes a room socket (code, reason, frame sent first) and
   every place the client reacts to a close or an `error` frame, and what it does next
   (reconnect, stop, read-only, sign-in). Put the table in your report.
2. Write the contract into `docs/specs/sync-and-server.md` as a `[draft]` section and add a
   revision entry `R-26 Close codes and retryability` (status `proposed`) to
   `docs/specs/revisions.md`:
   - which close codes the server uses and what each means;
   - for every `PROBLEM_CODES` entry: HTTP status (already recorded), default `retryable`, and
     what a client does on it over the socket (reconnect with backoff, stop and show, go
     read-only, re-authenticate);
   - when an explicit `retryable` on a problem overrides the default.
     Base it on what the code does today wherever that is consistent; where the server and client
     disagree, pick one, say why, and fix the side that is wrong.
3. Put the per-code defaults in one place both sides can import: a named constant next to
   `PROBLEM_CODES` in `packages/model/src/wire.ts`. Server problem builders use it unless they
   pass an explicit value. The client acts on it.
4. DISPOSITION: close or narrow the OC-04 bullet with evidence.

Write: `packages/model/src/wire.ts` (the defaults constant only), `apps/server/src/ws.ts` and the
server's problem builder, `packages/shared-client/src` (new tests named
`close-codes*.test.ts`), `apps/demo/src` only if the shown state must change,
`docs/specs/sync-and-server.md`, `docs/specs/revisions.md`, `contracts-draft` if a schema or the
OpenAPI document carries the defaults, and the OC-04 bullet in `docs/reviews/DISPOSITION.md`
(Codex edits the order-key bullet in TASK-103; change only yours). Do not touch
`apps/server/src/submit.ts` or order-key code. Never check out, restore or stash any file.

## Tests (cite OC-04)

- Every `PROBLEM_CODES` entry has a default (a test fails when a code is added without one).
- Server: each close path sends the documented code and reason, and the `error` frame's
  `retryable` matches the default unless explicitly overridden.
- Client: for each close class (retryable, auth, permission removed, incompatible version,
  shutdown) the session takes the documented next step.
- Mutations: flip one default; make the client reconnect after `INCOMPATIBLE_VERSION`. Each must
  fail a test.

`VITEST_MAX_WORKERS=3 npm run check`, the shared suite and the default suite. Ports 4173 and
4174 are busy: run browser suites in a disposable copy on other ports and say so. If the shown
state changes, desktop and phone screenshots; physical devices not verified.

## Report

`docs/tasks/reports/TASK-104-opencode.md`, Prettier-formatted: the audit table, the contract,
tests, mutation results, checks.
