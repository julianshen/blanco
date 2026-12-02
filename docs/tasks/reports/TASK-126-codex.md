# TASK-126 connector fixes

## Behaviour

- The Connector tool attaches by drag or two clicks. Hovering over a source shows eligible ports;
  picking a port fixes that side, and picking the body lets the tool choose a side facing the
  other end. Blank canvas supplies a free endpoint. An active preview is dashed and highlights
  the receiving object and port. Escape returns to Select. Move, hover and cancel frames stay
  out of the transaction history (G-21, hard rule 6).
- Bound ends resolve against the current object size and world transform. On deletion, the core
  connector uses the final live port location when freeing an end. Undo restores the object and
  its original attachment with the same IDs. The browser regression exposed a local history
  failure where Undo rejected the deleted object's ID as tombstoned. The fix, now under
  coordinator review, exempts only IDs deleted by the recorded transaction or contiguous group
  that a verified Undo reverses on a single-user local board. Ordinary submissions still
  enforce tombstones. This local behavior is consistent with the server's verified same-epoch
  reset. R-25 defers a wire-level deletion restore operation (G-22, hard rules 5 and 10).
- New core connectors use a solid 2-unit stroke and an open destination arrow. Straight and
  elbow hit testing follow the painted segments, with a 12 CSS px target for mouse and 44 CSS
  px for touch. Selected endpoints are marked on the canvas. The inspector still provides
  explicit endpoint edits (G-22, G-24, hard rule 12).
- Desktop and phone **Connect to…** start from the selected object. Choose a target on the
  canvas or choose its name in a frame-grouped list. Confirmation selects the link, moves focus
  to its accessible representation and announces the source and target. Pointer selection
  works with the demo's custom Select tool as well as the built-in Select tool.

## Verification

The red copy used commit `5245901` plus the browser test. All seven cases failed. The final green
copy used `35cf143` plus the listed implementation and test files. It excluded concurrent
work, used ports 4462 and 4463 for the default and offline suites, and used ephemeral ports for
shared. The copies included the repo's local browser fixture. Playwright used Chromium
with a 1440 × 900 desktop viewport and an emulated 390 × 844 touch viewport.

| Test journey                                                                         | Failure on `5245901`                                                                                                                       |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Drag between object bodies and move the source                                       | The final baseline test found no source port on hover. Earlier runs also found no receiving preview and two free ends after the drag.      |
| Click two bodies and cancel with Escape                                              | The completed link had two free ends.                                                                                                      |
| Click five pixels from the thin stroke                                               | The selection stayed empty.                                                                                                                |
| Confirm a named target entirely by keyboard after selecting the source               | The keyboard command produced no named dialog.                                                                                             |
| Move the destination, delete using the selection menu and Undo                       | The freed end stayed at y=420 instead of moving to y=580. After the port fix, the same test exposed the local history tombstone rejection. |
| Use Connect to… and tap near the stroke on phone                                     | The connector toolbar had no Choose by name button.                                                                                        |
| From Connect to…, click the intended destination and resize it through the inspector | The single canvas click produced no attached connector.                                                                                    |

| Mutation                                                        | Browser result                                                           |
| --------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Resolve bound endpoints from their stored fallback after a move | The moved line's new midpoint had alpha 0. Exit 1.                       |
| Reduce connector hit testing to the two-pixel stroke            | The click at five pixels from the line left the selection empty. Exit 1. |

| Command                              | Final result                                                                                   |
| ------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check` | Formatting, lint and type checks passed. 1,465 tests passed across 145 files on retry, exit 0. |
| `npm run e2e -w apps/demo`           | 253 passed in 6.1 minutes, exit 0                                                              |
| `npm run e2e:shared -w apps/demo`    | 31 passed in 4.4 minutes, exit 0                                                               |
| `npm run e2e:offline -w apps/demo`   | 4 passed in 24.2 seconds, exit 0                                                               |

Each browser suite used a distinct scratch output directory. The browser runs used the final
production code. The repository check was rerun after aligning two existing unit assertions
with the live-port and open-arrow behavior. The focused unit run passed all 36 tests in those
two files. Full logs are in `/private/tmp/blanco-task126-evidence/`.

One full unit run reached 1,464 passes and hit the 15-second timeout in the existing room
presence case. All five tests in `apps/server/src/presence.test.ts` passed immediately in an
isolated rerun. The presence code and test are the base versions.

## Review follow-up

The local Undo tests exercise node and edge restoration with the original IDs and records.
They verify that ordinary `node.add` rejects the deleted ID both before and after an unrelated
Undo. A persisted journal case checks the exemption for a single transaction and a contiguous
group. An earlier deletion with the same group label stays outside the group because a separate
transaction intervenes.

`npm test -- packages/local/src/undo-delete-restore.test.ts` passed all four cases. In the
disposable copy, granting Undo all journal-recorded deletion IDs made the scope test fail.
The actual exemption set contained `older` and `single` where the test expected only
`single`. The mutation exited 1 with one failure and three passes.

The patch is based on `5d4a068`. Its overlay includes the file list below. The browser test
ports and copied perf fixture are specific to the disposable gate.

| Command on the rebased overlay       | Result                                                                                |
| ------------------------------------ | ------------------------------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check` | Formatting, lint and type checks passed. 1,475 tests passed across 149 files, exit 0. |
| `npm run e2e -w apps/demo`           | 254 passed, exit 0                                                                    |
| `npm run e2e:shared -w apps/demo`    | 31 passed, exit 0                                                                     |
| `npm run e2e:offline -w apps/demo`   | 4 passed, exit 0                                                                      |

The rebased runs used ports 4472 and 4473 for the default and offline suites, respectively.
The shared suite allocated ephemeral ports. Command output is in the `review-*.log`
files under `/private/tmp/blanco-task126-evidence/`.

## Screenshots

- [Before moving the sticky](/private/tmp/blanco-task126-evidence/connector-before-move.png)
- [After moving the sticky](/private/tmp/blanco-task126-evidence/connector-after-move.png)
- [Attached connector selected with endpoint handles](/private/tmp/blanco-task126-evidence/connector-selected.png)

## File list

- `apps/demo/e2e/connector-gestures.test.ts`
- `docs/tasks/reports/TASK-126-codex.md`
- `packages/editor/src/contracts.ts`
- `packages/editor/src/object-commands.test.ts`
- `packages/editor/src/object-commands.ts`
- `packages/geometry/src/connector-path.ts`
- `packages/geometry/src/index.ts`
- `packages/konva/src/hit-test.ts`
- `packages/konva/src/painters.test.ts`
- `packages/konva/src/painters.ts`
- `packages/konva/src/stage.ts`
- `packages/local/src/undo.ts`
- `packages/local/src/undo-delete-restore.test.ts`
- `packages/react/src/board-provider.tsx`
- `packages/react/src/board.tsx`
- `packages/react/src/chrome-actions.ts`
- `packages/react/src/connector-gesture.ts`
- `packages/react/src/connector-targets.tsx`
- `packages/react/src/phone-geometry.ts`
- `packages/react/src/phone-interaction.ts`
- `packages/react/src/phone-toolbar.tsx`
- `packages/react/src/selection-bar.tsx`
- `packages/rules/src/core/connector.ts`
- `packages/rules/src/pipeline.ts`

In the editor the changes are the connector preview type and `core.edge.connect` branch. In
Konva the changes cover connector hit testing, paint, overlay, and pointer selection. In React
the shared host files carry the connector registration and Select-tool binding. The text tool,
resize handles and insert paths belong to TASK-127.
