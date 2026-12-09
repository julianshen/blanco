# TASK-138 — Frames and canvas

Base `8d6b663`. The item commits, in brief order, are `2260e96`, `75f7096`, `3a13b2a`, `8d2703a`, `cc32d2d`, `b4fb549` and `8657299`. Follow-up commits cover the actual stage traversal, four existing frame-selection gestures, long-sticky SVG parity and fixed-height text in the 10k fixture. The stage edits concern frame titles, their hover state and the selected-frame border. The PNG painter and preview-edge path were outside this change.

## Results

| Item                  | Before and after                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P6 stacking           | A sticky above a frame left 124 title-colour pixels visible on the base. The branch leaves zero. The stage unit test checks the actual Konva draw order. Each frame paints its own title at screen-size typography.                                                                                                                                                                  |
| P6 hover              | The base produced zero primary-colour title pixels on hover. Moving onto the outside title or empty interior now paints the title with `text.primary`. Moving away restores the resting colour.                                                                                                                                                                                      |
| P6 marquee            | Starting ten units inside the top edge used to move the frame. The same drag selects the enclosed rectangle and leaves the frame pose unchanged. An outside title or selected border can still grab the frame.                                                                                                                                                                       |
| Screenshot 133        | Copying a frame and pasting it at the pointer paints its title above the pasted frame on both the base and the branch. In the review sequence (`035-text.mjs`, `036-text2.mjs`), “Q3 planning notes” came from the Text tool. Screenshot 133 shows a multi-object selection. The added browser test specifically checks the pasted frame's own title.                                |
| P9 export             | Fixed-height text, rectangle, ellipse and diamond labels share width, line height, line cap and final ellipsis across canvas and SVG. PNG uses this SVG. Downloaded SVG and the live canvas also agree line for line on a long sticky. Sticky bodies retain R-28 G-14's grow-down behaviour, including the last word. This differs from the brief's example of an ellipsised sticky. |
| P13 editor            | The shape label's painted ink moved toward the upper-left when editing began. The pixel test checks the centre before and after double-clicking. Rectangles, ellipses and diamonds now centre the editable field in the painted box.                                                                                                                                                 |
| P15 named connections | Touching stickies produced a zero-length connection. Named connections prefer a pair with space for the arrow and endpoint handles, including fully overlapping objects. Explicit ports retain their identity. A browser test measures the target text's start edge and the resulting connector's screen length.                                                                     |
| M10 phone Fit         | At the same fallback camera the sticky text appeared and the rectangle label disappeared. A shared projected-font-size threshold now governs both. Unit tests straddle the threshold.                                                                                                                                                                                                |

## Regression evidence

The focused file is `apps/demo/e2e/frames-canvas-task138.test.ts`. On `8d6b663`, seven cases failed and the pasted-frame case passed. The latter already behaved correctly on the base. All pixel assertions poll the rendered result. The baseline screenshots use a failure hook and soft assertions on export so both images can be captured.

| Mutation                                       | Test that detects it                                                               |
| ---------------------------------------------- | ---------------------------------------------------------------------------------- |
| Add the frame title to the overlay again       | Stage cache returns `Above, Below` instead of `Below, Above`.                      |
| Restore the interior hit strip                 | The core section geometry test reports a hit at interior y = 16.                   |
| Use resting ink during hover                   | The browser cannot find primary-colour pixels over the hovered title.              |
| Paint the title below the frame                | The pasted-frame browser test cannot find the pasted title above its top edge.     |
| Return every wrapped line regardless of height | The shallow-label SVG contains hidden words and loses its ellipsis.                |
| Disable the centred editor wrapper             | The browser finds the editing ink outside its original centre.                     |
| Ignore port shortfall                          | Touching and coincident port tests return length zero against the 24-unit minimum. |
| Centre the destination list                    | The real destination text's left edge misses the button padding.                   |
| Restore the previous detail rule               | Shape labels disappear at zooms 0.25 and 0.35 in the render-plan test.             |

Before and after captures are under `/tmp/blanco-task138-frames-evidence/`. Each pair has suffixes `-before.png` and `-after.png`. Desktop (1440 × 900): `title-order`, `title-hover`, `frame-marquee`, `pasted-frame`, `export-crop`, `shape-label-editor`, `touching-connector`. Phone (390 × 844): `phone-fit`. The export screenshot shows the downloaded SVG.

