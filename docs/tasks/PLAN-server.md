# Plan: demo-grade reference server (`apps/server`)

Status: accepted by the owner, 2026-11-30. Scope is R-22: demo-grade, so scaling, migrations,
backup, quotas and observability beyond logs and `/health` are out. The "Not relaxed" list in
R-22 is in: wire frames and problems, one effect per `(boardId, txnId)`, server revalidation of
every operation and domain rule, authorization and room isolation (B-02, A-05), durable "Synced"
(B-03), restart and reconnect (B-04, A-03), R-18, R-19, the T-03 and T-06 contract suites, and
B-01 and B-05 (startup instructions, health, demo identities, role links, reset).

## Why now

`packages/shared-client` passes against an in-memory authority in the same page only. The
conformance checklist (`docs/specs/conformance.md`) marks the server halves of hard rules 1, 8, 9
and 10 uncovered, and they cannot be covered without a server.

## Shape

- One Node.js process. One room lock per board, held in process (R-22). HTTP and WebSocket on one
  port.
- A storage port inside `apps/server` with one implementation (the database choice below), so
  tests and the demo run the same code. The schema is `contracts-draft/storage.sql`; recreating
  the database is an explicit reset, never something a restart does.
- An asset store port. Demo implementation on the local filesystem; S3-compatible later if wanted.
- Validation with the draft JSON Schemas (`contracts-draft/schemas`, Ajv 8 as in OD-08), then
  `@blanco/rules` and each plugin's `./rules` export, exactly as the boundary policy allows.
- Outbox delivery runs in the same process for the demo; `apps/worker` stays empty until needed.

## Phases (one task each, test-first, each verified by a non-author)

| Phase | Delivers                                                                                                                                                                           | Closes                                   |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| S1    | Skeleton: `/health`, demo identities and role links, short-lived tickets, WS `hello`/`ready`, schema applied on first start, room isolation                                        | B-01, B-05 (part), A-05                  |
| S2    | Submit pipeline: frame validation, receipts with payload digest, rule revalidation, commit then `ack` only after the database commit, broadcast, `reject` with problems            | Hard rules 8, 9, 10 (server), B-02, B-03 |
| S3    | Restart and reconnect: catch-up by `seq`, checkpoints every 500 commits or 5 MiB, epoch change and named restore with `reset` (R-18), rule-checked undo (R-19)                     | B-04, A-03, R-18, R-19                   |
| S4    | Text fields (one Yjs document per named field only, hard rule 1), presence relay with the 4 KiB limit, assets on the filesystem                                                    | Hard rule 1 (server), C-07 end to end    |
| S5    | Demo wiring: the demo can open a shared board against the server by URL, two-browser and two-device instructions, the shared-client Playwright suite rerun against the real server | B-01, T-03, T-06                         |

The HTTP bodies for invites, members, threads, versions and activity (OD2-05) are still undrafted;
S1 to S5 need only tickets and restore, and the rest is drafted when a phase needs it.

## Decisions (owner, 2026-11-30)

1. HTTP and WebSocket: `node:http` with `ws`. Routing is hand-written; frames are validated with
   Ajv 8 against the draft schemas (OD-08).
2. Database: PGlite embedded in the server process, behind the storage port. Tests use the same
   engine. A real PostgreSQL can be added later behind the same port; it is not in scope now.
3. Devices: S5 is done on desktop browsers. Physical device, IME and touch checks are listed as
   not verified.

## Sequencing notes

- TASK51-CP-01 and CP-02 (2026-11-30): the real `@blanco/shared-client` adapter cannot run against
  S2. Server tests may not import the client (boundary policy, unchanged), and a fresh client only
  learns its epoch from the checkpoint `reset` path, which is S3. S3 therefore serves `reset` and
  the board state to a client that says `hello` with `epoch=0, since=0`, and S5 runs the
  shared-client suite against the real server from `apps/demo`. S2 is proven with wire-frame tests.

## After S5 (TASK-65 findings, 2026-11-30)

- TASK65-01: role links need invites and member routes. Contract drafted in TASK-66, then server
  routes and the demo's role-link and QR flow.
- TASK65-02: the server must answer browser preflight and send CORS headers for
  `ALLOWED_ORIGINS`, so a frontend can point at another compatible service (B-05).
- TASK65-03: the shared session's capabilities must be what the server's `welcome` declares and the
  client implements, and a declared `history` must expose the history port.
- TASK65-04: update the TR-46 fixture to the current Kanban fields (`deadline`, `checklist`).
- S4 (text engine, presence relay, assets) remains.
