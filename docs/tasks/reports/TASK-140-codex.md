# TASK-140 · Copying and connector ends

Based on `256b87167af41e2867804df31cc4e61fbd37a73c` in a detached worktree. The patch includes the accepted R-30 owner ruling on E-06 (product p5, arch pp5 and 10).

## Behaviour

- **M1, copy scope.** Duplicate and the Blanco clipboard fragment use the same inclusion rule. An explicitly selected edge travels with the copy, as does an internal edge between two copied nodes. A single selected sticky leaves an unselected external connector behind. Descendants count as copied nodes. Outside ends on selected edges use the current routed port position at copy time, including when a target has moved since the edge was written. Paste translates those free points with the fragment.
- **M1, placement and feedback.** Duplicate and fragment paste search around the source using `freeInsertPose`, the copied bounds, sibling obstacles and the visible world rectangle. They prefer a visible free spot. When none fits, the camera reveals the clear destination. Explicit template insertion still honours its requested anchor, and the normal submit pipeline still checks plugin edge rules. I found no separate object-library copy path. The desktop and phone Duplicate notices count the command’s affected objects, including automatically copied internal edges.
- **M2.** During an endpoint drag, the topmost hit shape can receive the end through its body. A body drop uses the same automatic port-pair resolver as a new connector. A specific port stays pinned. The preview and release share the same target calculation, including port direction/version checks and inherited locks. The receiver’s transformed bounds use an `action.primary` outline. Moving the pointer leaves the scene and history alone. Release submits one reattach command.

## Regression evidence

The tests create and move objects with pointer input and use the actual keyboard, menu and system clipboard. Snapshot and write counters are read-only observations. Canvas pixel assertions poll for the next draw.

| Command or journey                                                                        | Observed on base                                                     | Observed with the fix                                                                                                                                                                                                                      |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `node_modules/.bin/vitest run packages/editor/src/object-commands.test.ts -t 'E-06 R-30'` | Expected 1 copied edge, received 2 on the original three-node scene. | The two copied nodes retain their internal edge. Explicitly selecting the external edge with one node produces a free outside end. The full command file passed all 32 tests.                                                              |
| Cmd/Ctrl+D, Cmd/Ctrl+C/V, More → Duplicate on one connected sticky                        | All three expected 1 edge across the board and received 2.           | Each creates a visible, non-overlapping sticky and preserves the original connector. The menu reports one object. Shift-selecting both original nodes copies three objects including the internal connector, and the notice reports three. |
| Copy an edge alone after moving its target                                                | Clipboard contained bound IDs and an old fallback position.          | The fragment contains the two current free points. Paste moves the edge clear while preserving the vector between those points.                                                                                                            |
| Drag a free end into a rectangle                                                          | Expected a visible outline on the overlay, received alpha 0.         | The outline appears during drag, disappears after release, and the west port is bound automatically in one write.                                                                                                                          |
| Drop on a locked rectangle’s port                                                         | Expected a free end, received a bound end.                           | The locked shape stays unhighlighted and the end stays free. The same journey then drops on a text object with no ports and verifies the same behaviour.                                                                                   |

The first default gate also exposed an existing G-17 check that required the old 24-unit offset on both axes (307 passed, 1 failed). Its replacement creates a sticky, drags it to the right edge and presses Cmd/Ctrl+D. It asserts that the copy clears the original and fits inside the viewport. The replacement failed on the base because the two stickies overlapped.

Browser command for all seven regressions: `npm run e2e -w apps/demo -- connector-gestures.test.ts insert-placement.test.ts -g 'M1 R-30|M2:|G-17 M1'`. All seven failed against the original production tree. The fixed six connector journeys and the right-edge journey also passed in focused runs.

Screenshots in `/tmp/blanco-task140-evidence/` show the three single-sticky copy paths and the live receiving outline: `M1-menu.png`, `M1-paste.png`, `M1-shortcut.png` and `M2-body-hover.png`.

## Mutations

Each mutation ran independently in the disposable copy, using the browser command above with the corresponding test name filter.

| Changed behaviour                                                    | Observed failure                                                              |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Include a connector when either endpoint is copied.                  | All three single-sticky journeys expected 1 edge and received 2.              |
| Replace the free-placement translation with the old 24-by-24 offset. | Cmd/Ctrl+D failed the non-overlap assertion.                                  |
| Count the selected IDs in the desktop Duplicate toast.               | The two-node journey could not find “Duplicated 3 objects”.                   |
| Remove body pickup while retaining explicit port pickup.             | The body-drag journey received outline alpha 0.                               |
| Allow locked targets.                                                | The locked port incorrectly highlighted its receiver, with outline alpha 255. |

## Files

- `apps/demo/e2e/connector-gestures.test.ts`
- `apps/demo/e2e/insert-placement.test.ts` (replaces the superseded 24-unit offset assertion)
- `docs/specs/revisions.md`
- `docs/tasks/reports/TASK-140-codex.md`
- `packages/editor/src/camera-fit.ts`
- `packages/editor/src/commands.ts` (extracts the existing fit calculation for reuse)
- `packages/editor/src/copy-selection.ts`
- `packages/editor/src/index.ts`
- `packages/editor/src/insert-placement.ts`
- `packages/editor/src/object-command-data.ts`
- `packages/editor/src/object-commands.test.ts`
- `packages/editor/src/object-commands.ts`
- `packages/konva/src/connector-endpoint-drag.ts`
- `packages/konva/src/stage.ts`
- `packages/react/src/board-clipboard.ts`
- `packages/react/src/phone-toolbar.tsx`
- `packages/react/src/selection-bar.tsx`

## Full gate

Installed with `npm ci --offline --no-audit`. Generated the default suite’s input with `node tools/perf/generate-board.mjs --preset board --seed 39 --out tools/perf/fixtures/board-39.blanco`. The default suite used port 4540, offline used 4541 and shared allocated ephemeral ports. All suites ran with retries disabled.

| Command                              | Final output                                                        |
| ------------------------------------ | ------------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check` | Format, lint and typecheck passed. 1,513 tests passed in 156 files. |
| `npm run e2e -w apps/demo`           | 308 passed                                                          |
| `npm run e2e:shared -w apps/demo`    | 31 passed                                                           |
| `npm run e2e:offline -w apps/demo`   | 4 passed                                                            |