## Gate

| Command                                   | Result                                                                      |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check`      | Format, lint and typecheck passed. All 1,620 tests passed across 169 files. |
| `npm run e2e -w apps/demo -- --workers=3` | 448 passed in 7.5 minutes.                                                  |
| `npm run e2e:shared -w apps/demo`         | 33 passed in 8.1 minutes.                                                   |
| `npm run e2e:offline -w apps/demo`        | 4 passed in 12.2 seconds.                                                   |

The focused file passed all eight cases in 19.4 seconds. All browser suites ran on Linux (friday), without retries. The remote checkout used ports 4538 and 4539 and a regenerated seed-39 fixture. The before/after images and raw logs are in the evidence directory above.

---

## Earlier TASK-138 — Connector editing

The original patch was based on `8bcbeb7`. Each gate ran in a disposable detached worktree. The connector bar and TASK-136 keyboard dispatch now share `core.node.delete`. TASK-137 owns the Select gesture, which still receives pointer sequences outside selected connector handles.

## Integration with TASK-136 on `b2a05b4`

The v2 patch is based on `b2a05b4`. Keyboard Delete, Backspace and Cut use the existing TASK-136 dispatch. The shared helper now sends every selected ID to one `core.node.delete` command. It uses the same command for node-only, edge-only, and mixed selections.

The new real-input test creates two stickies, a connector between them, and a connector with two free ends. It checks that Cmd/Ctrl+A selects all four IDs, Delete empties the scene in one write, and a single Cmd/Ctrl+Z restores all four original IDs. On `b2a05b4` with the original TASK-138 patch, the standalone connector survived Delete. The node-only filter mutation reproduces that failure. The focused commands were:

```sh
npm run e2e -w apps/demo -- connector-gestures --grep 'Select all and Delete'
npm run e2e -w apps/demo -- connector-gestures
```

See `v2-red.log`, `v2-green.log`, and `v2-mutation.log` in the evidence directory. The full browser run captured `N4-select-all-deleted.png` and `N4-select-all-undo.png`.

## Original changes on `8bcbeb7`

- **N4.** A selected connector offers **Delete** in its selection bar. The shared object-delete command accepts edge IDs alongside node IDs and clears the deleted selection. Deleting one connector writes once and Undo restores its original ID and endpoints.
- **N11, hard rule 6.** Dragging a selected endpoint previews the candidate path. Release binds to a compatible port within the hit radius or places a free endpoint in world coordinates, with grid snapping when enabled. The moved end becomes pinned. The opposite end retains its own routing mode. The drag commits one `edge.put`, and cancellation discards the preview.
- **N12, G-22 and C-04.** Core’s endpoint disposition removes an attached core connector when a node is removed. The rule pipeline expands the node deletion and connector removal into one atomic write, with an inverse restoring the original node and edge IDs. Plugin relationships continue to use their owning domain’s endpoint disposition.
- **N15, E-04.** Connecting through node bodies enables automatic ports. Konva, hit testing, search targets, the inspector and SVG use the same port-pair calculation as the creation preview. It prefers a route that exits both attached shapes outward, then minimizes path length. A direct port pick or explicit endpoint edit pins that end. Existing connectors with no automatic-port properties retain their stored port choices, since the old format used the same representation for explicit and body-picked ports.

### N12 specification basis

[Document model (architecture p5)](../../specs/architecture.md#document-model-p5) says domain rules may free the endpoint or remove the relationship. [Commands](../../specs/architecture.md#commands-p9) specifies that delete follows plugin endpoint rules. The source architecture text, p10, additionally says “Shortcuts, object menus and action panels share an entry point” and “Deletion follows plugin endpoint rules.” The [command contract](../../specs/contracts.md#commands-and-the-operations-they-produce) assigns endpoint disposition to `DomainRules.onTargetRemoved`. [C-04](../../specs/product.md#collaboration) defines personal Undo by author action.

The p11 [design guide](../../design/guide/whiteboard-ui-guide.txt) illustrates freeing an attachment on deletion. [Bug round 2, TASK-138 N12](../BUG-ROUND-2.md#task-138-connectors-codex) explicitly chooses removal for core connectors under the architecture’s domain-rule allowance. Plugin-owned relationships continue to use their plugin’s rule.

## Test-first and mutations

The browser tests use Playwright mouse and keyboard input on the rendered canvas. Snapshot, write-count and canvas-pixel reads assert the outcomes.

```sh
npm run e2e -w apps/demo -- connector-gestures --grep 'N4|N11|N12|N15'
```

| Bug | Red on `8bcbeb7`                                                                         | Single mutation and result                                                                         |
| --- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| N4  | The selection bar had no Delete button.                                                  | Omitted explicit edge removals from `core.node.delete`. The line stayed in the scene after Delete. |
| N11 | The end remained at its starting Y coordinate after the drag.                            | Discarded the endpoint drag at release. The endpoint stayed put.                                   |
| N12 | Deleting the node left a connector with a free end.                                      | Restored the former core `free-endpoint` disposition. One edge remained after Delete.              |
| N15 | The selected endpoint handle was absent from the nearer side after moving the rectangle. | Forced stored ports in the scene index. The same handle assertion failed.                          |

The red run reported four failures. Each mutation run reported one failure and its code was put back in the same disposable worktree. The first unmutated connector-file run reported ten passes. See `red.log`, `green.log`, and `mutation-N*.log` under `/private/tmp/blanco-task138-evidence/`.

## Screenshots

Under `/private/tmp/blanco-task138-evidence/`:

- `N4-connector-delete-action.png`
- `N11-endpoint-reattached.png` and `N11-endpoint-free.png`
- `N12-deleted-node-and-connector.png` and `N12-undo-restored-node-and-connector.png`
- `N15-shortest-ports-after-move.png`

## Gate on `8bcbeb7`

Fetched the locked dependencies with `npm ci`. The full check’s first unit run found one pre-existing E-04 assertion for freeing a core endpoint. The revised assertion checks that the core edge is removed and still verifies that the editor submits only the descendant and parent node removals.

| Command                                               | Result                                                           |
| ----------------------------------------------------- | ---------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check`                  | Format, lint, typecheck and 1,507 tests across 155 files passed. |
| `npm run e2e -w apps/demo -- --workers=3 --retries=1` | 282 passed.                                                      |
| `npm run e2e:shared -w apps/demo`                     | 31 passed.                                                       |
| `npm run e2e:offline -w apps/demo`                    | 4 passed.                                                        |

