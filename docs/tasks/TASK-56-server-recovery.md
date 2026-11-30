# TASK-56: server restart, reconnect, checkpoints and restore (S3 of `docs/tasks/PLAN-server.md`)

Starts on top of TASK-51 (S2). Write directories: `apps/server/` only. Do not edit other workspaces,
`contracts-draft/` or `tools/eslint/policy.js`; report gaps as contract problems. Never check out,
restore or stash any file. No test-only callbacks in production handlers: use test-side storage
decorators, PGlite boundary spies or transport stubs (TASK51-06).

Read: `docs/tasks/PLAN-server.md` (phases and "Sequencing notes": S3 must serve a fresh client);
`docs/specs/sync-and-server.md` "Session states", "Submission", "Storage" (checkpoints every 500
commits or 5 MiB, verify snapshot plus tail replay gives an equal digest before compacting, named
restore steps) and "WebSocket frames" (`welcome`, `reset`, `ready`); `docs/specs/revisions.md`
R-18 items 2 to 5 and R-19; `contracts-draft/storage.sql` (`checkpoints`, `versions`,
`tombstones`); `contracts-draft/openapi.json` `GET /boards/{boardId}/state`, the versions routes and
`restoreVersion`, with `contracts-draft/schemas/checkpoint.schema.json` and `http.schema.json`;
`packages/shared-client/src/shared-adapter.ts` (how the client handles `welcome`, `reset`, `ready`
and checkpoint installs) and `packages/shared-client/src/testing/authority.ts` (reference
behaviour to match, not import); acceptance B-04 and A-03. CLAUDE.md hard rules 1, 8, 9, 10, 11.

## Behaviour

- **Handshake:** `hello` with `epoch=0, since=0`, or with an epoch other than the room's, gets
  `reset` pointing at an authorized same-origin `state` URL, then the tail after that checkpoint,
  then `ready`. A matching epoch with `since` inside the retained tail gets the missing commits
  and `ready`. Watermarks compare `(epoch, seq)` (R-18 item 2). Catch-up and live delivery keep
  the single sequence boundary from TASK51-04.
- **State:** `GET /boards/{boardId}/state` returns a checkpoint frozen at an epoch and seq, schema
  valid, authorized for the caller, never including private rule state (`plugin_private_state`).
- **Checkpoints:** written every 500 commits or 5 MiB of ops; before one replaces older tail
  reads, verify checkpoint plus tail replay equals the live projection's canonical digest.
  Receipts, tombstones and deduplication data survive (hard rule 9).
- **Restart (B-04):** a restart rebuilds the projection from the latest checkpoint plus tail and
  serves the same state, receipts and sequence.
- **Restore:** create and list versions (pin a checkpoint) and `restoreVersion` with
  `expectedEpoch` and `expectedSeq`: lock the head, check them, create a private checkpoint at
  `seq=0` in a new epoch, keep the pre-restore version, send `reset` to connected clients. Old
  epoch submits are rejected `STALE_EPOCH` and stored permanently (TASK51-02), never applied.
- **Undo (R-19):** `history.undo` and `history.redo` as the client sends them: the server
  computes the eligible subset (the target transaction is still the last writer of each field),
  runs authorization and `validateFinal`, skips what would break a rule with that reason, keeps
  indivisible groups (`pose`, `parentId` with `order`) together, and commits as one transaction.
- **Capabilities:** advertise exactly what S3 implements, pinned in a test.

## Tests

Vitest under `apps/server/src`, real PGlite and real WebSocket clients:

- fresh client handshake gets `reset`, a schema-valid state and `ready`; stale-epoch client the
  same; incremental reconnect gets exactly the missing commits, for both TASK51-04 schedules;
- checkpoint at the threshold, digest verified, restart from checkpoint plus tail equal to before,
  receipts and tombstones still deduplicate and block resurrection after compaction;
- restore with right and wrong `expectedEpoch`/`expectedSeq`; connected clients get `reset`; an
  old-epoch submit is rejected and replays its stored rejection;
- undo: last-writer rule, a WIP-limit skip with its reason, indivisible groups, one transaction,
  undo by another actor refused;
- state never contains private rule state; access checks on state and versions per role.
- One end-to-end run in Node: the real `@blanco/shared-client` adapter cannot be imported by
  server tests (TASK51-CP-01), so leave that to S5 and state it in the report.

## Report

`docs/tasks/reports/TASK-56-<agent>.md`, Prettier-formatted, with `npm run check` output, one
mutation per guarantee in a copy outside the repo, and contract problems found.

## Contract rulings (TASK56-CP-01 to CP-05)

- **CP-01, CP-05:** the server-local `checkpoint_documents` table, `commits.restored` and
  `history_links` are accepted as server-internal extensions of the demo database (R-22). They are
  not part of the client contract.
- **CP-02:** the versions bodies stay server-local `[draft]` interfaces until a client needs them;
  drafting them belongs with OD2-05.
- **CP-03:** `epoch` and `seq` are now declared query parameters of `getState` (operation table
  and generated `openapi.json`).
- **CP-04:** undo targets the original transaction and redo the undo or the original with a stored
  history link, as implemented `[draft]`. Undo of private rule writes (a Workshop vote budget) is
  open and listed in `docs/reviews/DISPOSITION.md`.
