# Hard-rule conformance (OC-10)

Originally audited at `e0a3f76` against [CLAUDE.md](../../CLAUDE.md#hard-rules). Rules 1–6 were re-audited at `aaa90b4` and include the TASK-95 checks. **Covered** means the stated behavior has a direct check and a demonstrated failure when broken. **Partial** means a check exists for part of the rule. **Uncovered** means there is no executable check at the required boundary. Paths and line numbers refer to the revision cited for each audit and its added checks. The S3 and TASK-61 rows were previously re-audited at `682cf38` (S3 `a74a00a`, TASK-61 `302bb6f`). The shared-client unit tests use the in-memory authority under `packages/shared-client/src/testing/`.

## 1. Ordered structure and field-scoped text

- **Break.** In `packages/shared-client/src/shared-adapter.ts:1416`, `drain` takes the first buffered commit and advances the watermark past a missing `this.seq + 1`. At the engine boundary, keying checkpoint text state by only the node ID would mix histories for distinct fields when `packages/model/src/apply.ts:87` processes `text.edit`.
- **Client ordered replay — covered.** `packages/shared-client/src/shared-adapter.test.ts:509` — “R-13: a live sequence gap reconnects from the contiguous watermark and ignores duplicates”. It sends sequence 2 before 1 and requires the client to remain at sequence 0. [M01](#m01--accept-a-gap-in-the-client).
- **Client text boundary — covered.** `packages/shared-client/src/conformance-rule-1.test.ts:18` uses two shared adapters. A fresh reader installs a checkpoint made after a real `text.edit`, then receives two ordered deltas for distinct fields on the same node. The reader observes each address independently, and the complete scene matches the original except for the two strings. `packages/shared-client/src/text-engine.test.ts:5` checks that a non-text update is rejected without changing exported engine state. `packages/model/src/apply.test.ts:359` covers address routing with an injected engine. [M01b](#m01b--collapse-client-checkpoint-field-keys), [TASK73-V03](../tasks/reports/TASK-73-verify-codex.md).
- **Server structural and text replay — covered.** `apps/server/src/submit.test.ts:513` requires both editors to see the same sequence `[1, 2]` and the log to contain both commits. `apps/server/src/recovery.test.ts:191` checks reset, the ordered tail and ready; `:289` checks checkpoint-plus-tail replay after restart. `apps/server/src/submit.test.ts:1108` keeps the TASK-61 description on the ordered commit and its replay. S4 is now implemented. `apps/server/src/text.test.ts:185` checks one field converges through the ordered commits, `:269` checks separate node and part documents on the same node, `:406` rejects non-plain-text checkpoint content, and `:562` replays text across restart. [M17](#m17--skip-a-server-commit-sequence), [TASK70-V01 and V02](../tasks/reports/TASK-70-verify-codex.md).

## 2. Engine-independent public types

- **Break.** Expose a live Yjs document on `TextEditOp` in `packages/model/src/wire.ts:196`, which `packages/model/src/index.ts:2` publicly re-exports. An indirect break would expose the Konva stage through `StageBinding` in `packages/konva/src/stage.ts:22` and make `BoardProviderProps` in `packages/react/src/contracts.ts:18` expose that binding through the allowed renderer dependency.
- **Direct imports — covered.** `tools/eslint/boundaries.test.js:209` runs the synthetic cases “rejects: model imports yjs types” (fixture at `:32`), “rejects: session imports yjs” (`:41`), “rejects: editor imports konva package” (`:50`), “rejects: react imports yjs” (`:69`) and “rejects: import type expression” (`:140`). `tools/eslint/boundaries.test.js:226` — “enforces boundaries and bans suppressions in packages/model/src/index.ts” checks the applied configuration. The real public source mutation was rejected by the root `npm run lint` command. [M02](#m02--leak-yjs-from-a-public-model-contract).
- **Public declaration graph — covered.** `tools/types/public-types.test.js:129` — “hard rule 2: workspace public types have no Konva or Yjs declarations” walks the actual public exports of model, session, editor and React. The fixtures at `:114`, “hard rule 2: explains the type path from %s”, cover indirect aliases, inferred results, generic arguments and re-exports. [M02b](#m02b--leak-a-konva-stage-through-the-react-entry).
- **Invalid declarations — covered.** `tools/types/public-types.test.js:133` checks missing entries, `:141` checks malformed entries, and `:148` checks invalid Konva and Yjs references in an entry. `tools/types/conformance-rule-2.test.js:8` requires a diagnostic in the separate module where a broken Yjs type is declared, even when the entry that re-exports the type has clean diagnostics. The checker validates workspace sources reached by the declaration walk. [M02c](../tasks/reports/TASK-95-codex.md#m02c--skip-diagnostics-in-reached-declaration-sources).

## 3. No module-level mutable client state

- **Break.** Hoist `viewState` from `createEditor` in `packages/editor/src/create-editor.ts:105`. Pan or select in one editor and the other now reads the same camera and selection. Another break exports a module-level listeners array and pushes into it from a second module.
- **Verdict — covered.** `packages/editor/src/create-editor.test.ts:8` — “hard rule 3, D-05: two editors on one session have independent view, preview, tools and registrations; disposing one leaves the other working”; `apps/demo/e2e/split-views.test.ts:12` — “D-05: split views share edits and isolate selection, camera, shortcuts and disposal”; `plugins/kanban/src/kanban-ui.test.tsx:365` — “hard rule 3: two surfaces on one page cannot reach each other's buttons”. The static workspace check in `tools/client-state/module-state.test.js:64` covers explicit writes and retained collections. `:191` and `:249` pin writes, singleton and global state, and block-local exceptions. `:293` covers direct imports, renamed re-exports, namespace writes and a local-copy control. The retained-closure case at `:311` already rejects a module-scope IIFE returning a subscription function that mutates a private listener array. The per-instance controls at `:354` and `:363` allow a factory to create isolated closures. [M03](#m03--share-editor-view-state), [M03b](#m03b--mutate-an-imported-listener-array), [M03c](#m03c--ignore-listeners-captured-by-a-module-initializer).

## 4. Cleanup and repeat-safe disposal

- **Break.** The cleanup returned by `registerPainter` in `packages/editor/src/registry.ts:199` forgets to delete the painter. In `packages/react/src/presence.ts:92`, `createViewPresence` can call a listener removed earlier in the same Follow dispatch if it iterates the copied list without rechecking membership.
- **Verdict — covered.** `packages/editor/src/registry.test.ts:226` — “TASK-35: registerPainter enforces manifest/namespace/CONFLICT, safe double cleanup, and rollback on failure”; `packages/editor/src/create-editor.test.ts:40` — “hard rule 4: double cleanup and double dispose are safe; after dispose no listener fires”; `packages/local/src/local.test.ts:290` — “arch p8: close drains writes, is idempotent and normalizes close-time failure to UNAVAILABLE”. `packages/react/src/presence.test.tsx:489`, “hard rule 4: removing one Follow listener twice leaves the other subscribed”, checks cleanup on a live provider. `:540`, “TASK52-13: Follow skips a listener removed during the same dispatch”, pins reentrant removal. [M04](#m04--leave-a-painter-registered), [M04b](#m04b--call-an-unsubscribed-follow-listener).

## 5. Stable IDs for nodes, parts, ports and edges

- **Break.** In `plugins/rack/src/rules/shapes.ts:79`, expose the slot `"0"` instead of the semantic `"center"` port. In `packages/konva/src/scene-index.ts:68`, `endpointPoint` could resolve a bound edge by array position and retarget it when a shape lists its ports in a different order.
- **Verdict — covered.** `plugins/rack/src/rules/rack.test.ts:200` — “hard rule 5 U-07: object definitions use stable metadata keys and stable attachment ports”; `plugins/kanban/src/kanban-ui.test.tsx:186` — “U-03: inspector exposes card fields and writes the checklist item by stable ID”; `packages/editor/src/object-commands.test.ts:252` — “E-06: duplicate remaps internal edges and frees outside endpoints”; `:292` — “hard rule 5: input id permutation preserves resulting scene”. `packages/konva/src/scene-index.test.ts:93`, “hard rule 5: reordering a shape's ports preserves its bound edge ID and endpoint”, reverses port order and checks the same indexed edge and world endpoints. [M05](#m05--expose-a-port-slot-as-identity), [M05b](#m05b--resolve-a-port-by-position).

## 6. Drag preview and history

- **Break.** `setPreview` in `packages/editor/src/create-editor.ts:157` calls the real `Session.submit` with preview poses as `node.place` operations during pointer movement, adding writes during the gesture.
- **Verdict — covered.** `packages/editor/src/create-editor.test.ts:111` — “hard rule 6: a tool that previews for 50 moves and then commits causes exactly one submit; cancelled after 50 moves causes none and leaves preview() null”. `packages/konva/src/render-plan.test.ts:67` — “hard rule 6: preview moving node changes plan and leaves scene deep-equal”. `apps/demo/e2e/stage.test.ts:9` — “arch p7, D-03, E-01, hard rule 8: canvas, atomic drag, persistence, anchored zoom and durability” checks one durable write for a core drag. `apps/demo/e2e/kanban.test.ts:72` — “U-03, hard rule 6: Escape cancels a preview and a later drag reorders one column”. [M06](#m06--submit-preview-placements).

## 7. IME drafts and input identity

- **Break.** The `onInput` handler in `packages/react/src/text-input.ts` `bindTextInput` forwards an intermediate composition value to the text binding. Remounting `FieldEditor` in `packages/react/src/board.tsx` on every scene revision would also drop the native composition and caret.
- **Verdict — covered for application behavior.** `packages/react/src/canvas.test.tsx:115` — “hard rule 7: position and rerenders preserve textarea identity, focus and render-only masking”; `:133` — “E-05: IME draft survives a remote prefix and commits once from anchored selection”. `packages/react/src/inspector.test.tsx:67` — “hard rule 7: text field input keeps DOM node across remote change to node”. `plugins/kanban/src/kanban-ui.test.tsx:224` — “U-03, hard rule 7: a remote move keeps the IME input and selection intact until confirmation”. These checks use synthetic composition events. [M07](#m07--submit-an-intermediate-composition).

## 8. Durability before Saved or Synced

- **Break.** In `packages/local/src/idb.ts`, `runTx` resolves a write when the body resolves, before IndexedDB fires `complete`. In `packages/shared-client/src/shared-adapter.ts`, `replay` could finalize on an ACK without its authoritative commit prefix, clearing pending UI state too soon. `saveLabel` in `packages/react/src/board-chrome.tsx` consumes these statuses.
- **Client — covered.** `packages/local/src/idb-backend.test.ts:271` — “hard rule 8: applyTransaction does not resolve until transaction oncomplete fires”. `packages/shared-client/src/shared-adapter.test.ts:129` — “arch p14: ack first cannot settle alone, later delivery converges” and “arch p14: commit first cannot settle alone, later delivery converges”. `packages/react/src/chrome.test.tsx:62` — “hard rule 8: the header follows live durability, tab-only, connection and read-only states”. [M08a](#m08a--resolve-an-indexeddb-write-early) and [M08b](#m08b--settle-on-ack-before-the-commit-prefix).
- **Server ACK durability in S2 — covered.** `apps/server/src/submit.test.ts:315` — “does not acknowledge or broadcast until the database commit is released” gates the real PGlite transaction after SQL and listens on sender and observer sockets. `:361` — “a failed write rejects retryably and leaves the board unchanged”; `:697` — “TASK51-01: aborted SQL identifies the submitted transaction and its retry commits once”. [M08c](#m08c--broadcast-before-the-server-commit).
- **Recovery durability — covered for S3.** `apps/server/src/recovery.test.ts:289` — “S3: checkpoint threshold, digest, restart from checkpoint plus tail, receipts and tombstones” covers checkpoint installation, restart replay, receipts and tombstones. `:1126` — “TASK56-05: a checkpoint whose durable replay differs from the live scene is refused” refuses a mismatched checkpoint; `:1535` — “TASK56-10: a deletion-undo checkpoint stays hidden until verified without changing its durable ack” keeps the reset hidden until verification. `:357` — “S3: versions, preview, restore with epoch reset and permanent old-epoch rejection” covers restore; `:859` — “TASK56-01: connected clients get reset then ready before the restored prefix” orders reset and ready before live traffic; `:1412` — “TASK56-05: restart uses a nonempty restored checkpoint at seq 0” covers restart from the restored checkpoint. The engine checkpoint stays empty until S4. [M13](#m13--publish-a-checkpoint-before-verification).

## 9. Retry deduplication and digest comparison

- **Break.** In `packages/local/src/adapter.ts`, `makeSession`'s `submit` returns the cached receipt without comparing the payload digest. In `apps/server/src/submit.ts`, `createSubmitService` could replay a receipt for a different payload by dropping its digest comparison.
- **Client retry and local deduplication — covered.** `packages/local/src/local.test.ts:237` — “hard rule 9: same id returns original receipt and reopened journal prevents id reuse”; `:346` — “hard rule 9: op digest ignores object key order, retains array order and caches synchronous rejection”; `packages/shared-client/src/shared-adapter.test.ts:153` — “TR-46 failure 1: lost ack after own commit retries the identical transaction with a fresh ticket”. `packages/shared-client/src/conformance-rule-9.test.ts:47` — changed operations and changed dependencies under one id return `ID_REUSE` without a second frame. [M09](#m09--reuse-a-local-receipt-for-another-payload), [M09c](#m09c--reuse-a-shared-client-receipt-for-changed-content).
- **Server S2 same-board receipt handling — covered.** `apps/server/src/submit.test.ts:109` — “hard rule 9: the same submit twice commits once and replays the ack”; `:127` — “hard rule 9: a concurrent retry waits for the lock and replays the winner”; `:197` — “TASK-91 hard rule 9 T-03: a demoted editor's identical resend replays the stored ack”; `:227` — “TASK-91 hard rule 9 T-03: a removed member's resend never reads a receipt”; `:404` — “hard rule 9: restart replays the original receipt for a known-shape submit”; `:485` — “hard rule 9: different content or another actor under the same id is ID_REUSE”; `:629` — “hard rule 9: a non-retryable reject is replayed and a different digest is ID_REUSE”; `:807` — “TASK51-03: commit uniqueness collision resolves the durable winner (%s)”. [M09b](#m09b--replay-a-server-receipt-for-different-content).
- **Server board scoping — covered.** `apps/server/src/conformance-rule-9.test.ts:61` — “hard rule 9: a transaction id is scoped to its board” commits the same txn ID independently on two boards. Version-creation receipts are board-scoped by `apps/server/src/recovery.test.ts:1211` — “TASK56-07: version idempotency is scoped to the board”. Checkpoint/restart replay is covered by `apps/server/src/recovery.test.ts:289` and `:1412`; description identity by `apps/server/src/submit.test.ts:1108` — “TASK-61: a described commit broadcasts, persists, and replays its description after restart”. [M09d](#m09d--look-up-a-receipt-without-the-board), [M14](#m14--ignore-the-restart-checkpoint), [M15](#m15--drop-the-description-from-the-transaction-digest).

## 10. Trusted revalidation and authoritative confirmation

- **Break.** In `packages/rules/src/pipeline.ts`, `runTransaction` admits raw `field.set` for a command-only property by dropping the `planned` guard. In `apps/server/src/rules.ts`, `createServerRuleSet` could configure soft WIP limits and accept a raw edit that violates the server's hard limit.
- **Client and reusable rules — covered.** `packages/rules/src/pipeline.test.ts:33` — “hard rule 10: raw command-only writes fail, trusted plans pass, read-only never passes”; `plugins/org/src/rules/rules.test.ts:148` — “hard rule 10: raw managerId write is command-only”; `plugins/architecture/src/rules/rules.test.ts:306` — “hard rule 10: raw edge.put cannot create incompatible endpoints or invalid edge metadata”. TASK-55's `packages/rules/src/helpers.test.ts:27`, “arch p10: createRuleSet refuses a shape without owning rules”, and `packages/rules/src/pipeline.test.ts:104`, “arch p10: $op refuses a registered node type without owning rules”, pin registration and writes independently. `packages/shared-client/src/shared-adapter.test.ts:129`, “arch p14: commit first cannot settle alone, later delivery converges”, distinguishes a commit from confirmation. `apps/demo/e2e/conformance-rule-10.test.ts:51` holds the ACK for a real shared optimistic write, observes the commit while the header stays pending, releases the ACK, and requires Synced. [M10](#m10--allow-raw-command-only-writes), [M10c](#m10c--mark-a-held-commit-synced).
- **Server S2 submission boundary — covered.** `apps/server/src/server.test.ts:185` — “A-05: every board route checks membership and reports the caller's role”; `:371` — “S2: an invalid submit is rejected and never acknowledged”. `apps/server/src/submit.test.ts:175` — “rejects non-members and viewers before any effect”, exercises a raw viewer submit; `:279` — “rejects a raw field.set that breaks a kanban domain rule”, accepts a valid setup, rejects a raw WIP change from the owner and checks it added no commit; `:571` — “arch p18: 101 operations are refused before any effect”, checks the op limit. The held-write proof is in rule 8. [M10b](#m10b--disable-hard-wip-on-the-server).
- **Server undo revalidation (R-19) — covered.** `apps/server/src/recovery.test.ts:468` — “S3 C-04 TR-46 T4: undo is last-writer aware, grouped, one transaction, author-only and redoable” refuses another actor, skips overlapping writes and redoes; `:577` — “S3: a partially eligible undo reports the skipped field and applies the rest”; `:658` — “S3: a WIP-limit undo is skipped with the rule reason and one transaction” shows the real rules refuse the inverse and the server returns `noop` with the WIP reason; `:987` — “TASK56-03: undo respects later edge property writes in both directions” and `:1081` — “TASK56-04: an atomic two-card WIP swap can be undone as one transaction” cover overlap and aggregate validation; `:636` — “S3: undoing a deletion restores the node and clears its tombstone” covers the authority-only restoration path. [M16](#m16--accept-an-invalid-undo-inverse).

## 11. Preserve unknown plugin data

- **Break.** `writeNativeFile` in `packages/export/src/native.ts` serializes a whitelist of recognized scene keys, dropping opaque archive payloads. The browser download path in `apps/demo/src/native-download.ts` could discard opaque edges before handing its scene to the exporter.
- **Verdict — covered for supported client load, save, copy and export.** `packages/model/src/validate.test.ts:92` — “hard rule 11: unknown plugins and arbitrary props survive without port validation”; `packages/export/src/native.test.ts:77` — “A-01: native round-trip preserves unknown fields, part IDs, relationships and deduplicated asset bytes”; `apps/demo/e2e/files.test.ts:143` — “A-01, P-05: imported image bytes and unknown plugin data survive edits and raster export”; `:284` — “TASK52-01: native copy keeps opaque records and Duplicate explains why it is unavailable”, checks the opaque node, part and edge through native import, copy, reload and re-export. Native export and re-import copy the board. For object Duplicate and template paste, TASK-53 made missing shape rules an availability failure. `packages/editor/src/object-commands.test.ts:788` — “TASK52-01: Duplicate preflights unknown, mixed and descendant placeholders”; `:819` — “TASK52-01: a pasted fragment cannot create unregistered node shapes”. [M11](#m11--whitelist-native-scene-keys), [M11b](#m11b--drop-opaque-edges-from-the-native-download).

## 12. Non-drag alternatives and 44 × 44 CSS px phone targets

- **Break.** Drop the `PoseField` inputs in `packages/react/src/panels.tsx` and leave placement available only through dragging. In `packages/react/src/phone-styles.ts`, reduce `phoneCss`'s `--phone-target` below the theme minimum. In `plugins/sequence/src/inspector.tsx`, leave horizontal lifeline placement to `timeline-tool.ts` by removing Move left and Move right.
- **Verdict — covered for the shipped phone surfaces.** `packages/react/src/inspector.test.tsx:40` — “editing x in inspector submits one node.place; invalid input not submitted and shows error”; `apps/demo/e2e/kanban.test.ts:4` — “U-03, hard rules 6 and 12: drag and Move to each submit one move and update WIP”; `apps/demo/e2e/a11y.test.ts:277` — “TASK-38 Q-02, Q-06: every interactive element at 390x844 phone width is >= 44x44 CSS px” checks the start page, blank board and More sheet; `apps/demo/e2e/phone.test.ts:6` — “product p8, Q-02: phone pans, selects, moves, connects, edits and sizes its controls”; `:191` — “product p16: the Kanban phone sheet exposes Move to”. [M12](#m12--shrink-the-phone-target), [M12b](#m12b--drop-the-flow-branch-condition).
- **TASK-52 phone workflows** in `apps/demo/e2e/plugin-phone-conformance.test.ts` exercise non-drag actions and measure the specific targets they use:
  - `:22` — “hard rule 12: Rack phone placement moves the rack without changing its mount”.
  - `:56` — “hard rule 12: Org phone manager search confirms the same reparent as dragging”.
  - `:87` — “hard rule 12: Workshop phone Theme selects the same destination as dragging”.
  - `:107` — “hard rule 12: Flow phone Lane matches the drag destination and role”.
  - `:123` — “hard rule 12: Architecture phone Boundary matches the drag destination and keeps links”.
  - `:147` — “hard rule 12: Sequence phone Move up matches the event drag and keeps endpoints”.
- **Placement parity.** `apps/demo/e2e/rack-fab-regressions.test.ts:496` — “hard rule 12: Fab phone placement matches a drag and has 44px form targets”. `apps/demo/e2e/sequence.test.ts:318` — “TASK52-02: phone lifeline placement matches a timeline drag and explains the ends”, checks the settled scene and single transaction against the drag, both end reasons, and both button dimensions. `apps/demo/e2e/conformance-rule-12.test.ts:40` — “hard rule 12: Flow phone branch matches the port gesture and keeps its condition” measures the branch destination, condition and confirmation controls, creates the branch through the non-drag panel, and compares its persisted endpoints with a port gesture. The branch condition is persisted; the port gesture has no condition field. Native select options are exercised through the measured combobox target. Physical devices were not verified.

## Mutation evidence

The original proofs ran independently against a disposable copy of `e21be21`. M02b, M03b, M04b, M05b, M08c, M09b, M10b and M11b ran independently against an archive of `e0a3f76`. M13–M17 ran independently against a disposable copy of `682cf38`. All copies were outside the repository with copied workspace dependencies. For each listed proof, the command exited 0 on the baseline and 1 with the mutation. The quoted output is from the failing runs. The main baseline also passed 124 scoped tool and client tests, all 48 S1/S2 server tests, and the nine TASK-52/TASK-53 phone scenarios. Each M13–M17 command passed 1/1 on the unmodified `682cf38` copy.

### M01 — Accept a gap in the client

In `SharedSession.drain`, use the first buffered commit for the initial lookup instead of `tail.commits.get(this.seq + 1)`. The client advances straight to 2.

```sh
npx vitest run packages/shared-client/src/shared-adapter.test.ts -t 'a live sequence gap reconnects'
```

```text
 FAIL  packages/shared-client/src/shared-adapter.test.ts > R-13: a live sequence gap reconnects from the contiguous watermark and ignores duplicates
AssertionError: expected 2 to be +0 // Object.is equality
```

### M01b — Collapse client checkpoint field keys

On `aaa90b4` with the new TASK-95 test, use the same `detail` key when installing each
field from the checkpoint in `packages/shared-client/src/text-engine.ts` `TextFields.load`.
The reader cannot apply the next delta to `label` because it lost that field's history.
The writer still confirms the edit.

```sh
npm run test -- packages/shared-client/src/conformance-rule-1.test.ts
```

```text
FAIL  hard rule 1, R-12: checkpoint and ordered text edits keep two fields on one node separate
- "label": "Label!?"
+ "label": "Label!"
- "seq": 2
+ "seq": 1
```

### M02 — Leak Yjs from a public model contract

Add `readonly document?: import("yjs").Doc;` to `TextEditOp` in the real `packages/model/src/wire.ts`. The baseline and mutant both used the root lint script with the checkout's workspace dependencies, including the nested `contracts-draft/node_modules`.

```sh
npm run lint
```

```text
/private/tmp/blanco-oc10.T5gei6/packages/model/src/wire.ts
  196:23  error  `import()` type annotations are forbidden                                                            @typescript-eslint/consistent-type-imports
  196:30  error  @blanco/model must not import 'yjs': model is pure data contracts, reusable on the server (arch p4)  blanco/boundaries

✖ 2 problems (2 errors, 0 warnings)

```

### M03 — Share editor view state

Move the `viewState` declaration and initializer above `createEditor`. The other editor sees the first editor's camera offset.

```sh
npx vitest run packages/editor/src/create-editor.test.ts -t 'two editors on one session'
```

```text
 FAIL  packages/editor/src/create-editor.test.ts > createEditor lifecycle, isolation, and tool host > hard rule 3, D-05: two editors on one session have independent view, preview, tools and registrations; disposing one leaves the other working
AssertionError: expected 50 to be +0 // Object.is equality
```

### M03c — Ignore listeners captured by a module initializer

On `aaa90b4`, skip closure inspection for module-scope variable initializers in
`tools/client-state/module-state.js` `inspectModuleBindings`. The scanner accepts the
existing IIFE fixture's shared private listener array.

```sh
npm run test -- tools/client-state/module-state.test.js -t 'IIFE returning a closure that mutates'
```

```text
FAIL  closure capture: an IIFE returning a closure that mutates its private listener array
AssertionError: expected [] to deeply equal [ Array(1) ]
```

### M04 — Leave a painter registered

Delete `painters.delete(type)` from the cleanup returned by `registerPainter`. The disposed registration is still visible.

```sh
npx vitest run packages/editor/src/registry.test.ts -t 'registerPainter enforces manifest'
```

```text
 FAIL  packages/editor/src/registry.test.ts > registry, plugin lifecycle, and collectRuleSet > TASK-35: registerPainter enforces manifest/namespace/CONFLICT, safe double cleanup, and rollback on failure
AssertionError: expected [Function painter] to be undefined
```

### M05 — Expose a port slot as identity

Change the rack port ID from `center` to the string `0`, corresponding to its array position.

```sh
npx vitest run plugins/rack/src/rules/rack.test.ts -t 'stable metadata keys'
```

```text
 FAIL  plugins/rack/src/rules/rack.test.ts > hard rule 5 U-07: object definitions use stable metadata keys and stable attachment ports
AssertionError: expected [ '0' ] to deeply equal [ 'center' ]
```

### M06 — Submit preview placements

In `setPreview`, call `session.submit` on each nonempty preview's poses as `node.place` operations. The test sees 51 submissions before release.

```sh
npx vitest run packages/editor/src/create-editor.test.ts -t 'previews for 50 moves'
```

```text
 FAIL  packages/editor/src/create-editor.test.ts > createEditor lifecycle, isolation, and tool host > hard rule 6: a tool that previews for 50 moves and then commits causes exactly one submit; cancelled after 50 moves causes none and leaves preview() null
AssertionError: expected [ { ops: [ { …(5) } ] }, …(50) ] to have a length of +0 but got 51
```

### M07 — Submit an intermediate composition

Replace the composing branch's early return in `bindTextInput`'s `onInput` with a binding replacement from the interim DOM text before returning.

```sh
npx vitest run packages/react/src/canvas.test.tsx -t 'IME draft survives a remote prefix'
```

```text
 FAIL  packages/react/src/canvas.test.tsx > E-05: IME draft survives a remote prefix and commits once from anchored selection
AssertionError: expected "vi.fn()" to not be called at all, but actually been called 1 times
```

### M08a — Resolve an IndexedDB write early

In `runTx`, resolve when the transaction body returns if the mode is `readwrite`. The backend returns before the put's success event.

```sh
npx vitest run packages/local/src/idb-backend.test.ts -t 'applyTransaction does not resolve until'
```

```text
 FAIL  packages/local/src/idb-backend.test.ts > IndexedDB local backend > hard rule 8: applyTransaction does not resolve until transaction oncomplete fires
AssertionError: expected false to be true // Object.is equality

    365|     expect(putSucceeded).toBe(true);
       |                          ^
```

### M08b — Settle on ACK before the commit prefix

In the `ack` branch of the shared adapter, advance `this.seq` to the ACK's sequence before the normal replay guard. The receipt settles without the commit prefix.

```sh
npx vitest run packages/shared-client/src/shared-adapter.test.ts -t 'ack first cannot settle alone'
```

```text
 FAIL  packages/shared-client/src/shared-adapter.test.ts > arch p14: ack first cannot settle alone, later delivery converges
AssertionError: expected true to be false // Object.is equality

    135|     expect(settled).toBe(false);
       |                     ^
```

### M09 — Reuse a local receipt for another payload

In `makeSession`'s `submit`, return `previous.result` without comparing the canonical digest. The conflicting submission succeeds.

```sh
npx vitest run packages/local/src/local.test.ts -t 'same id returns original receipt'
```

```text
 FAIL  packages/local/src/local.test.ts > hard rule 9: same id returns original receipt and reopened journal prevents id reuse
AssertionError: expected true to be false // Object.is equality

    249|   expect(reuse.ok).toBe(false);
       |                    ^
```

### M10 — Allow raw command-only writes

In `runTransaction`, remove the requirement that a write to a command-only field be part of a trusted plan. The raw field write succeeds.

```sh
npx vitest run packages/rules/src/pipeline.test.ts -t 'raw command-only writes fail'
```

```text
 FAIL  packages/rules/src/pipeline.test.ts > hard rule 10: raw command-only writes fail, trusted plans pass, read-only never passes
AssertionError: expected true to be false // Object.is equality

     26|   expect(result.ok).toBe(false);
       |                     ^
```

### M11 — Whitelist native scene keys

In `writeNativeFile`, serialize only `format`, `version`, `id`, `title`, `nodes`, `edges`, `assets`, and `plugins`. The opaque root field disappears on readback.

```sh
npx vitest run packages/export/src/native.test.ts -t 'native round-trip preserves unknown fields'
```

```text
 FAIL  packages/export/src/native.test.ts > A-01: native round-trip preserves unknown fields, part IDs, relationships and deduplicated asset bytes
AssertionError: expected { format: 'blanco', version: 1, …(6) } to deeply equal { format: 'blanco', version: 1, …(7) }

-   "futureRoot": {
-     "flag": true,
-   },
```

### M12 — Shrink the phone target

In `phoneCss`, replace its theme-derived `--phone-target` with `20px`. Chromium reports undersized controls in the phone board and More sheet.

```sh
npm run e2e -w @blanco/demo -- e2e/a11y.test.ts -g 'every interactive element at 390x844'
```

```text
  1) e2e/a11y.test.ts:277:1 › TASK-38 Q-02, Q-06: every interactive element at 390x844 phone width is >= 44x44 CSS px

    Error: expect(received).toEqual(expected) // deep equality

    +         "h": 20,
    +         "tag": "BUTTON",
    +         "text": "Fit board",
    +         "w": 69,

  1 failed
```

### M02b — Leak a Konva stage through the React entry

Add `readonly nativeStage?: Konva.Stage` to `StageBinding` in
`packages/konva/src/stage.ts`. Import that binding from `@blanco/konva` into
`packages/react/src/contracts.ts` and add `readonly stageBinding?: StageBinding` to
`BoardProviderProps`. The scanner reaches the engine through an allowed package import.
M02 above retains the direct-import `npm run lint` proof.

```sh
npx --no-install vitest run tools/types/public-types.test.js -t 'workspace public types' --no-color
```

```text
FAIL  tools/types/public-types.test.js > hard rule 2: workspace public types have no Konva or Yjs declarations
AssertionError: expected [ …(3) ] to deeply equal []
+   "@blanco/react.BoardProviderProps -> stageBinding -> nativeStage -> annotation Konva.Stage -> node_modules/konva/lib/_FullInternals.d.ts",
```

### M03b — Mutate an imported listener array

Add a scratch `packages/react/src/conformance-binding.ts` exporting
`const listeners: Array<() => void> = []`. In a second production source file,
`packages/react/src/conformance-write.ts`, import it and push a callback from a
`listen` function. The workspace scan identifies the mutation site and original binding.

```sh
npx --no-install vitest run tools/client-state/module-state.test.js -t 'client sources have' --no-color
```

```text
FAIL  tools/client-state/module-state.test.js > hard rule 3: client sources have no module-scope instance state
AssertionError: expected [ Array(1) ] to deeply equal []
+   "packages/react/src/conformance-write.ts:3:3: listeners: module state mutated",
```

An independent negative control added a module-scope IIFE capturing a private listener array
and returning the function that pushes into it. The same command exited 0 with
`Tests  1 passed | 48 skipped (49)`. This surviving case keeps rule 3 partial.

### M04b — Call an unsubscribed Follow listener

Remove the `followListeners.has(listener)` check inside the copied listener iteration in
`packages/react/src/presence.ts`. A listener removed by an earlier callback still fires.

```sh
npx --no-install vitest run packages/react/src/presence.test.tsx -t TASK52-13 --no-color
```

```text
FAIL  packages/react/src/presence.test.tsx > TASK52-13: Follow skips a listener removed during the same dispatch
AssertionError: expected "vi.fn()" to not be called at all, but actually been called 1 times
```

### M05b — Resolve a port by position

In `packages/konva/src/scene-index.ts`, replace `.find((p) => p.id === end.portId)`
with `.at(1)`. The initial second port is correct by coincidence. Reversing the port list
changes that edge's endpoint.

```sh
npx --no-install vitest run packages/konva/src/scene-index.test.ts -t 'reordering a shape' --no-color
```

```text
FAIL  packages/konva/src/scene-index.test.ts > hard rule 5: reordering a shape's ports preserves its bound edge ID and endpoint
AssertionError: expected { kind: 'edge', edge: { …(8) }, …(3) } to deeply equal { kind: 'edge', edge: { …(8) }, …(3) }
-     "x": 30,
-     "y": 37,
+     "x": 20,
+     "y": 33,
```

### M08c — Broadcast before the server commit

Call `publish(commit)` immediately before awaiting `deps.storage.commit` in
`apps/server/src/submit.ts`. The sender receives a commit while the PGlite transaction
is held.

```sh
npx --no-install vitest run apps/server/src/submit.test.ts -t 'does not acknowledge or broadcast' --no-color
```

```text
FAIL  apps/server/src/submit.test.ts > S2 submit pipeline > does not acknowledge or broadcast until the database commit is released
AssertionError: expected [ 'commit' ] to deeply equal []
```

### M09b — Replay a server receipt for different content

In `apps/server/src/submit.ts`, remove the payload digest comparison from the stored
receipt branch and keep the actor comparison. A changed body from the same actor replays
the previous ack.

```sh
npx --no-install vitest run apps/server/src/submit.test.ts -t 'different content or another actor' --no-color
```

```text
FAIL  apps/server/src/submit.test.ts > S2 submit pipeline > hard rule 9: different content or another actor under the same id is ID_REUSE
AssertionError: expected [ 'ack' ] to deeply equal [ 'reject' ]
```

### M10b — Disable hard WIP on the server

Change `createKanbanRules({ hardWip: true })` in `apps/server/src/rules.ts` to pass
`false`. The raw invalid change receives a commit and an ack.

```sh
npx --no-install vitest run apps/server/src/submit.test.ts -t 'raw field.set that breaks' --no-color
```

```text
FAIL  apps/server/src/submit.test.ts > S2 submit pipeline > rejects a raw field.set that breaks a kanban domain rule
AssertionError: expected [ 'commit', 'ack' ] to deeply equal [ 'reject' ]
```

### M11b — Drop opaque edges from the native download

In `apps/demo/src/native-download.ts`, pass `{ ...scene, edges: [] }` to
`writeNativeFile`. The fixture's opaque edge survives initial import but is absent
in the downloaded copy.

```sh
npm run e2e -w @blanco/demo -- e2e/files.test.ts -g TASK52-01 --reporter=line
```

```text
1) e2e/files.test.ts:284:1 › TASK52-01: native copy keeps opaque records and Duplicate explains why it is unavailable
Error: expect(received).toBe(expected) // Object.is equality
> 348 |   expect(canonicalJson(decoded.value.scene)).toBe(canonicalJson(original));
1 failed
```

### M13 — Publish a checkpoint before verification

Move the `putCheckpoint` write and reset publication above `durableMatches` in
`writeCheckpoint`. The in-flight state request sees the checkpoint before its replay is checked.

```sh
npx --no-install vitest run apps/server/src/recovery.test.ts -t "TASK56-10" --no-color
```

```text
FAIL  apps/server/src/recovery.test.ts > TASK56-10: a deletion-undo checkpoint stays hidden until verified without changing its durable ack
AssertionError: expected 200 to be 404 // Object.is equality
- 404
+ 200
```

### M14 — Ignore the restart checkpoint

Set `useCheckpoint` to `undefined` in `ensureRoom`. The restarted room does not reconstruct the
nonempty seq-0 restored checkpoint, so the follow-up placement is rejected.

```sh
npx --no-install vitest run apps/server/src/recovery.test.ts -t "TASK56-05: restart uses a nonempty" --no-color
```

```text
FAIL  apps/server/src/recovery.test.ts > TASK56-05: restart uses a nonempty restored checkpoint at seq 0
AssertionError: expected { t: 'reject', txnId: 'touch-a', …(1) } to match object { t: 'ack' }
  {
-   "t": "ack",
+   "t": "reject",
  }
```

### M15 — Drop the description from the transaction digest

Hash `{ ...txn, description: undefined }` in `digestTxn`. A changed description under the same ID
replays the prior ack instead of returning `ID_REUSE`.

```sh
npx --no-install vitest run apps/server/src/submit.test.ts -t "TASK-61: a described commit" --no-color
```

```text
FAIL  apps/server/src/submit.test.ts > TASK-61: a described commit broadcasts, persists, and replays its description after restart
AssertionError: expected [ Array(1) ] to match object [ { t: 'reject', …(1) } ]
-     "problem": { "code": "ID_REUSE" },
-     "t": "reject",
+     "t": "ack",
```

### M16 — Accept an invalid undo inverse

Change `if (aggregate.ok)` in `planInverse` to `if (true)`, so a rule-invalid aggregate inverse is
planned. The WIP undo reaches the final rule check and is rejected instead of skipped as a no-op.

```sh
npx --no-install vitest run apps/server/src/recovery.test.ts -t "WIP-limit undo" --no-color
```

```text
FAIL  apps/server/src/recovery.test.ts > S3: a WIP-limit undo is skipped with the rule reason and one transaction
AssertionError: expected { t: 'reject', …(2) } to match object { t: 'ack', outcome: 'noop' }
-   "outcome": "noop",
-   "t": "ack",
+   "t": "reject",
```

### M17 — Skip a server commit sequence

Change `const seq = board.head + 1` to `board.head + 2` in `submit.ts`. Two concurrent editors
receive sequences `[2, 4]` instead of `[1, 2]`.

```sh
npx --no-install vitest run apps/server/src/submit.test.ts -t "ordering: two editors" --no-color
```

```text
FAIL  apps/server/src/submit.test.ts > S2 submit pipeline > ordering: two editors see the same contiguous sequence
AssertionError: expected [ 2, 4 ] to deeply equal [ 1, 2 ]
  [
-   1,
    2,
+   4,
  ]
```

### M09c — Reuse a shared-client receipt for changed content

In `packages/shared-client/src/shared-adapter.ts`, return the known receipt without comparing `previous.payload` with the new payload. A changed operation or dependency under the same ID succeeds locally instead of returning `ID_REUSE`.

```sh
npx vitest run packages/shared-client/src/conformance-rule-9.test.ts
```

```text
FAIL  packages/shared-client/src/conformance-rule-9.test.ts > R-25 hard rule 9 > rejects changed operations and dependencies under one id without sending a second frame
AssertionError: expected { ok: true, …(4) } to match object { ok: false, …(1) }
-   "ok": false,
+   "ok": true,
```

### M09d — Look up a receipt without the board

In `apps/server/src/storage.ts`, make `getReceipt` ignore `board_id`. The second board's submit finds the first board's receipt and returns `ID_REUSE` instead of its own ack.

```sh
npx vitest run apps/server/src/conformance-rule-9.test.ts
```

```text
FAIL  apps/server/src/conformance-rule-9.test.ts > hard rule 9: a transaction id is scoped to its board
AssertionError: expected { t: 'reject', txnId: 'same-id', …(1) } to match object { t: 'ack', txnId: 'same-id', seq: 1 }
```

### M10c — Mark a held commit Synced

In `saveLabel` (`packages/react/src/board-chrome.tsx`), return `Synced` while a transaction is still pending. The held-ACK browser check sees `Synced` before confirmation.

```sh
npx playwright test -c playwright.config.mjs e2e/conformance-rule-10.test.ts
```

```text
FAIL  hard rule 10: a commit without its ack leaves the header pending until confirmation
Expected: "Pending sync · 1 changes"
Received: "Synced"
```

### M12b — Drop the Flow branch condition

In `plugins/flow/src/inspector.tsx`, create the branch with `texts: {}`. The non-drag Flow branch no longer persists its condition.

```sh
npx playwright test -c playwright.config.mjs e2e/conformance-rule-12.test.ts
```

```text
FAIL  hard rule 12: Flow phone branch matches the port gesture and keeps its condition
-   "condition": "Copy ready",
+   "condition": "",
```