Default and offline used ports 4540 and 4541. Shared allocated its own loopback ports. The final Playwright logs are `default.log`, `shared.log`, and `offline.log`. Port config changes and the supplied perf fixture are outside the patch.

## Gate on `b2a05b4`

| Command                                               | Result                                                            |
| ----------------------------------------------------- | ----------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check`                  | Format, lint, typecheck, and 1,507 tests across 155 files passed. |
| `npm run e2e -w apps/demo -- --workers=3 --retries=1` | 288 passed.                                                       |
| `npm run e2e:shared -w apps/demo`                     | 31 passed.                                                        |
| `npm run e2e:offline -w apps/demo`                    | 4 passed.                                                         |

The integration gate used a fresh detached worktree with `npm ci`, and the browser suites started after the check completed. The logs are `v2-check.log`, `v2-default.log`, `v2-shared.log`, and `v2-offline.log` in the evidence directory. Default and offline used ports 4540 and 4541. The v2 patch excludes the scratch port edits and the perf fixture.

## File list

```text
apps/demo/e2e/connector-gestures.test.ts
docs/tasks/reports/TASK-138-codex.md
packages/editor/src/connector-routing.ts
packages/editor/src/index.ts
packages/editor/src/object-commands.test.ts
packages/editor/src/object-commands.ts
packages/editor/src/search.ts
packages/export/src/svg.ts
packages/konva/src/connector-endpoint-drag.ts
packages/konva/src/scene-index.ts
packages/konva/src/stage.ts
packages/react/src/board-clipboard.ts
packages/react/src/board.tsx
packages/react/src/connection-inspector.tsx
packages/react/src/connector-gesture.ts
packages/react/src/selection-bar.tsx
packages/rules/src/core/rules.ts
```
