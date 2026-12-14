# TASK-161 — Keep selection actions clear of the dock

At 1440 × 900, Align → Top could leave all four selection buttons behind the dock. The placement hook already received the new selection bounds. When all four positions around those bounds were blocked, it switched to a sheet and assigned bottom centre without testing that position. In the demo, the canvas sits in a fixed-position stacking context, so increasing a child's stacking order alone could still leave it behind the dock.

The sheet now searches the available space around board controls, the selection and nearby objects. At each candidate horizontal position it checks the available vertical intervals. The existing observer remeasures when a control appears, disappears or resizes. If every position is occupied, the sheet prioritizes the dock, history, zoom controls and minimap. The bar stays mounted in one portal in its board root. If it must overlap a control or another declared surface, the sheet rises above the intersecting surface and its enclosing stacking contexts.

## Regression evidence

- On `9253867`, the test places two stickies using the toolbar and pointer, Shift-selects them among four neighbouring notes, then chooses Align → Top. Fill, Align, Selection actions and Details overlapped the dock or failed the centre hit-test. The test confirms that the two notes actually aligned before checking the buttons.
- On the fix, the whole selection bar clears the neighbouring stickies. Every visible button clears the four control rectangles and receives the hit at its centre. Clicking Selection actions opens its menu.
- A second journey checks the same bounds and hit targets after Align, Distribute, a nudge, Undo, Redo, opening the minimap, panning, zooming, Fit, resizing the window, selecting Pen and expanding or closing its settings. It verifies that the poses and camera actually change.
- A separate fixture expands the dock to fill the board. The base fails the centre hit-test. On the branch every button remains reachable, and clicking Selection actions opens the crowded-layout dialog. A geometry test checks the choice when every position intersects a control.
- Removing the dock from the measured surfaces on the fixed code reproduces the Align failure. A separate screenshot check during development found that avoiding the dock alone could still cover a neighbouring note. The committed test asserts clearance from those notes too.

The SHA-tagged logs and the 1440 × 900 screenshot pair (`before.png`, `after.png`) are in `/tmp/blanco-task161-evidence/`. Browser work ran in Chromium on Linux with zero retries. The base and mutation logs record the underlying commit; the base had the new test overlaid and the mutation excluded the dock from the obstacle list.

## Initial gate

On 2026-12-14, `bafd5fc` passed `VITEST_MAX_WORKERS=3 NODE_OPTIONS=--max-old-space-size=8192 npm run check` (1,773 tests across 194 files). The three focused browser tests passed. On the exact base the Align and unavoidable-overlap cases failed, and the navigation case passed. Removing the dock from the branch's obstacle list failed the Align case with all four button names.

| Playwright suite on friday                        | Passed |
| ------------------------------------------------- | -----: |
| `npm run e2e -w apps/demo -- --retries=0`         |    568 |
| `npm run e2e:shared -w apps/demo -- --retries=0`  |     36 |
| `npm run e2e:offline -w apps/demo -- --retries=0` |      4 |

## Verifier fix round

The branch includes main at `bd72db5`. At code commit `e394640`, the two low-selection journeys both reach the sheet after Align → Top. The transition journey checks the buttons again after each geometry, history, camera and control change. Expanding Pen settings exposed a separate obstruction in this fixture, so the expanded panel now participates in placement.

| Probe                                                            | Result                                                                                                                                                                                                       |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Crowded transition on `9253867`                                  | Failed the control clearance check after Align. See `review-base-transition.log`.                                                                                                                            |
| Both Align journeys with the dock excluded on `e394640`          | Both failed the control clearance check. See `review-mutation.log`.                                                                                                                                          |
| Resize across a placement change with the old conditional portal | Lost focus on Align. See `review-focus-red.log`.                                                                                                                                                             |
| All five focused journeys on `e394640`                           | Passed. The original focused button and the original focused menu item survive opposite placement changes. A host panel covering the workspace leaves Selection actions clickable. See `review-focused.log`. |

The default geometry tests check the nearest legal position beside overlapping walls in both axes, including reversed obstacle order. The unavoidable-overlap test checks the exact preferred horizontal coordinate.

Both the Mac and friday have the following 1440 × 900 captures under `/tmp/blanco-task161-evidence/`. SHA-256 checksums match across the two machines.

| Capture                   | SHA-256                                                            |
| ------------------------- | ------------------------------------------------------------------ |
| `before.png` on `9253867` | `1780ff014f4b1ef7ceabd7ccc5c5edd5716b0c52dbf94c3fad1fa2aaf37b2274` |
| `after.png` on `e394640`  | `ef9d25d8436d4dfa2159b6464338869aa286e8a2d1e0ece87221a0a5e7bb1117` |

On `e394640`, `npm run check` passed (1,781 tests in 195 files), the full default suite passed (574), and offline passed (4). Shared passed 35 of 36 on two full runs with zero retries. The shared Undo journey passed on `bd72db5` in 26.5 s and timed out on the branch in isolation. The Playwright trace shows the Selection actions button intercepting the click on Show diagram at `shared-server.test.ts:556`. The demo positions that toggle over the canvas without declaring it as an occupied surface. The proposed correction is to mark the canvas-view toggle in `apps/demo/src/example-view.tsx` with `data-blanco-occupied`. The task's write list requires coordinator approval for that file. The comparison logs are `review-shared-main.log` and `review-shared-compare.log`; the trace is `shared-toggle-trace.zip` on friday.

## Approved demo toggle fix

The coordinator extended the write scope to `apps/demo/src/example-view.tsx` for the canvas-view diagram toggle only. Its wrapper now declares `data-blanco-occupied`, so the existing placement logic reserves the toggle's rendered bounds. Local and shared boards use this component.

The shared Undo journey now checks that the visible selection bar and “Show diagram” have disjoint bounding boxes after a remote Undo, immediately before the existing click and diagram-content assertion. On `e394640` with the new assertion overlaid, the rectangles intersected and the assertion failed. On `acec611` the same journey passed in 23.4 s. See `toggle-red.log` and `toggle-green.log` in the evidence directory.

The full shared suite passed all 36 tests and the full default suite passed all 574 on `acec611b045a79f469d9f83f4946d988ab78aee4`, both with `--retries=0`. The tested SHA is the first line of `toggle-shared.log` and `toggle-default.log`.

## Verifier round 3

The selection bar now stays inside `<main>` in a stable canvas host. Tab from the stage passes the four quick-add controls and reaches Fill before the inspector. On `c8708f1`, Fill failed the focus assertion after the fourth quick-add control (`r2-base.log`). The host shares the stage inset, so the initial anchor and measured placement use the same origin. When a surface overlaps the bar, only its direct board ancestor determines the bar’s elevation, capped at 7 below menus and dialogs. The README explains how hosts declare floating controls and panels with `data-blanco-occupied`.

On `e2fcce6`, `npm run check` passed all 1,788 tests across 196 files (`r2-check.log`). Playwright passed all 6 focused cases (`r2-focused.log`), 580 default (`r2-default.log`), 36 shared (`r2-shared.log`) and 4 offline (`r2-offline.log`) with zero retries. Each log in `/tmp/blanco-task161-evidence/` named above starts with its tested SHA.
