# TASK-70 verification

**Verdict — changes required.** The unmodified snapshot passed all 1,221 Vitest tests and all 17 shared-server Playwright tests. Each requested regression failed independently under mutation. The server still violates hard rule 1 and field isolation, mishandles asset metadata on digest reuse, and lacks the specified presence queue behavior. The Playwright cases leave three browser acceptance gaps.

I verified the working tree at `0451190`, including OpenCode's modified and untracked files, against the [brief](../TASK-70-server-text-presence-assets.md) and the [OpenCode report](TASK-70-opencode.md). I copied the working tree and its installed dependencies to a temporary directory with `rsync -a`, excluding `.git`, `.data`, and previous test output. I ran the baseline there with Node 26.13.1, npm 11.20.0 and Yjs 13.6.33. I tested one mutation at a time in a second temporary copy and reset each file to the copied baseline before the next run. The review report is the sole repository write.

## Behaviour

| Requirement                                                                                                                                                                                         | Verification                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Text — isolate the update, reject a different field or deleted node, commit atomically, broadcast normalized data, checkpoint, restart and catch up, advertise `richTextMerge`                      | The submit service constructs a transaction-local engine, writes normalized operations with the durable commit, and publishes after the write. It installs the new engine state only after a successful commit. Replay hydrates the per-address checkpoint data and reapplies logged operations. Tests cover foreign-root and deleted-node rejection, viewer denial, the checkpoint and a later log-tail edit after restart. Field address collisions and non-text content in a field document prevent full verification. [Engine](../../../apps/server/src/text-engine.ts#L135), [submit](../../../apps/server/src/submit.ts#L595), [recovery](../../../apps/server/src/submit.ts#L308), [capabilities](../../../apps/server/src/capabilities.ts#L4)                                                 |
| Presence — relay to other room sockets, add identity, limit size and rate, drop obsolete values first, emit null on disconnect and expiry, preserve seq and version, advertise `presence`           | Live relay and removal use the board's room and carry the server-assigned actor and session ID. The handler enforces 4 KiB and 15 non-null values per rolling second, defaults to 30 s expiry, and leaves the commit and version paths untouched. The tests verify identity, room scope, the limits, both kinds of null and an unchanged head. The rate and slow-client delivery paths miss the obsolete-value rule. [WebSocket handler](../../../apps/server/src/ws.ts#L290), [removal](../../../apps/server/src/ws.ts#L119), [config](../../../apps/server/src/config.ts#L48), [capabilities](../../../apps/server/src/capabilities.ts#L4)                                                                                                                                                          |
| Assets — reserve with 201, room- and role-scoped digest-checked PUT and safe retry, fresh role on GET, configurable files, pending until verified, other writes survive outages, advertise `assets` | Routes resolve the board and membership, require editor for reserve and PUT, and check the current membership and image export policy on GET. New uploads verify the digest and byte count, write to the configured `ASSET_DIR`, and then mark ready. The same verified PUT returns 204 on retry. The outage test shows retryable 503, a pending reservation, and later structural and text commits. Digest reuse can skip validation of the new reservation's metadata. The server advertises the contract capability name `assets`; the shared client declines it. [Routes](../../../apps/server/src/http.ts#L1278), [store](../../../apps/server/src/assets.ts), [capabilities](../../../apps/server/src/capabilities.ts#L4), [client](../../../packages/shared-client/src/shared-adapter.ts#L222) |

### Findings

1. **High — the server persists non-text Yjs state.** `foreignRoot` checks names and the engine creates the local `Y.Text` before applying remote structs. A Yjs map update using the accepted root name passed through the real WebSocket submit path, received `ack`, and its object was recovered from a pinned checkpoint. The canonical scene remains in ordered transactions, with tombstones held separately. The stronger hard rule 1 and R-12 requirement that each Yjs document contain only its single text field fails. [Engine](../../../apps/server/src/text-engine.ts#L81), [integration](../../../apps/server/src/text-engine.ts#L177), [checkpoint](../../../apps/server/src/recovery.ts#L46)
2. **High — distinct field addresses can share one Yjs document.** The colon-delimited key conflates `{nodeId: "a:b", field: "c"}` and `{nodeId: "a", field: "b:c"}`. Both addresses are permitted by the draft schema. Both edits returned success in a scratch engine test, and the stored map held one document where two were expected. This can replace one address's checkpoint history and mix CRDT histories. [Field key](../../../apps/server/src/text-engine.ts#L39), [address schema](../../../contracts-draft/schemas/model.schema.json#L65), [segment schema](../../../contracts-draft/schemas/model.schema.json#L845)
3. **Medium — presence favors the first values in a burst and queues stale frames for slow sockets.** The 16th non-null value is discarded immediately, leaving peers with the 15th. The current test expects 15 frames and only checks a fresh value after the window resets. There is no latest-value coalescing or slow-receiver backpressure check at the send boundary. Sender-explicit null also bypasses the rate window. Server-generated expiry and disconnect nulls worked. [Send boundary](../../../apps/server/src/ws.ts#L60), [rate window](../../../apps/server/src/ws.ts#L313), [limit test](../../../apps/server/src/presence.test.ts#L92)
4. **Medium — asset deduplication can make inconsistent reservations ready.** Storage looks up a room-local ready asset using the digest alone, then uses the new request's media type and size with the existing object's bytes and dimensions. After uploading a PNG, a new reservation for the same digest with JPEG and a different length returned 201 and `ready`. GET returned 200 with `image/jpeg` and the original PNG bytes. The existing duplicate test supplies matching metadata. [Storage](../../../apps/server/src/storage.ts#L1336), [GET](../../../apps/server/src/http.ts#L1466), [duplicate test](../../../apps/server/src/assets.test.ts#L253)

### Production handlers

No test-only callbacks, test-mode branches, or fault-injection hooks were found in the HTTP, WebSocket, submit, text, or asset handlers. Clock, storage, and asset-store dependencies have normal production defaults. Test fault behavior sits in test fixtures. The pre-existing `roomSize` diagnostic accessor is exposed on the running server and gateway, outside request and frame handling. The existing `TASK51-06` source guard passed as part of Vitest. [Server setup](../../../apps/server/src/server.ts#L70), [gateway accessor](../../../apps/server/src/ws.ts#L399), [source guard](../../../apps/server/src/submit.test.ts#L861)

## Brief test coverage

| Brief case                                                                           | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vitest — two editors converge in one field                                           | The server test sends Ian's edit, merges its broadcast into Yuki's document, then sends Yuki's edit. Both replicas and the checkpoint reach the same result. A scratch engine test independently produced two same-baseline deltas, applied them in both orders and verified convergence. The existing socket test exercises sequential editing. [Text test](../../../apps/server/src/text.test.ts#L175)                                                                                                                                                       |
| Vitest — another field or deleted node is rejected                                   | The shipped test rejects another named root with `VALIDATION` and a deleted node with `DELETED`, with no additional commits. The two field-confinement findings above remain uncovered. [Rejection test](../../../apps/server/src/text.test.ts#L330)                                                                                                                                                                                                                                                                                                           |
| Vitest — checkpoint and restart preserve text                                        | The test loads a seq-2 checkpoint, receives a seq-3 commit through catch-up, then commits at seq 4 and decodes the updated field document after restart. [Restart test](../../../apps/server/src/text.test.ts#L429)                                                                                                                                                                                                                                                                                                                                            |
| Vitest — viewer text edit is refused                                                 | The test submits `text.edit` as a viewer and asserts the permission rejection. [Viewer test](../../../apps/server/src/text.test.ts#L396)                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Vitest — presence room scope, limits, null on disconnect and expiry, no seq change   | All three cases passed. They check an outsider receives no relay, the actor and session are attached, size and non-null rate are enforced, both nulls carry the expected session, and the head stays at zero. No assertion exercises outbound coalescing or a slow socket. [Presence tests](../../../apps/server/src/presence.test.ts#L56)                                                                                                                                                                                                                     |
| Vitest — asset reserve, upload, mismatch, retry, cross-room and removed-member reads | The test checks 201, pending and ready, same-length wrong-digest rejection, repeat PUT returning 204, byte equality for members, 404 in another room and 404 after removal. The outage case uses `text.replaceIf` and `node.add` after the failed upload. The viewer-denial test exercises reservation, and the cross-room test exercises GET. [Asset tests](../../../apps/server/src/assets.test.ts#L173)                                                                                                                                                     |
| Playwright — two browsers type concurrently and converge in the sticky title         | **Unmet.** The test explicitly waits for Yuki to see Ian's result before editing with Yuki. It asserts outgoing `submit.txn.ops` includes `text.replaceIf` and excludes `text.edit`. The browser receives a `welcome` advertising `richTextMerge`, but the client capability list and text binding only support the replacement path. [Browser test](../../../apps/demo/e2e/shared-server.test.ts#L753), [client capability list](../../../packages/shared-client/src/shared-adapter.ts#L53), [text binding](../../../packages/shared-client/src/text.ts#L130) |
| Playwright — each browser sees the other's cursor and selection                      | **Partial.** Both peer avatars are visibly asserted. The wire assertions observe Ian's selection on Yuki's socket and Yuki's cursor on Ian's socket. Neither direction asserts rendered cursors or selections, and each field is only checked in one direction. The attachment also filters each receive list by its own actor, although relay sends peer frames. [Browser test](../../../apps/demo/e2e/shared-server.test.ts#L690)                                                                                                                            |
| Playwright — an uploaded image appears for both browsers                             | **Unmet.** The test reserves, uploads, and reads the bytes with both tokens via HTTP. It creates no browser pages and checks no rendered image. The client asset port returns `UNAVAILABLE` for stage, retry and read. [Browser suite HTTP case](../../../apps/demo/e2e/shared-server.test.ts#L792), [asset port](../../../packages/shared-client/src/shared-adapter.ts#L222)                                                                                                                                                                                  |

## Commands and output

The initial sandboxed runs failed on environment restrictions. The same commands then ran to completion with approved local loopback and Chromium launch access.

```text
$ npm run check
> npm run format:check && npm run lint && npm run typecheck && npm run test
All matched files use Prettier code style!
> eslint . --max-warnings 0
> npm run typecheck --workspaces --if-present
> vitest run
Checkpoint verification failed
 Test Files  98 passed (98)
      Tests  1221 passed (1221)
   Duration  40.43s
exit 0
```

The output includes the checkpoint-verification diagnostic that recovery tests exercise. The initial sandboxed run reported `listen EPERM: operation not permitted 127.0.0.1`, 90 passing files, 8 failing files and 96 failing tests (1,125 passed).

```text
$ npm run e2e:shared -w apps/demo
> playwright test -c e2e/shared-server.config.mjs
Running 17 tests using 1 worker
✓ C-07 S4: each browser sees the other's selection, cursor and avatar
✓ C-07 S4: two browsers edit one sticky title and converge
✓ S4: an uploaded image is readable by both members and stays inside its room
17 passed (1.2m)
exit 0
```

The initial sandboxed run failed all 17 at browser launch with Chromium `MachPortRendezvousServer` registration denied and `SIGTRAP`.

### Isolated mutations

Each command used the existing test, with one production change present in the mutation copy. Room scope and sequence are listed separately so each assertion was independently reached. Each command exited 1 with exactly one failed test.

| Guarantee and mutation                                                                             | Command                                                                              | Selected output                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Field confinement — bypass the foreign-root rejection in `text-engine.ts`                          | `npm run test -- apps/server/src/text.test.ts -t 'touches another field'`            | `text.test.ts:361` expected `reject` with `VALIDATION`, received `commit` at seq 2.                                                                               |
| Room scope — relay active presence to every room in `ws.ts`                                        | `npm run test -- apps/server/src/presence.test.ts -t 'goes to room peers only'`      | `presence.test.ts:79` expected `[]`, received a `presence.set` frame in the outsider's room.                                                                      |
| Sequence — write a real empty durable commit before relaying presence in `ws.ts`                   | `npm run test -- apps/server/src/presence.test.ts -t 'goes to room peers only'`      | `presence.test.ts:81` expected head 0, received 1.                                                                                                                |
| Disconnect null — cancel the expiry timer and omit the disconnect relay in `ws.ts`                 | `npm run test -- apps/server/src/presence.test.ts -t 'disconnect and expiry'`        | `Timed out waiting for recorded frames` at the first wait for the disconnected session's null. The mutation cancels its timer so expiry cannot satisfy that wait. |
| Asset digest — remove the pending PUT digest comparison and keep the byte-count check in `http.ts` | `npm run test -- apps/server/src/assets.test.ts -t 'reserve, digest-checked upload'` | `assets.test.ts:222` expected 400 for the same-length wrong digest, received 204.                                                                                 |
| Asset read role — reuse the first board/actor authorization result in `getAsset` in `http.ts`      | `npm run test -- apps/server/src/assets.test.ts -t 'reserve, digest-checked upload'` | `assets.test.ts:251` expected 404 after removal, received 200.                                                                                                    |

### Supplemental checks on the original implementation

```text
$ npm run test -- apps/server/src/review-probe.test.ts
✓ concurrent text deltas from the same baseline converge in either order
× separate addresses retain separate stored field documents — expected 1 to be 2
× the field document rejects a non-text root with the expected name — expected true to be false
Stored root map value: { order: 'a' }
Tests  2 failed | 1 passed (3)
exit 1

$ npm run test -- apps/server/src/text.test.ts apps/server/src/assets.test.ts -t 'review:'
× a transaction cannot persist map data in a text field checkpoint
map transaction outcome ack
checkpoint map value { order: 'a' }
× a digest hit cannot make conflicting declared metadata ready
reservation 201 ... status: 'ready' ... read 200 image/jpeg 68
Tests  2 failed | 8 skipped (10)
exit 1
```

The engine probe used two plain-text updates from a common empty state and tested the two legal addresses shown above. The socket probe used the normal text-submit and pinned-checkpoint paths. The asset probe used ordinary reserve, PUT and GET against the test server. I added these probes only in scratch.

Physical devices, hardware IME, touch, and on-screen keyboards were not verified. The browser run used desktop Chromium. Both temporary copies were deleted.

## Rework (codex)

Implemented the coordinator's four server-side rulings in place. The browser acceptance gaps in
the original verification remain outside this rework.

- **V01.** After applying an update in isolation and before Yjs can garbage-collect deleted
  content, the engine checks the root and every integrated item. It accepts only string items and
  their deletion history in the field's `Y.Text` and rejects unresolved updates. The regression
  submits a map, an array, a JSON embed and a nested Yjs type through WebSocket, then checks that the
  durable log and pinned checkpoint contain none of those edits. [Engine](../../../apps/server/src/text-engine.ts#L94), [test](../../../apps/server/src/text.test.ts#L396)
- **V02.** Field documents are keyed by a serialized tuple of owner kind, owner ID, part and field.
  The wire address and the deterministic Yjs seed IDs already referenced by durable updates are
  preserved. The regression submits to the two legal colon-bearing addresses and decodes both
  checkpoint documents. [Key](../../../apps/server/src/text-engine.ts#L39), [test](../../../apps/server/src/text.test.ts#L449)
- **V03.** The rolling sender window retains the newest pending frame, including explicit null.
  Each backpressured receiver retains one unsent frame per sender session. The regressions verify
  that frame 20 is delivered after the rate window, explicit null uses that same window, and a
  stalled receiver gets only the latest state after it drains. The stall is simulated through the
  WebSocket transport's buffered-byte getter in the test. [Relay](../../../apps/server/src/ws.ts#L126), [tests](../../../apps/server/src/presence.test.ts#L93)
- **V04.** Object reuse requires matching digest, size and media type in the same room. A new
  reservation with mismatched metadata stays pending, an asset ID with conflicting metadata returns
  a conflict, and an existing idempotency receipt still governs retries. The regression uploads a
  PNG and checks that independent JPEG and wrong-length reservations neither serve the PNG nor accept
  it via PUT. The original asset still serves the verified PNG bytes and media type. [Storage](../../../apps/server/src/storage.ts#L1309), [test](../../../apps/server/src/assets.test.ts#L264)

### Before implementation

Selected output from the test-first run follows. All six new cases failed against the original
handlers.

```text
$ npm run test -- apps/server/src/text.test.ts apps/server/src/presence.test.ts apps/server/src/assets.test.ts -t TASK70-V
FAIL TASK70-V01: only plain text can reach a field checkpoint
  Expected four VALIDATION rejects, received four acks at seq 2–5.
FAIL TASK70-V02: colon-bearing addresses keep separate checkpoint documents
  expected [ Array(1) ] to have a length of 2 but got 1
FAIL TASK70-V03: enforce size and rate, then relay the last of 20 values
  Timed out waiting for recorded frames
FAIL TASK70-V03: retain only the final state for explicit null
  expected 15 frames before the rate window opened, got 16
FAIL TASK70-V03: retain only the final state for stalled receiver
  expected 0 frames before drain, got 3
FAIL TASK70-V04: a digest match requires matching media type and size before reuse
  expected status pending, received ready
Test Files  3 failed (3)
     Tests  6 failed | 10 skipped (16)
exit 1
```

### After implementation

```text
$ npm run test -- apps/server/src/text.test.ts apps/server/src/presence.test.ts apps/server/src/assets.test.ts -t TASK70-V
Test Files  3 passed (3)
     Tests  6 passed | 10 skipped (16)
exit 0

$ npm run test -- apps/server/src/text.test.ts apps/server/src/presence.test.ts apps/server/src/assets.test.ts
Test Files  3 passed (3)
     Tests  16 passed (16)
exit 0

$ npm run e2e:shared -w apps/demo
> playwright test -c e2e/shared-server.config.mjs
Running 17 tests using 1 worker
17 passed (59.6s)
exit 0
```

```text
$ npm run check
> npm run format:check && npm run lint && npm run typecheck && npm run test
All matched files use Prettier code style!
> eslint . --max-warnings 0
> npm run typecheck --workspaces --if-present
> vitest run
Checkpoint verification failed
Test Files  98 passed (98)
     Tests  1226 passed (1226)
  Duration  64.01s
exit 0
```

The checkpoint diagnostic is exercised by the recovery suite. An earlier aggregate run stopped at
Prettier on the concurrently added TASK-72 report. The final run passed once that report was formatted.
Physical devices and hardware IME were not verified.

## Re-verify (coordinator)

Clean copy at `0451190` plus the TASK-70 files: `npm ci`, `npm run check` (98 files, 1226 tests),
`npm run e2e:shared` (17 passed), `npm run e2e` (178 passed), `npm run e2e:offline` (3 passed), all
exit 0. One production mutation at a time, each restored afterwards:

| Mutation                                           | Result                                    |
| -------------------------------------------------- | ----------------------------------------- |
| V01: `holdsOnlyText` always true                   | 2 failed in `text.test.ts`, including V01 |
| V02: colon-joined field key                        | V02 failed                                |
| V03: keep the first pending presence value (`??=`) | 2 V03 rate-window tests failed            |
| V03: ignore `bufferedAmount` in the outbound flush | stalled-receiver test failed              |
| V04: asset reuse ignores size and media type       | V04 failed                                |

The browser gaps (client never sends `text.edit`, shared asset port is a stub) are client work,
tracked as TASK-73 and the next task from `TASK-72-opencode.md`.
