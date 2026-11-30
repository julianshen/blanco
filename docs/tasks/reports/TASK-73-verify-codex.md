# TASK-73 independent verification

**Verdict — changes required.** The reported suites pass on the isolated TASK-73 snapshot, and
the hard rule 2 and 3 guards pass. Two supported edit paths lose data or reject valid work. The
client also retains a rejected update in the field engine's private document. The shipped browser
concurrency test allows a duplicated title.

I copied committed tree `ae0d766` with `git archive HEAD`, overlaid the live TASK-73 files and
copied the installed dependencies to a temporary directory. This includes the TASK-70 server
rework from `c983539`. The overlay contains `packages/shared-client/`, `package-lock.json`, the
modified shared-server spec and the OpenCode report. TASK-74's in-flight files were outside this
baseline. Supplemental probes and mutations ran in the copy. The verification report is the
only live write for TASK-73. See the [brief](../TASK-73-shared-client-text-merge.md) and the
[OpenCode report](TASK-73-opencode.md).

## Findings

1. **High — a browser can lose its first edit to a newly introduced nonempty field.** With Ian
   already joined, I added a valid Kanban card with title `New board card` through normal server
   submit. The card creation returned `ack`. The browser's first title edit to
   `New board card plus` sent `text.edit` and received `VALIDATION`,
   “The update must contain only the addressed text.” A card that arrived through a live
   `node.add` has text in the scene and no server field document in the frame. The client's
   reconciliation seeds that field using FNV and the server uses a SHA-derived identifier. The
   resulting delta references an origin the server has never seen. The browser tests open cards
   that already have checkpoint documents. [Client seed](../../../packages/shared-client/src/text-engine.ts#L76),
   [client reconciliation](../../../packages/shared-client/src/text-engine.ts#L340),
   [server seed](../../../apps/server/src/text-engine.ts#L72)
2. **High — a rejected transmitted edit can reopen as an empty draft.** In the testing authority,
   another client first appended ` history` to `base` and confirmed it. Ian appended
   ` typed`. I held the rejection after the pending store recorded `sent: true`, closed the
   session, and reopened the same store. After rejection, the board correctly read
   `base history` and the draft had the original transaction ID. Its `Draft.texts[0].text`
   was `""`, where `base history typed` was expected. Recovery applies the pending delta to
   a newly seeded plain-text inverse. That reconstruction lacks the prior Yjs structs. The
   failed reconstruction falls through to the empty-string default. [Journal recovery](../../../packages/shared-client/src/text.ts#L23),
   [draft fallback](../../../packages/shared-client/src/text.ts#L56),
   [pending restoration](../../../packages/shared-client/src/shared-adapter.ts#L392)
3. **Medium — validating an update in place leaves rejected state in the engine.** I saved an
   encoded field containing only `before`, applied a map under the supported root name, and
   received `ok: false`. The same engine's subsequent `exportState()` was different and
   still carried the map value. The schema rejects the frame, and the engine must also preserve
   its prior document on failure. The adapter passes its confirmed engine directly to remote
   commit application and reuses a projected engine across pending replay. This probe establishes
   an internal state leak. A corrupt scene or server checkpoint was not observed.
   [Integration](../../../packages/shared-client/src/text-engine.ts#L212),
   [pending replay](../../../packages/shared-client/src/shared-adapter.ts#L713),
   [remote integration](../../../packages/shared-client/src/shared-adapter.ts#L1363)
4. **Medium — the shipped offline browser assertion accepts whole-title replacement artifacts.**
   The edits are causally concurrent. Both submitted seq 1 with Yjs base `AbrI3FAM`, and Yuki
   could not receive Ian's commit while offline. The JavaScript calls run sequentially, use
   `.fill()` for entire input values and test only that the final labels match and contain the two
   suffixes. The captured UI title was
   `TR-46\nWalking time offlineWalking time online`. The acceptance case should exercise actual
   incremental insertions and assert the title once with both insertions. My scratch browser
   case typed simultaneously with `pressSequentially` on the separated peers and verified the
   exact merged title `Walking time online offline`. The original S4 browser case remains a
   sequential protocol check. [Offline case](../../../apps/demo/e2e/shared-server.test.ts#L792),
   [input helper](../../../apps/demo/e2e/shared-server.test.ts#L238),
   [final assertion](../../../apps/demo/e2e/shared-server.test.ts#L824)

## Behaviour and tests

| Brief item                                                                                                                   | Verification                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Capability selects one `text.edit` with a base64 state vector and update. Existing fallback stays `text.replaceIf`.          | **Pass for ready sessions on supported field state.** The shipped Vitest fallback case passed. The shared-server S4 cases sent `text.edit` with `engine: "yjs-v1"`. Captured wire frames contain distinct encoded updates and a common encoded base. Newly introduced nonempty fields hit finding 1. [Binding](../../../packages/shared-client/src/text.ts#L147), [adapter](../../../packages/shared-client/src/shared-adapter.ts#L287)                                                                                                                                                                                                                                |
| Per-field injective address and plain text only. Hard rules 1, 2 and 3.                                                      | **Partial.** The colon-bearing address probe kept two histories. The extra-root, same-name map and JSON embed probes were refused on both apply and checkpoint load. The apply method still changes its private document after a failed validation, as shown in finding 3. Structural ops use the ordered scene. The public types and module-state checks passed. [Engine and key](../../../packages/shared-client/src/text-engine.ts#L36), [field storage](../../../packages/shared-client/src/text-engine.ts#L122)                                                                                                                                                   |
| Anchors are Yjs relative positions and survive concurrent edits.                                                             | **Pass for tested anchors.** The shipped anchor test moved its index from 1 to 2 after a remote insertion before it. The engine encodes a relative position and decodes it against the current document. [Anchor implementation](../../../packages/shared-client/src/text-engine.ts#L273), [anchor test](../../../packages/shared-client/src/shared-adapter.test.ts#L255)                                                                                                                                                                                                                                                                                              |
| Remote `text.edit` and checkpoint state update documents. IME input stays mounted.                                           | **Pass on the tested checkpoint and synthetic composition path.** With a real server and a focused title input containing unconfirmed `中`, Ian's remote `text.edit` updated Yuki's scene and card label. Yuki retained the exact DOM node, focus and the composed buffer `Walking time中` and sent no submit. This scratch probe fills a TASK-73 coverage gap. The checked-in S4 cases contain no composition stimulus. [React binding key](../../../packages/react/src/bound-text.ts#L32), [checkpoint installation](../../../packages/shared-client/src/shared-adapter.ts#L1279), [remote application](../../../packages/shared-client/src/shared-adapter.ts#L1363) |
| Pending operation survives reload and retransmission keeps `txnId`.                                                          | **Pass for tested replays.** The shipped case queued offline and sent after reopen for the first time. I also withheld both reply frames after the authority accepted the original send, closed and reopened against the same journal, and confirmed two deeply equal wire transactions with one authority commit. [Journal restoration](../../../packages/shared-client/src/shared-adapter.ts#L377), [shipped reload case](../../../packages/shared-client/src/shared-adapter.test.ts#L279)                                                                                                                                                                           |
| Rejected edit rebuilds from confirmed baseline and keeps draft text without inverse deletion.                                | **Partial.** The shipped reject test passed. The reject handler isolates the transaction, then replays from the confirmed scene and field documents. Neither the reject handler nor replay applies the inverse to roll back text. The inverse in `journalTexts` is used as a read-only seed. Finding 2 shows the draft can be blank after reload. [Reject handler](../../../packages/shared-client/src/shared-adapter.ts#L1160), [replay](../../../packages/shared-client/src/shared-adapter.ts#L701), [reject test](../../../packages/shared-client/src/shared-adapter.test.ts#L310)                                                                                  |
| Testing authority accepts, normalizes and broadcasts `text.edit`. Two adapters merge from the same baseline in either order. | **Implementation passes the supplemented test.** The authority's checkpoint and commit paths carry engine state and normalized ops. The shipped Vitest order cases create both anchors first, then call `flush()` between replacements, so the second delta already sees the first. Two scratch runs queued the offline adapter's edit before the online one from a nonempty shared baseline, verified equal Yjs bases, forced each acceptance order and checked both replicas for both changes. [Authority](../../../packages/shared-client/src/testing/authority.ts#L102), [shipped order test](../../../packages/shared-client/src/shared-adapter.test.ts#L223)     |
| Shared-server protocol and truly concurrent browser inserts.                                                                 | **Protocol passes, shipped insertion coverage is incomplete.** The sequential test requires `text.edit` and excludes `text.replaceIf`. The offline/online case proves causal concurrency at the same Yjs vector. Its final substring assertion accepts the duplicated-title outcome in finding 4. [Sequential test](../../../apps/demo/e2e/shared-server.test.ts#L753), [offline test](../../../apps/demo/e2e/shared-server.test.ts#L792)                                                                                                                                                                                                                              |

## Public type and module checks

The repository's `tools/types/public-types.test.js` checks the four SDK manifests. I additionally
used its `findEngineTypes` walker on both declared shared-client entries so the harder public
surface in this brief was inspected. The module-state guard exercised the workspace, including the
new client engine. The Yjs documents, anchors, pending maps, and testing authority state belong to
their instances.

```text
$ npm run test -- tools/types/public-types.test.js tools/client-state/module-state.test.js
 Test Files  2 passed (2)
      Tests  84 passed (84)
exit 0

$ node verify-types.mjs  # scratch driver using the existing tools/types walker
SDK findings: []
Shared-client entries: [ '@blanco/shared-client', '@blanco/shared-client/testing' ]
Shared-client findings: []
exit 0
```

## Mutation evidence

I changed one production behavior at a time in the copy and returned its bytes to the baseline
between runs. All 15 controls exited 1. The unit commands use
`npm run test -- <file> -t '<selector>'`. The browser commands use
`npm run e2e:shared -w apps/demo -- -g '<selector>' --reporter=line`.
Scratch probes are identified below.

| Guarantee                | Mutation and selected command target                                                                                                               | Failure observed                                                                             |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Negotiated merge         | Bypass the merge branch in `text.ts`. Vitest `shared-adapter.test.ts`, “two adapters from one baseline”.                                           | Expected two `text.edit` operations, received two `text.replaceIf`.                          |
| Fallback                 | Force-add `richTextMerge` during negotiation. Vitest `shared-adapter.test.ts`, “without richTextMerge”.                                            | The negotiated capabilities wrongly included `richTextMerge`.                                |
| Address isolation        | Rejoin key segments with colons. Scratch Vitest `verify-engine.test.ts`, “colon spellings”.                                                        | Second address returned `first` instead of `second`.                                         |
| Plain text confinement   | Bypass the integrated document check. Scratch Vitest `verify-engine.test.ts`, “same-name maps”.                                                    | Expected `VALIDATION`, received `ok: true`.                                                  |
| Public type boundary     | Re-export a Yjs document from the client root. Scratch `verify-types.mjs --adapter-only`.                                                          | `@blanco/shared-client.VerificationLeak -> Doc -> node_modules/yjs/dist/src/utils/Doc.d.ts`. |
| Module state boundary    | Add a module-scope map. Vitest `tools/client-state/module-state.test.js`, “client sources have no module-scope instance state”.                    | `verificationCache: mutable module Map`.                                                     |
| Relative anchor          | Encode a raw index byte in place of the relative position. Vitest `shared-adapter.test.ts`, “an anchor keeps its place”.                           | The binding reported “The text range is no longer available”.                                |
| Remote commit            | Remove the confirmed text-engine callback for commit application. Same anchor test.                                                                | Expected `Xab`, still read `ab`.                                                             |
| Checkpoint hydration     | Install empty field state instead of checkpoint `engineState`. Shared Playwright, “two browsers edit one sticky title”.                            | The other browser's updated card never appeared.                                             |
| IME input identity       | Include live scene text in the React input key. Scratch shared Playwright, “focused composing title”.                                              | The new DOM node was unequal to the original composing node after the real remote commit.    |
| Stable resend ID         | Change each restored transaction ID. Scratch Vitest `shared-adapter.test.ts`, “lost reply and reload resends published text txn”.                  | The resend list lacked the second byte-equivalent original transaction.                      |
| Rebuild after reject     | Omit replay after isolating the rejected transaction. Vitest `shared-adapter.test.ts`, “a rejected edit restores the baseline”.                    | Expected baseline `""`, still read speculative `typed`.                                      |
| Draft after reject       | Substitute an empty text list during isolation. Same reject test.                                                                                  | The draft lacked the captured text.                                                          |
| Testing authority        | Remove its transaction text-engine callback. Vitest `shared-adapter.test.ts`, “two adapters from one baseline”.                                    | Both order cases ended with length 0 instead of 2.                                           |
| Offline concurrent merge | Refuse pending `text.edit` when its board sequence trails the current head. Shared Playwright, “an offline insert and a concurrent online insert”. | Both title suffixes failed to appear after reconnect.                                        |

Physical devices and hardware IME were not verified.

## Independent command output

```text
$ npm run check
> npm run format:check && npm run lint && npm run typecheck && npm run test
All matched files use Prettier code style!
> eslint . --max-warnings 0
> npm run typecheck --workspaces --if-present
> vitest run
Checkpoint verification failed
 Test Files  98 passed (98)
      Tests  1232 passed (1232)
   Duration  23.73s
exit 0

$ npm run e2e:shared -w apps/demo
> playwright test -c e2e/shared-server.config.mjs
Running 18 tests using 1 worker
18 passed (45.1s)
exit 0

$ npm run e2e -w apps/demo
> playwright test
Running 178 tests using 1 worker
178 passed (1.5m)
exit 0
```

The checkpoint diagnostic comes from the recovery tests. My first aggregate run lacked the
contract workspace's nested Ajv install. The run above used the complete copied install.

Selected scratch outputs follow. The IME and keyboard probes ran via the real shared-server suite.
Identifiers unrelated to the result are omitted.

```text
$ npm run test -- packages/shared-client/src/shared-adapter.test.ts -t verification:
PASS same-baseline concurrent txns with a first
PASS same-baseline concurrent txns with b first
PASS lost reply and reload resends published text txn byte for byte
FAIL a rejected edit after reload keeps nonempty checkpoint-based text
  Expected draft text "base history typed"
  Received draft text ""
Tests  1 failed | 3 passed | 61 skipped (65)
exit 1

$ npm run e2e:shared -w apps/demo -- -g verification: --reporter=line
PASS focused composing title retains its DOM identity through remote text.edit

$ npm run e2e:shared -w apps/demo -- -g 'nonempty card introduced' --reporter=line
FAIL a nonempty card introduced after join accepts its first edit
post-join edit result {"t":"reject","problem":{"code":"VALIDATION","message":"The update must contain only the addressed text","affected":["TR-AUDIT"]}}
exit 1

$ npm run e2e:shared -w apps/demo -- -g 'overlapping keyboard inserts' --reporter=line
incremental keyboard title: "TR-46\nWalking time online offline"
1 passed (3.1s)
exit 0
```

All temporary source, probe, mutation and browser copies were deleted.

## Rework (codex)

- **TASK73-V01.** The client and server now use `@blanco/model`'s `textSeedClientId` for fields
  without engine state. The model test pins node, part, and edge IDs, including addresses whose
  colon-delimited spellings would collide. The real-server browser test joins before a nonempty
  card is added, then checks that its first edit is acked and visible on both peers. Changing the
  server's seed is allowed under R-22. The demo database has no migration for older seed IDs.
- **TASK73-V02.** The existing journal's normalized operations now retain full edited field state.
  The submitted transaction is stored separately and resent with the same ID and update. After a
  held rejection and reload, the test reads `base history` from the confirmed baseline and
  `base history typed` from the draft. Pending records written by the earlier version can still
  resend their submitted transaction. A legacy delta with missing Yjs history cannot recover
  its original text.
- **TASK73-V03.** Both engines stage the update in a fresh document and retain it only after
  validation. The map-under-root regressions check that exported bytes stay the same and a
  subsequent valid edit succeeds.
- **TASK73-V04.** Both browser contexts append at the caret with `pressSequentially` while one is
  offline. The test checks that both submissions were `text.edit` from the same state vector and
  both synced pages display the same title with each suffix and the original text appearing once.

### Before implementation

Added the regressions first. Output excerpts follow.

```text
$ npm run test -- packages/model/src/text-key.test.ts packages/shared-client/src/shared-adapter.test.ts packages/shared-client/src/text-engine.test.ts apps/server/src/text.test.ts -t TASK73-V
TASK73-V01  TypeError: textSeedClientId is not a function
TASK73-V02  Expected draft text "base history typed", received ""
TASK73-V03  Rejected client update changed the field's exported state
TASK73-V03  Expected server to accept "before!", received VALIDATION
Test Files  4 failed (4)
Tests       4 failed | 70 skipped (74)
exit 1

$ npm run e2e:shared -w apps/demo -- -g 'TASK73-V01|an offline insert and a concurrent online insert' --reporter=line
TASK73-V01  Expected "t": "ack", received "t": "reject"
TASK73-V04  Expected /^TR-46 Walking time (online offline|offline online)$/u
            Received "TR-46 Walking time offlineWalking time online"
2 failed
exit 1
```

### After implementation

```text
$ npm run test -- packages/model/src/text-key.test.ts packages/shared-client/src/shared-adapter.test.ts packages/shared-client/src/text-engine.test.ts apps/server/src/text.test.ts -t TASK73-V
Test Files  4 passed (4)
Tests       4 passed | 70 skipped (74)
exit 0
```

```text
$ npm run check
All matched files use Prettier code style!
eslint . --max-warnings 0
npm run typecheck --workspaces --if-present
Checkpoint verification failed
Test Files  99 passed (99)
Tests       1236 passed (1236)
exit 0

$ npm run e2e:shared -w apps/demo
Running 19 tests using 1 worker
PASS TASK73-V01: the first browser edit of a nonempty live-added card is acked
PASS C-07 S4: an offline insert and a concurrent online insert merge after reconnect
19 passed (49.1s)
exit 0

$ npm run e2e -w apps/demo
Error: http://127.0.0.1:4173 is already used
exit 1 before running tests
```

The checkpoint diagnostic came from the recovery tests. The demo suite's first launch collided
with a server running in another agent's scratch checkout.

```text
$ npm run test -- tools/types/public-types.test.js tools/client-state/module-state.test.js
Test Files  2 passed (2)
Tests       84 passed (84)
exit 0

$ node --input-type=module  # findEngineTypes on both shared-client manifest entries
Shared-client entries: [ '@blanco/shared-client', '@blanco/shared-client/testing' ]
Shared-client findings: []
exit 0
```

```text
$ npm run e2e -w apps/demo  # retry after port 4173 was released
Running 177 tests using 1 worker
177 passed (1.7m)
exit 0
```

The rework was verified in Chromium. Physical devices and hardware IME remain unverified.

## Re-verify (coordinator)

Clean copy at `7777691` plus the TASK-73 files only: `npm run check` (99 files, 1236 tests),
`npm run e2e:shared` (19 passed), `npm run e2e` (177 passed), `npm run e2e:offline` (3 passed), all
exit 0. One production mutation at a time in `packages/shared-client/src/text-engine.ts`, each
restored afterwards:

| Mutation                                                      | Result                                    |
| ------------------------------------------------------------- | ----------------------------------------- |
| V01: client seed client ID differs from the shared function   | `TASK73-V01` browser case failed (reject) |
| V02: `journalOps` stores only the submitted delta             | `TASK73-V02` failed                       |
| V03: integrate into the live field document instead of a copy | `TASK73-V03` failed                       |

V04 strengthens a test; Codex's before-run shows it failing on the old duplicated title.
