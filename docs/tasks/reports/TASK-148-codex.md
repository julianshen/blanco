# TASK-148 — Guides, quick-add and tidy

Base `d447682`. The four implementation commits are `17b2f32` (guides), `e9592fc` (quick-add), `0890a89` (next sticky) and `d4f09e8` (tidy).

## Behaviour

- **X-01.** Move, resize and arrow-key nudges query the view's spatial index for nearby visible siblings. A six-screen-pixel threshold makes snapping consistent across zoom levels. A snapped axis takes precedence over grid snapping. Alt bypasses the guides. Equal spacing draws two measured gaps on the overlay. The gesture commits once on release. The board's personal Alignment guides switch defaults on.
- **X-11.** Four buttons create a blank sibling with the source type, style, dimensions and parent. The placement search skips occupied intervals along the chosen direction. Hover and keyboard focus preview the destination. The desktop top and bottom dots fit in the existing gap to the selection toolbar. Keyboard focus reveals a handle covered by a panel. Phone targets measure 44 × 44 CSS pixels. The optional automatic connector is deferred.
- **X-12.** Ctrl/Cmd+Enter flushes the active sticky text binding, creates the next sticky and opens its editor. An occupied right spot gives way to a free spot below. Typing and creation have separate Undo steps. Plain Enter inserts a line break. The IME owns Enter throughout composition.
- **X-13.** Desktop tidy handles appear for siblings that share a perpendicular band of positive width and have disjoint intervals along the row or column. Dragging a gap bar sets every gap to that bar's starting gap plus the drag distance. Dragging a centre dot reorders at the mean starting gap, keeping the leading edge and perpendicular offsets. Pointer capture keeps the preview local until release. The Spacing field lives in the multi-selection inspector to leave R3-B's menus free. The existing Distribute command remains available. Tidy handles are desktop-only.

## Tests and performance

The focused browser cases in `apps/demo/e2e/guides-quickadd-task148.test.ts` drive mouse, Tab, keyboard, and touchscreen input. The line-pixel assertions use `expect.poll`. The pure tests cover threshold, tie breaking, equal spacing, sibling placement, tidy detection and redistribution.

The seed-39 fixture contains 8,000 nodes and 2,000 edges. The performance case runs four 100-move drags in on/off/off/on order and samples synchronous pointer handling in the page. Median with guides was 1.60 ms and median without guides was 1.60 ms. The measured overhead was 0.00 ms against a budget of 2 ms per move. The corresponding p95 values were 3.50 ms and 2.80 ms.

## Integration

The shared form-control test caught a native number input in the inspector. Spacing now uses the shared Input. In `packages/react/src/canvas.test.tsx`, the existing idle-commit test closes the editor with Escape so its original close, focus and single-write assertions still run. X-12 now assigns Ctrl/Cmd+Enter a new action and tests it separately. The selection handles share lock checks across siblings to avoid rebuilding the node lookup for each selected object.

Three existing browser tests changed their gesture inputs. The swimlane reopen case holds Alt for its exact 30-unit move. The section adoption case also holds Alt to check the exact conversion to section-local coordinates. The multi-selection move case starts in the object body because the centre now has a reorder dot. All three keep their original outcome assertions. Shift-click on a centre dot removes that member from the selection. The connector inspector, zoom, and keyboard tab-coverage tests pass with their original inputs and assertions.

The keyboard handler in `board-chrome.tsx` marks arrow-key moves as nudges so they stop at crossed guides. The personal Alignment guides switch lives in `board-grid.tsx`.

## Exact-base and mutation evidence

On Friday, only the new browser test file and disposable ports were overlaid on `d447682`. All 13 tests failed. The baseline and mutation runs used a 12 s per-test cap for missing controls. The full suites use their configured timeouts and workers.

