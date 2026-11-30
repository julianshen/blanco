# TASK-51: server submit pipeline (S2)

## Result

Implemented the S2 submit pipeline in `apps/server`: the trusted rule set, durable commits with
receipts, tombstones, audit and outbox, server-side rule revalidation, ordered ack/commit
broadcast, welcome/catch-up, and the pinned S2 capabilities. The scoped server suite passes 38
tests and `npm run check` passes. Two integration gaps block the required real-adapter browser/Node
end-to-end test; they are recorded under contract problems rather than worked around.

## Files

- `apps/server/package.json` — eight `@blanco/plugin-*/rules` dependencies; lockfile through
  `npm install`.
- `apps/server/src/rules.ts` — core plus the eight plugins' `./rules` exports.
- `apps/server/src/capabilities.ts` — the S2 capability set.
- `apps/server/src/submit.ts` — room locks, projection, receipts, revalidation, commit/ack/reject.
- `apps/server/src/storage.ts` — receipts, commit atomic write, commit/private-state replay.
- `apps/server/src/ws.ts` — welcome, catch-up, ordered per-socket handling, submit dispatch.
- `apps/server/src/server.ts` — rule set and submit-service wiring, injected submit hooks.
- `apps/server/src/http.ts` — S2 capabilities in the board response.
- `apps/server/src/test-support.ts`, `submit.test.ts`, `server.test.ts`, `regressions.test.ts`.
- `docs/tasks/reports/TASK-51-opencode.md`.

## Behaviour

- **Rule set.** `createServerRuleSet` builds `coreShapes`/`coreRules` plus all eight plugins'
  shapes and rules. Kanban is registered with `hardWip: true` so a raw `field.set` that overfills
  a column is a `RULE_VIOLATION`, not a client-side warning. The plugin UI is never imported.
- **Submit order.** Authorize live membership and role; then under a per-board lock recheck
  authorization and the receipt, check `boardId`, `epoch`, `baseSeq`, and `dependsOn`, load the
  room projection from commits on first use, and run `runTransaction` on a copy.
- **Receipts.** The digest is a stable SHA-256 of the submitted `txn`. A same-actor, same-digest
  retry replays the stored ack or non-retryable reject; a different digest or actor returns
  `ID_REUSE`. Retryable failures are not stored. A rejected transaction stores an
  `accepted=false` receipt so a retry gets the same result.
- **Commit durability.** One storage transaction writes the commit, receipt, tombstones, private
  state, audit event, outbox row and the `head` update. Only after it returns: update the
  projection, broadcast `commit`, then send `ack`. A storage failure returns a retryable
  `UNAVAILABLE` and leaves the projection, head and receipts unchanged.
- **Ordering and replay.** Two editors' submissions serialize on the board lock; every socket sees
  commit sequences `1, 2, ...`. Hello sends `welcome` with the S2 capabilities, then commits after
  `since`, then `ready`. The projection and tombstones replay from the database on restart.
- **Text.** `text.replaceIf` is handled as a normal op. `text.edit` reaches no text engine and is
  rejected non-retryably (`VALIDATION`); `richTextMerge` is not advertised.
- **Capabilities.** `SERVER_CAPABILITIES` is `["offlineQueue"]`, pinned in welcome and the HTTP
  board tests.

## Tests

| Test                                | Covers                                                                               |
| ----------------------------------- | ------------------------------------------------------------------------------------ |
| same submit twice sequential        | one commit, one receipt, identical ack replay.                                       |
| concurrent retry with the lock held | loser waits, replays the winner's ack.                                               |
| different digest / another actor    | `ID_REUSE`, one commit.                                                              |
| non-retryable reject replay         | same reject; different digest `ID_REUSE`; receipt `accepted=false`.                  |
| non-member / viewer                 | `PERMISSION_DENIED` before any effect.                                               |
| baseSeq ahead / wrong epoch         | `CONFLICT` / `STALE_EPOCH`, no commit.                                               |
| kanban raw field overfill           | `RULE_VIOLATION`, no commit.                                                         |
| commit held at the boundary         | no frame until release; then commit then ack.                                        |
| failed storage commit               | retryable `UNAVAILABLE`; head, commits and receipts unchanged; later retry succeeds. |
| two editors ordering                | both sockets see commit seq `[1, 2]`.                                                |
| tombstoned object                   | resurrection is rejected `DELETED`.                                                  |
| unknown plugin data                 | an unknown text key survives commit, restart and catch-up replay byte for byte.      |
| restart retry                       | the original txn id replays its ack after restart; one commit.                       |
| 101 operations                      | the frame is refused with `VALIDATION`; no commit.                                   |
| `text.edit`                         | non-retryable rejection; no commit.                                                  |
| welcome capabilities                | exactly `["offlineQueue"]`.                                                          |

## Commands

| Command                                   | Result                                    |
| ----------------------------------------- | ----------------------------------------- |
| `npx vitest run apps/server/src`          | 3 files, 38 tests passed                  |
| `npm run typecheck -w @blanco/server`     | exit 0                                    |
| `npx eslint apps/server --max-warnings 0` | exit 0                                    |
| `npx prettier --check apps/server`        | all matched files use Prettier code style |
| `npm run check`                           | exit 0; 93 files, 1,066 tests passed      |

### Conformance mutations

Each ran in a scratch copy outside the repository and was restored afterward.

| Rule                               | Mutation                                                              | Result                                                                                                         |
| ---------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Hard rule 8 (durability)           | Send a fabricated `ack` before awaiting the submit service.           | **Killed** by `does not acknowledge or broadcast until the database commit is released`.                       |
| Hard rule 9 (one effect per id)    | Replace the receipt replay with a synthetic `ID_REUSE` reject.        | **Killed** by `the same submit twice commits once and replays the ack`.                                        |
| Hard rule 10 (server revalidation) | Allow viewer membership and force `role: "editor"` into the pipeline. | **Killed** by `rejects non-members and viewers before any effect` (times out waiting for the expected reject). |

## Contract problems

### TASK51-CP-01 — The server boundary cannot import `@blanco/shared-client` for the required e2e test

The brief requires one end-to-end test with the real `@blanco/shared-client` adapter, but the
`@blanco/server` boundary allowlist is `model`, `geometry`, `rules` and plugin `./rules`. A test
under `apps/server` importing `@blanco/shared-client` is rejected by `blanco/boundaries`. The e2e
was written and run only in the scratch copy. A boundary entry or a test-only exemption is needed
before it can be committed in the required location.

### TASK51-CP-02 — The shared adapter needs a baseline reset that S2 excludes

In the scratch e2e, the server sends `welcome` and `ready` on the first `hello`, but the shared
adapter stays in `status.kind === "opening"`. Its `welcome` handler sets `observedEpoch` but not
its own `epoch`; `drain` returns while `epoch !== observedEpoch`. Only the checkpoint `reset` path
sets `epoch` (`packages/shared-client/src/shared-adapter.ts` around line 1,094). The in-memory
authority hides this because it sends a baseline `reset` on the first open. S2 explicitly excludes
checkpoints and reset, so the required e2e cannot pass without either a minimal baseline
reset/state route in scope or a shared-client change to set the epoch from `welcome`.

## Not verified

- Physical devices, real TLS/WSS, browser CORS and later server phases (checkpoints, restore, undo,
  presence relay, assets).
- The shared-adapter e2e and its offline/lost-ack scenario, for the two contract reasons above.
- Multi-process unique-key races; S2 uses one process and one in-process board lock.
