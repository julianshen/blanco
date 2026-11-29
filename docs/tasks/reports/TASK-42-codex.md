# TASK-42 shared client phase 1

Implemented the shared session, browser WebSocket transport and deterministic fake authority. The adapter publishes confirmed state plus ordered speculative layers. A receipt reports success once its ACK and the corresponding contiguous commit or covering checkpoint are both available. Closing settles outstanding receipts with `UNAVAILABLE`.

The recovery tests reproduce lost ACKs, both ACK/commit orders, missing commits, sequence gaps, duplicate delivery, checkpoint supersession, and checkpoints containing pending work. The checkpoint tests distinguish known outcomes from receipt discovery and cover a three-transaction dependency chain. Epoch changes, final rejects and deleted targets isolate work into actor-local drafts. The draft tests verify that an old anchor becomes invalid and submitted text becomes available before the new checkpoint completes.

The seeded check drives 500 two-client schedules of submits, deliveries, drops, duplicates, reordering, disconnects and restores. After quiescence it compares both projected scenes with the authority's canonical scene and checks online status, empty pending queues, accepted effects and absence of draft resends. Separate assertions cover all ten shared adapter contract cases.

## Files

- `packages/shared-client/src/index.ts`
- `packages/shared-client/src/contracts.ts`
- `packages/shared-client/src/shared-adapter.ts`
- `packages/shared-client/src/shared-adapter.test.ts`
- `packages/shared-client/src/testing/authority.ts`
- `packages/shared-client/src/text.ts`
- `packages/shared-client/src/values.ts`
- `packages/shared-client/src/websocket.ts`
- `packages/shared-client/src/websocket.test.ts`
- `docs/tasks/reports/TASK-42-codex.md`

## Exports

- `createSharedAdapter` opens a phase 1 shared `Session` with injected authority ports, replay, settlement and drafts.
- `Connection`, `Transport` and `SharedAdapterOptions` define the host-injected transport, ticket and checkpoint ports, rules, actor, clock, randomness and ID source.
- `createWebSocketTransport` sends JSON, queues the hello until the socket opens, bounds incoming frames and closes on malformed reliable envelopes.
- Internal `bindText`, `readText` and `writtenTexts` address portable fields, maintain binding-local anchors and capture the text written by a submitted transaction.
- Internal `copy`, `ok`, `err`, `failure`, `fingerprint` and `Listeners` supply immutable values, typed client problems, canonical transaction payloads and removable subscriptions.
- Test-only `createAuthority` and `Authority` expose frozen checkpoints, receipt deduplication, fault injection and a virtual clock.

## Commands

```text
$ npx vitest run packages/shared-client
 Test Files  2 passed (2)
      Tests  38 passed (38)

$ npm run typecheck -w @blanco/shared-client
> @blanco/shared-client@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json
[exit 0]

$ npx eslint packages/shared-client --max-warnings 0
[exit 0, no output]

$ npx prettier --check packages/shared-client
Checking formatting...
All matched files use Prettier code style!

$ git diff --check -- packages/shared-client docs/tasks/reports/TASK-42-codex.md
[exit 0, no output]
```

## Guesses

- **[draft] Recovery budgets.** This phase uses a 15-second handshake and outstanding-receipt watchdog and a 1,024-frame catch-up buffer. Overflow asks for a checkpoint so a long retained prefix can be skipped. Repeated retryable failures increase the coordinator's jitter ceiling from 500 ms up to 30 seconds. The production transport budgets can settle the thresholds.
- **[draft] Checkpoint receipt discovery.** If a same-epoch checkpoint advances past the client's prior watermark, transmitted entries whose outcome is unknown wait outside the projection until their original ID resolves. Their dependent work waits in order; unrelated work can proceed. This avoids applying a change twice while discovering whether the checkpoint already includes it.
- **[draft] Phase 1 text positions.** Binding-local anchors shift across the changed span identified by a shared prefix and suffix. Positions strictly inside removed text are invalidated. An epoch change invalidates the entire old binding. The engine-specific phase can settle finer-grained anchor behaviour.
- **[draft] Unsupported confirmed operations.** If structural application cannot apply a commit, the adapter asks for a fresh checkpoint. This allows a phase 1 client to recover a portable scene when an authoritative operation needs engine or asset data unavailable in this phase.
- **[draft] HTTP boundary.** `fetchState` receives an absolute same-origin URL and an abort signal. The host's HTTP implementation is responsible for validating the HTTP response schema and enforcing the same origin on every redirect. The adapter independently checks checkpoint identity, watermark, scene digest and semantic scene validity.

## Contract problems

**TASK42-C01 resolved by commit `9f98471`.** The adapter uses the coordinator's `Draft`, `DraftPort` and optional `Session.drafts` declarations. Drafts retain submitted ops, affected IDs, rejection reason and submitted field text for the session's actor. No further session or model declaration was required.

## Not verified

The authority and WebSocket tests use in-memory doubles. A production authority, browser networking and HTTP redirect handling were outside the verification run. The tests exercise phase 1 conditional replacement and in-memory recovery. Engine-specific text merge, page-reload durability and shared private resources are later phases.