| Browser case                      | Failure on the base                              |
| --------------------------------- | ------------------------------------------------ |
| X-01 pointer drag, Alt and switch | No guide pixel during drag                       |
| X-01 resize and Shift+nudge       | Dragged edge did not land on its neighbour       |
| X-01 equal gaps                   | Middle rectangle kept the unsnapped x coordinate |
| X-01 personal preference          | No Alignment guides switch                       |
| X-11 right                        | No right button                                  |
| X-11 left                         | No left button                                   |
| X-11 above                        | No top button                                    |
| X-11 below                        | No bottom button                                 |
| X-11 keyboard and occupied spot   | Tab could not focus the right button             |
| X-11 phone                        | No four sticky buttons                           |
| X-12 free right spot              | The next sticky editor did not open              |
| X-12 occupied right spot          | The next sticky editor did not open below        |
| X-13 spacing, reorder and Undo    | No gap bar                                       |

Four independent mutations on `a113804` each failed one targeted case. Each source file was restored before the next mutation.

| Diff and log basename | Mutation                                     | Test killed               |
| --------------------- | -------------------------------------------- | ------------------------- |
| `guides`              | Return no nearby guide matches               | X-01 pointer drag         |
| `quick-add`           | Remove the quick-add handles from the canvas | X-11 Tab and Enter        |
| `next-sticky`         | Restore the old modified-Enter close path    | X-12 free right spot      |
| `tidy`                | Remove tidy handles from the canvas          | X-13 gap drag and reorder |

## Screenshots

The desktop pairs are 1440 × 900. The touch pair is 390 × 844. Quick-add compares the same right-hand destination on both revisions.

| State                      | Before                                                            | After                                                           |
| -------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------- |
| Guide during drag          | [Before](/tmp/blanco-task148-evidence/before/guide-drag.png)      | [After](/tmp/blanco-task148-evidence/after/guide-drag.png)      |
| Equal spacing marker       | [Before](/tmp/blanco-task148-evidence/before/equal-gaps.png)      | [After](/tmp/blanco-task148-evidence/after/equal-gaps.png)      |
| Personal alignment setting | [Before](/tmp/blanco-task148-evidence/before/guides-settings.png) | [After](/tmp/blanco-task148-evidence/after/guides-settings.png) |
| Four quick-add dots        | [Before](/tmp/blanco-task148-evidence/before/quick-add-dots.png)  | [After](/tmp/blanco-task148-evidence/after/quick-add-dots.png)  |
| Hover ghost                | [Before](/tmp/blanco-task148-evidence/before/quick-add-ghost.png) | [After](/tmp/blanco-task148-evidence/after/quick-add-ghost.png) |
| Next sticky                | [Before](/tmp/blanco-task148-evidence/before/next-sticky.png)     | [After](/tmp/blanco-task148-evidence/after/next-sticky.png)     |
| Tidy bars and centre dots  | [Before](/tmp/blanco-task148-evidence/before/tidy-handles.png)    | [After](/tmp/blanco-task148-evidence/after/tidy-handles.png)    |
| Phone quick-add            | [Before](/tmp/blanco-task148-evidence/before/phone-quick-add.png) | [After](/tmp/blanco-task148-evidence/after/phone-quick-add.png) |

## Final gate

Tested implementation `ea1b5fcb7f8d30a8e471abdcd683cc46a1dbc5f1`. The local check and all three Friday browser suites exited 0. Browser logs begin with the tested SHA. The Friday checkout used ports 4548/4549, the configured workers and zero retries.

| Command                              | Result                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check` | Format, lint and typecheck passed. 1,651 tests passed across 175 files. |
| `npm run e2e -w apps/demo`           | 500 passed in 20.2 min                                                  |
| `npm run e2e:shared -w apps/demo`    | 33 passed in 6.2 min                                                    |
| `npm run e2e:offline -w apps/demo`   | 4 passed in 12.5 s                                                      |

Raw logs, paired screenshots, isolated mutation diffs and performance samples are in `/tmp/blanco-task148-evidence/`. The final gate logs are `check-gated.log`, `t148-suite-default.log`, `t148-suite-shared.log` and `t148-suite-offline.log`.
