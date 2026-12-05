# TASK-144 — sections and canvas geometry

Base `4ff7eae`. The implementation and all tests ran in disposable checkouts. R-31 records the owner's 2026-12-05 decision to grow a full frame downward on Move to frame. Its status is **accepted**.

## Behaviour and regression evidence

| Item | Change                                                                                                                                                                                                                                                                                                                                                     | Failure on the base                                                                                                                                                                                        |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K2   | During a section resize, the preview and commit offset each direct child's local pose by the inverse of the section-origin movement. Nested members travel with their direct parent. The section and children share one transaction. The corner-drag test checks the held preview, the released pose, one write, and both poses after keyboard Undo.       | A member at world (264, 407) moved to (216, 371).                                                                                                                                                          |
| M3   | Move to frame first looks inside the existing section. When full, it adds a row below the members, retaining the gap and bottom inset. Growth and reparenting share one submission and one Undo. Growth preserves the section's local origin. Locked frames, objects too wide for downward growth, and growth outside the geometry domain report a reason. | The destination in the outline was disabled. The fixed test moves the rectangle, checks the exact required height, then undoes both changes. The phone picker also checks the visible locked-frame reason. |
| K11  | After the regular placement search, scan visible gaps between obstacles before panning. When a duplicate does pan, associate the previous camera with its transaction in the editor instance. A successfully applied Undo of that transaction restores the camera. A user pan during asynchronous settlement takes precedence.                             | A 715-unit-wide section had room beside the original but panned to (354.5, −624). When a pan was necessary, Undo left the camera at Y −629.                                                                |
| K12  | Automatic attachment ranks unused ports first, then outward paths and length. New connections and dragged ends use the same allocator, which excludes the edited edge and reads other edges' resolved ports. Explicit port picks remain pinned. Rendering and copying retain the allocated port while its recorded geometry is current.                    | Two automatic connections used one receiving port. The regression creates two connections and then reattaches a third end to the same shape by dragging it onto the body.                                  |
| K13  | Closing a newly click-created text edit fits its pose to the body using the painter's wrapping metrics and padding. The default text width is the maximum. Phone text insertion uses the same sizing when the sheet closes. Drag-created text retains the chosen dimensions. Sizing uses a pose command after the text edit flushes.                       | A short desktop label and a four-letter phone label both stayed 240 units wide. A long desktop paragraph remained 48 units tall.                                                                           |
| M10  | Phone Fit applies the same four-CSS-pixel projected font threshold to text blocks and stickies, using each painter's own font size. Other shapes retain their zoom threshold.                                                                                                                                                                              | Both phone tests read zero glyph pixels in the body interior. Each canvas read runs inside `expect.poll`.                                                                                                  |

The input journeys use mouse drags, keyboard duplication and Undo, typing, and taps on the rendered board and its controls. The existing demo helpers seed fixtures and expose state for assertions. The final focused tests include the locked-frame control.

## Commands and mutations

The default suite used port 4540 and the offline suite used 4541. The shared suite starts ephemeral servers. The additional pristine phone probe used 4541 before the offline suite. The local port substitutions and copied board-39 perf fixture are excluded from the patch.

```sh
# From apps/demo, with the regression tests overlaid on 4ff7eae
../../node_modules/.bin/playwright test -g 'K2:|K11:|K12:|K13:|M3: Move|M10: readable|the Text tool creates on click'
# 9 failed (red-final.log)
../../node_modules/.bin/playwright test phone.test.ts -g 'K13:'
# 1 failed (red-phone.log)
```

Each mutation ran independently. The browser tests ran with `playwright test -g` and the indicated title filter. Each mutant exited 1.

| Filter                                 | Mutation                                          | Observed output                                                                    |
| -------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `K2:`                                  | Omit compensation for direct members              | World position moved from (264, 407) to (216, 371).                                |
| `M3: Move`                             | Omit the grown frame pose from the transaction    | Expected 572, received 420.                                                        |
| `K11: a section copy`                  | Disable the visible-gap scan                      | Expected the original camera, received (354.5, −624).                              |
| `K11: Undo`                            | Disable restoration of the saved camera           | Expected Y 0, received −629.                                                       |
| `K12:`                                 | Give every candidate zero port-usage cost         | Expected two distinct receiving ports, received one.                               |
| `K13:\|the Text tool creates on click` | Skip fitting the created text                     | All three desktop and phone assertions failed. Restoring fitting passed all three. |
| `M10: readable`                        | Use the old zoom threshold for both text painters | Both interior glyph samples returned zero.                                         |

Screenshots in `/tmp/blanco-task144-evidence/` include `K2-resize.png`, `M3-grown.png`, `K11-fit.png`, `K11-undo.png`, `K12-ports.png`, `K13-text.png`, `M10-core.sticky.png`, and `M10-core.text.png`.

## Full gate

The repository check passed formatting, lint, type checking and unit tests. Chromium ran each final suite with its project configuration and no retries.

```sh
VITEST_MAX_WORKERS=3 npm run check
# 1521 tests passed
npm run e2e -w apps/demo
# 333 passed
npm run e2e:shared -w apps/demo
# 31 passed
npm run e2e:offline -w apps/demo
# 4 passed
```

An earlier default run overlapped the addition of the phone fix and timed out in the phone U-04 journey waiting for navigation during a Done tap. I interrupted that preliminary run and started the full gate on the final source. The earlier unit run exposed three mock expectations for the text-tool hook. They now check the auto-width argument as well as the original pose.

## Files in the patch

- `apps/demo/e2e/connector-gestures.test.ts`
- `apps/demo/e2e/frame-full.test.ts`
- `apps/demo/e2e/phone-fit.test.ts`
- `apps/demo/e2e/phone.test.ts`
- `apps/demo/e2e/section-gestures.test.ts`
- `apps/demo/e2e/text-tool-create.test.ts`
- `docs/specs/revisions.md`
- `docs/tasks/reports/TASK-144-codex.md`
- `packages/editor/src/connector-routing.ts`
- `packages/editor/src/create-editor.ts`
- `packages/editor/src/frame-placement.ts`
- `packages/editor/src/index.ts`
- `packages/editor/src/insert-placement.ts`
- `packages/editor/src/select-transform.ts`
- `packages/konva/src/connector-endpoint-drag.ts`
- `packages/konva/src/index.ts`
- `packages/konva/src/painters.ts`
- `packages/konva/src/render-plan.ts`
- `packages/react/src/board-provider.tsx`
- `packages/react/src/canvas-editing.ts`
- `packages/react/src/connector-gesture.ts`
- `packages/react/src/phone-interaction.ts`
- `packages/react/src/text-tool-create.test.tsx`
