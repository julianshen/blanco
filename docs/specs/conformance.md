# Hard-rule conformance (OC-10)

Audited main at `e21be21` against [CLAUDE.md](../../CLAUDE.md#hard-rules). **Covered** means the stated behavior has a direct check and a demonstrated failure when broken. **Partial** means a check exists for part of the rule. **Uncovered** means there is no executable check at the required boundary. File and line references are repository-relative and name existing tests. The [server entry point](../../apps/server/src/index.ts) contains only `export {};`. The in-memory authority under `packages/shared-client/src/testing/` serves client tests.

## 1. Ordered structure and field-scoped text

- **Break.** In `packages/shared-client/src/shared-adapter.ts`, `drain` takes the first buffered commit and advances the watermark past a missing `this.seq + 1`. At the engine boundary, keying text state by only the node ID would mix distinct fields when `packages/model/src/apply.ts` `applyOps` processes `text.edit`.
- **Client ordered replay — covered.** `packages/shared-client/src/shared-adapter.test.ts:288` — “R-13: a live sequence gap reconnects from the contiguous watermark and ignores duplicates”. It sends sequence 2 before 1 and requires the client to remain at sequence 0. [M01](#m01--accept-a-gap-in-the-client).
- **Client text boundary — partial.** `packages/model/src/apply.test.ts:359` — “R-24: text hash conflicts, missing keys, parts, edges and injected text engines” checks address routing and a stub engine. `packages/shared-client/src/text.ts` `bindText` sends `text.replaceIf`. Add a `packages/shared-client` test for real `text.edit`/engine-state replay of two fields on one node, asserting independent updates and an unchanged structural record.
- **Server — uncovered.** In `apps/server`, submit two structural changes in one room, assert contiguous server-assigned commit sequences and replay equality, then exercise two Yjs fields on one node and verify updates affect only the addressed field. Use the real authority and its field state.

## 2. Engine-independent public types

- **Break.** Expose a live Yjs document on `TextEditOp` in `packages/model/src/wire.ts`, which `packages/model/src/index.ts` publicly re-exports. An indirect break would expose the Konva stage through `StageBinding` in `packages/konva/src/stage.ts` and make `BoardProviderProps` in `packages/react/src/contracts.ts` expose that binding through the allowed renderer dependency.
- **Direct imports — covered.** `tools/eslint/boundaries.test.js:32` — “rejects: model imports yjs types”; `tools/eslint/boundaries.test.js:41` — “rejects: session imports yjs”; `tools/eslint/boundaries.test.js:50` — “rejects: editor imports konva package”; `tools/eslint/boundaries.test.js:69` — “rejects: react imports yjs”; `tools/eslint/boundaries.test.js:140` — “rejects: import type expression”; `tools/eslint/boundaries.test.js:226` — “enforces boundaries and bans suppressions in packages/model/src/index.ts”. The first group uses synthetic lint input. The real public source mutation was rejected by the root `npm run lint` command. [M02](#m02--leak-yjs-from-a-public-model-contract).
- **Full public type surface — partial.** In the copy, adding `nativeStage?: Konva.Stage` to `StageBinding` and `stageBinding?: StageBinding` to the public React props still let `npm run lint` exit 0. Add one TypeScript compiler API test in the root tooling package (`tools/eslint/`) that walks the exported declaration type graph of `model`, `session`, `editor`, and `react`, including inferred return types and aliases through allowed packages. Assert that no reachable library declaration originates in Konva or Yjs.

## 3. No module-level mutable client state

- **Break.** Hoist `viewState` from `createEditor` in `packages/editor/src/create-editor.ts`. Pan or select in one editor and the other now reads the same camera and selection.
- **Verdict — partial.** `packages/editor/src/create-editor.test.ts:8` — “hard rule 3, D-05: two editors on one session have independent view, preview, tools and registrations; disposing one leaves the other working” checks isolation of camera and selection and survival of the other editor. `apps/demo/e2e/split-views.test.ts:12` — “D-05: split views share edits and isolate selection, camera, shortcuts and disposal” checks the mounted UI. `plugins/kanban/src/kanban-ui.test.tsx:365` — “hard rule 3: two surfaces on one page cannot reach each other's buttons” covers focus targeting. [M03](#m03--share-editor-view-state).
- **Smallest closing check.** Add a client-source AST/lint test in the root tooling package (`tools/eslint/`) that rejects module-scope writable bindings and mutable `Map`, `Set`, and weak collections used as client instance state. Include an editor-keyed module map fixture, since runtime isolation tests can pass when that map keys correctly.

## 4. Cleanup and repeat-safe disposal

- **Break.** The cleanup returned by `registerPainter` in `packages/editor/src/registry.ts` forgets to delete the painter. A subscriber leak would occur if `createViewPresence` in `packages/react/src/presence.ts` returned a `subscribeFollow` cleanup that left its callback registered.
- **Verdict — partial.** `packages/editor/src/registry.test.ts:226` — “TASK-35: registerPainter enforces manifest/namespace/CONFLICT, safe double cleanup, and rollback on failure” invokes and repeats cleanup before checking the lookup. `packages/editor/src/create-editor.test.ts:39` — “hard rule 4: double cleanup and double dispose are safe; after dispose no listener fires”. `packages/local/src/local.test.ts:289` — “arch p8: close drains writes, is idempotent and normalizes close-time failure to UNAVAILABLE”. [M04](#m04--leave-a-painter-registered).
- **Smallest closing check.** In `packages/react`, subscribe two listeners to `subscribeFollow`, remove one twice while the provider remains mounted, then change Follow. Assert the removed listener stays silent and the other fires. This closes that uncovered subscription path without a full-provider teardown masking the leak.

## 5. Stable IDs for nodes, parts, ports and edges

- **Break.** In `plugins/rack/src/rules/shapes.ts` `shape`, expose the slot `"0"` instead of the semantic `"center"` port. In `packages/konva/src/scene-index.ts`, `endpointPoint` could resolve a bound edge by array position and retarget it when a shape lists its ports in a different order.
- **Verdict — partial.** `plugins/rack/src/rules/rack.test.ts:200` — “hard rule 5 U-07: object definitions use stable metadata keys and stable attachment ports”. `plugins/kanban/src/kanban-ui.test.tsx:186` — “U-03: inspector exposes card fields and writes the checklist item by stable ID”. `packages/editor/src/object-commands.test.ts:252` — “E-06: duplicate remaps internal edges and frees outside endpoints”; `packages/editor/src/object-commands.test.ts:292` — “hard rule 5: input id permutation preserves resulting scene”. [M05](#m05--expose-a-port-slot-as-identity).
- **Smallest closing check.** In `packages/konva`, bind an edge by ID to the second of two distinct ports on a test shape, reorder the ports without changing their IDs or locations, then assert the indexed edge endpoint and edge ID are unchanged.

## 6. Drag preview and history

- **Break.** `setPreview` in `packages/editor/src/create-editor.ts` calls the real `Session.submit` with preview poses as `node.place` operations during pointer movement. The single release write is no longer the only write from the gesture.
- **Verdict — covered.** `packages/editor/src/create-editor.test.ts:110` — “hard rule 6: a tool that previews for 50 moves and then commits causes exactly one submit; cancelled after 50 moves causes none and leaves preview() null”. `packages/konva/src/render-plan.test.ts:67` — “hard rule 6: preview moving node changes plan and leaves scene deep-equal”. `apps/demo/e2e/stage.test.ts:9` — “arch p7, D-03, E-01, hard rule 8: canvas, atomic drag, persistence, anchored zoom and durability” checks one durable write for a core drag. `apps/demo/e2e/kanban.test.ts:72` — “U-03, hard rule 6: Escape cancels a preview and a later drag reorders one column”. [M06](#m06--submit-preview-placements).

## 7. IME drafts and input identity

- **Break.** The `onInput` handler in `packages/react/src/text-input.ts` `bindTextInput` forwards an intermediate composition value to the text binding. Remounting `FieldEditor` in `packages/react/src/board.tsx` on every scene revision would also drop the native composition and caret.
- **Verdict — covered for application behavior.** `packages/react/src/canvas.test.tsx:115` — “hard rule 7: position and rerenders preserve textarea identity, focus and render-only masking”; `packages/react/src/canvas.test.tsx:133` — “E-05: IME draft survives a remote prefix and commits once from anchored selection”. `packages/react/src/inspector.test.tsx:64` — “hard rule 7: text field input keeps DOM node across remote change to node”. `plugins/kanban/src/kanban-ui.test.tsx:224` — “U-03, hard rule 7: a remote move keeps the IME input and selection intact until confirmation”. These checks use synthetic composition events. [M07](#m07--submit-an-intermediate-composition).

## 8. Durability before Saved or Synced

- **Break.** In `packages/local/src/idb.ts`, `runTx` resolves a write when the body resolves, before IndexedDB fires `complete`. In `packages/shared-client/src/shared-adapter.ts`, `replay` could finalize on an ACK without its authoritative commit prefix, clearing pending UI state too soon. `saveLabel` in `packages/react/src/board-chrome.tsx` consumes these statuses.
- **Client — covered.** `packages/local/src/idb-backend.test.ts:271` — “hard rule 8: applyTransaction does not resolve until transaction oncomplete fires”. `packages/shared-client/src/shared-adapter.test.ts:121` — “arch p14: ack first cannot settle alone, later delivery converges” and “arch p14: commit first cannot settle alone, later delivery converges”. `packages/react/src/chrome.test.tsx:62` — “hard rule 8: the header follows live durability, tab-only, connection and read-only states”. [M08a](#m08a--resolve-an-indexeddb-write-early) and [M08b](#m08b--settle-on-ack-before-the-commit-prefix).
- **Server ACK durability — uncovered.** In `apps/server`, hold the real database commit at its transaction boundary. A submitting client must receive neither a success ACK nor a commit broadcast until the hold is released. Abort once and confirm that neither success signal occurs and the durable head stays unchanged.

## 9. Retry deduplication and digest comparison

- **Break.** In `packages/local/src/adapter.ts`, `makeSession`'s `submit` returns the cached receipt without comparing the payload digest. At the shared authority boundary the equivalent break is looking up by transaction ID alone, or treating an old ID as new after a process restart. `createAuthority` in `packages/shared-client/src/testing/authority.ts` simulates retry behavior in memory.
- **Client retry and local deduplication — partial.** `packages/local/src/local.test.ts:236` — “hard rule 9: same id returns original receipt and reopened journal prevents id reuse”; `packages/local/src/local.test.ts:345` — “hard rule 9: op digest ignores object key order, retains array order and caches synchronous rejection”. `packages/shared-client/src/shared-adapter.test.ts:145` — “TR-46 failure 1: lost ack after own commit retries the identical transaction with a fresh ticket”. These cover local persistence and same-payload retransmission to the fake authority. Add a `packages/shared-client` test at `SharedSession.submit` that retries with changed operations and changed dependencies under the same ID, asserts `ID_REUSE`, and checks that no second frame leaves the adapter. [M09](#m09--reuse-a-local-receipt-for-another-payload).
- **Server — uncovered.** In `apps/server`, drop the first ACK of a committed submit, reopen the server against the same database, and retry the same body. Require the original sequence and one log row. Then send a different payload with the same ID on that board and require `ID_REUSE`. Submit the same ID on a second board and require an independent commit. This pins both digest comparison and the `(boardId, txnId)` scope.

## 10. Trusted revalidation and authoritative confirmation

- **Break.** In `packages/rules/src/pipeline.ts`, `runTransaction` admits raw `field.set` for a command-only property by dropping the `planned` guard. A server could bypass the same pipeline and apply the proposed ops directly, or acknowledge an optimistic client receipt as a confirmed outcome.
- **Client and reusable rules — partial.** `packages/rules/src/pipeline.test.ts:33` — “hard rule 10: raw command-only writes fail, trusted plans pass, read-only never passes”. `plugins/org/src/rules/rules.test.ts:148` — “hard rule 10: raw managerId write is command-only”. `plugins/architecture/src/rules/rules.test.ts:306` — “hard rule 10: raw edge.put cannot create incompatible endpoints or invalid edge metadata”. `packages/shared-client/src/shared-adapter.test.ts:121` — “arch p14: commit first cannot settle alone, later delivery converges” distinguishes commit from confirmation. For a client integration check, render the header in `apps/demo` with the shared adapter, hold the ACK for an optimistic write, and assert that the receipt and commit alone leave the header pending. Release the ACK and require Synced. [M10](#m10--allow-raw-command-only-writes).
- **Server — uncovered.** In `apps/server`, send wire `submit` frames directly for the same protected field as both an editor and a viewer, bypassing local command preflight. Require a server rejection, unchanged head and scene, and no success ACK or broadcast. Send the corresponding authorized domain command as a positive control and require a durable commit and ACK.

## 11. Preserve unknown plugin data

- **Break.** `writeNativeFile` in `packages/export/src/native.ts` serializes a whitelist of recognized scene keys, dropping opaque archive payloads. Similarly, `copyPlan` in `packages/editor/src/object-commands.ts` could project a node through known shape defaults and lose opaque node data.
- **Verdict — partial.** `packages/model/src/validate.test.ts:92` — “hard rule 11: unknown plugins and arbitrary props survive without port validation”. `packages/export/src/native.test.ts:77` — “A-01: native round-trip preserves unknown fields, part IDs, relationships and deduplicated asset bytes”. `apps/demo/e2e/files.test.ts:143` — “A-01, P-05: imported image bytes and unknown plugin data survive edits and raster export”. The browser test checks exact equality of the imported plugin node after an unrelated save and reload, and checks visual export fallback. [M11](#m11--whitelist-native-scene-keys).
- **Smallest closing check.** In `apps/demo`, use the imported unknown-type fixture in a copy flow through the actual editor. Compare the copied opaque node, part and edge payloads to the originals after save/reopen and native re-export, allowing only the intentional ID, endpoint and placement changes.

## 12. Non-drag alternatives and 44 × 44 CSS px phone targets

- **Break.** Drop the `PoseField` inputs in `packages/react/src/panels.tsx` and leave placement available only through dragging. In `packages/react/src/phone-styles.ts`, reduce `phoneCss`'s `--phone-target` below the theme minimum.
- **Verdict — partial.** `packages/react/src/inspector.test.tsx:40` — “editing x in inspector submits one node.place; invalid input not submitted and shows error”. `apps/demo/e2e/kanban.test.ts:4` — “U-03, hard rules 6 and 12: drag and Move to each submit one move and update WIP”. `apps/demo/e2e/a11y.test.ts:277` — “TASK-38 Q-02, Q-06: every interactive element at 390x844 phone width is >= 44x44 CSS px” checks start, blank canvas, and More sheet. `apps/demo/e2e/phone.test.ts:6` — “product p8, Q-02: phone pans, selects, moves, connects, edits and sizes its controls”. `apps/demo/e2e/rack-fab-regressions.test.ts:432` — “fab phone sheet allows equipment search at actual narrow breakpoint” reaches the Fab position field and reads its value. [M12](#m12--shrink-the-phone-target).
- **Smallest closing checks.** In `apps/demo`, extend the 390 × 844 Fab phone sheet test to change X through the form, confirm the placement and assert the same settled pose as the corresponding drag. Measure the form and its confirmation targets during the same walk. Extend that pattern to each remaining drag and plugin sheet, including role-based targets such as `option`. Freehand is exempt from the non-drag comparison.

## Mutation evidence

I ran each mutation independently against a disposable copy of `e21be21` under `/tmp` with copied dependencies. Each command below exited 0 on the baseline and exited 1 with the listed mutation. The quotes are excerpts of the failing runs. The tests and tooling in the repository were unchanged.

### M01 — Accept a gap in the client

In `SharedSession.drain`, use the first buffered commit for the initial lookup instead of `tail.commits.get(this.seq + 1)`. The client advances straight to 2.

```sh
npx vitest run packages/shared-client/src/shared-adapter.test.ts -t 'a live sequence gap reconnects'
```

```text
 FAIL  packages/shared-client/src/shared-adapter.test.ts > R-13: a live sequence gap reconnects from the contiguous watermark and ignores duplicates
AssertionError: expected 2 to be +0 // Object.is equality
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
