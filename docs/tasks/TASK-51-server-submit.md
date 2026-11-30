# TASK-51: server submit pipeline (S2 of `docs/tasks/PLAN-server.md`)

Starts after TASK-49 is committed. Write directories: `apps/server/` only, plus adding the eight
plugins' `./rules` exports to `apps/server/package.json` dependencies (the boundary policy allows
`@blanco/plugin-*/rules` for the server and nothing else of a plugin). Do not edit other
workspaces, `contracts-draft/` or `tools/eslint/policy.js`; report gaps as contract problems.
Never check out, restore or stash any file.

Read: `docs/specs/sync-and-server.md` "Submission", "Conflicts", "WebSocket frames" and
"Reference limits"; `docs/specs/revisions.md` R-18 items 1 and 2, R-19 (for what S2 must not do
yet), R-22; `contracts-draft/storage.sql` (`commits`, `receipts`, `tombstones`, `outbox`,
`audit_events`); `contracts-draft/schemas/client-frame.schema.json` and `server-frame.schema.json`
(`submit`, `commit`, `ack`, `reject`); `packages/rules/src/pipeline.ts` `runTransaction` and
`createRuleSet`; each `plugins/*/src/rules/index.ts`; `packages/shared-client/src/testing/authority.ts`
(the in-memory reference behaviour the shared client is already tested against: match it, do not
import it); `docs/specs/conformance.md` the server rows of rules 8, 9 and 10. CLAUDE.md hard rules
1, 8, 9, 10, 11.

## Behaviour

- **Rule set:** built once at startup from `@blanco/rules` and every plugin's `./rules` export,
  the same shapes and rules the demo registers. Never import plugin UI or `@blanco/editor`.
- **Order per `submit` (arch p14, R-18 item 1):** validate the frame against the schema and
  limits (100 ops, 512 KiB); authorize the live membership and role; look up the receipt by
  `(boardId, txnId)`; then under the room lock recheck authorization and the receipt, read epoch,
  head and state, check `epoch`, `baseSeq` (never ahead of head) and `dependsOn`, and run
  `runTransaction` on a copy. A viewer or commenter is refused even if the client skipped its
  own checks (hard rule 10).
- **Receipts (hard rule 9):** same actor and same normalized payload digest returns the original
  result, `ack` or `reject`, without a second effect; same id with different content or another
  actor returns `ID_REUSE`. A unique-key race rolls the loser back and replays the winner's
  receipt. A retryable failure is never stored as a permanent rejection.
- **Commit (hard rule 8):** assign `head + 1` and write the commit, receipt, tombstones, audit
  event and outbox row in one database transaction. Only after it commits: update the in-memory
  projection, send `ack` to the submitter and broadcast `commit` (normalized ops, `actor`) to every
  socket in the room in sequence order. A database failure sends `reject` with a retryable
  problem and changes nothing.
- **Projection:** the room's scene is loaded from the latest commits on first use and survives
  restart by replay from the database. Unknown plugin data passes through untouched (hard rule 11).
- **Text:** `text.replaceIf` is handled like any other op. `text.edit` (Yjs) is S4: reject it
  with a non-retryable problem and do not advertise `richTextMerge`.
- **Capabilities:** advertise exactly what S2 implements, pinned in a test.
- **Not in S2:** checkpoints, epoch change, restore, undo, presence relay, assets.

## Tests

Vitest under `apps/server/src`, fresh in-memory PGlite each, real WebSocket clients:

- Deduplication: the same `submit` twice (sequential, concurrent with the lock held, and after a
  server restart) gives one commit, one receipt and the same `ack`; different content with the
  same id gives `ID_REUSE`; another actor's id gives `ID_REUSE`.
- Durability: hold the database commit at its boundary; no `ack` and no `commit` broadcast reach
  any socket until it is released; a failed write sends a retryable `reject` and leaves head,
  receipts and projection unchanged.
- Revalidation: wire frames sent directly (bypassing the client) as a viewer, a commenter, with a
  `field.set` that breaks a kanban domain rule, with `baseSeq` ahead of head, with a wrong epoch,
  and with 101 ops are each rejected with the named problem, and nothing is committed.
- Ordering: two editors submit concurrently; both rooms see the same contiguous sequence; a
  deleted object cannot be resurrected by a later update (C-05).
- Unknown plugin data round-trips through commit and replay byte for byte.
- One end-to-end test: the real `@blanco/shared-client` adapter (in Node, with `ws`) submits,
  goes offline, retries the same txnId after reconnect, and settles once.

## Report

`docs/tasks/reports/TASK-51-<agent>.md`, Prettier-formatted, with `npm run check` output and the
contract problems found. State which conformance rows (rules 8, 9, 10 server) the new tests cover,
with one mutation per row run in a copy outside the repo.

## Contract rulings (TASK51-CP-01, CP-02)

The end-to-end test with the real shared-client adapter moves to S5 (from `apps/demo`), after S3
serves `reset` and board state to a fresh client. See `PLAN-server.md` "Sequencing notes".

## Verification rulings (TASK51-01 to 07)

Codex's verification failed S2 (`docs/tasks/reports/TASK-51-verify-codex.md`). Codex fixes all
seven; OpenCode re-verifies.

- **01:** every `reject` carries the submitted `txn.id` as `txnId`; the request id stays in the
  problem only.
- **02:** a wrong epoch, a `baseSeq` ahead of head, and a missing or rejected dependency are
  permanent for that id: persist them through the receipt helper and replay the stored frame on
  retry. A changed body under that id gets `ID_REUSE`. Authorization still runs before the receipt
  lookup.
- **03:** a uniqueness conflict on `commits` or `receipts` rolls back, re-reads the receipt and
  applies the actor and digest comparison; a sequence conflict without a receipt stays retryable.
- **04:** catch-up and live delivery share one sequence boundary: no gap, no duplicate, no commit
  before `welcome` or after `ready` out of order, for both of Codex's schedules.
- **05:** the actor-isolation test sends the identical body from another actor.
- **06:** no test-only callbacks in production handlers, including S1's gateway hook: use a
  test-side `StoragePort` decorator, a PGlite boundary spy, or a test transport stub.
- **07:** the unknown-plugin test uses a committed node of an uninstalled type with opaque props
  and text, survives an unrelated commit and a restart, and compares the canonical scene.
