# TASK-148 — Guides, quick-add and tidy

Base `d447682`. The four implementation commits are `17b2f32` (guides), `e9592fc` (quick-add), `0890a89` (next sticky) and `d4f09e8` (tidy).

## Behaviour

- **X-01.** Move, resize and arrow-key nudges query the view's spatial index for nearby visible siblings. A six-screen-pixel threshold makes snapping consistent across zoom levels. A snapped axis takes precedence over grid snapping. Alt bypasses the guides. Equal spacing draws two measured gaps on the overlay. The gesture commits once on release. The board's personal Alignment guides switch defaults on.
- **X-11.** Four buttons create a blank sibling with the source type, style, dimensions and parent. The placement search skips occupied intervals along the chosen direction. Hover and keyboard focus preview the destination. The desktop top and bottom dots fit in the existing gap to the selection toolbar. Keyboard focus reveals a handle covered by a panel. Phone targets measure 44 × 44 CSS pixels. The optional automatic connector is deferred.
- **X-12.** Ctrl/Cmd+Enter flushes the active sticky text binding, creates the next sticky and opens its editor. An occupied right spot gives way to a free spot below. Typing and creation have separate Undo steps. Plain Enter inserts a line break. The IME owns Enter throughout composition.
- **X-13.** Desktop tidy handles appear for siblings that share a perpendicular band of positive width and have disjoint intervals along the row or column. Dragging a gap bar sets every gap to that bar's starting gap plus the drag distance. Dragging a centre dot reorders at the mean starting gap, keeping the leading edge and perpendicular offsets. Pointer capture keeps the preview local until release. The Spacing field lives in the multi-selection inspector to leave R3-B's menus free. The existing Distribute command remains available. Tidy handles are desktop-only.

## Tests and performance

The focused browser cases in `apps/demo/e2e/guides-quickadd-task148.test.ts` drive mouse, Tab, keyboard, and touchscreen input. The line-pixel assertions use `expect.poll`. The pure tests cover threshold, tie breaking, equal spacing, sibling placement, tidy detection and redistribution.

The original synchronous benchmark measured dispatch and queueing. The processed-frame measurements below supersede it.

## Integration

The shared form-control test caught a native number input in the inspector. Spacing now uses the shared Input. In `packages/react/src/canvas.test.tsx`, the existing idle-commit test closes the editor with Escape so its original close, focus and single-write assertions still run. X-12 now assigns Ctrl/Cmd+Enter a new action and tests it separately. The selection handles share lock checks across siblings to avoid rebuilding the node lookup for each selected object.

Three existing browser tests changed their gesture inputs. The swimlane reopen case holds Alt for its exact 30-unit move. The section adoption case also holds Alt to check the exact conversion to section-local coordinates. The multi-selection move case checks the original (+60, +40) body drag and a perpendicular (+40, +60) centre drag. Both move the entire selection in one transaction. An along-row centre drag reorders the selected objects. All three keep their original outcome assertions. Shift-click on a centre dot removes that member from the selection. The connector inspector, zoom, and keyboard tab-coverage tests pass with their original inputs and assertions.

The keyboard handler in `board-chrome.tsx` marks arrow-key moves as nudges so they stop at crossed guides. The personal Alignment guides switch lives in `board-grid.tsx`.

## Exact-base and mutation evidence

On 2026-12-11, only the new browser test file and disposable ports were overlaid on `d447682`. All 13 tests failed. The baseline and mutation runs used a 12 s per-test cap for missing controls. The full suites use their configured timeouts and workers.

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

Tested implementation `ea1b5fcb7f8d30a8e471abdcd683cc46a1dbc5f1`. The local check and all three Linux browser suites on 2026-12-11 exited 0. Browser logs begin with the tested SHA. The disposable checkout used ports 4548/4549, the configured workers and zero retries.

| Command                              | Result                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check` | Format, lint and typecheck passed. 1,651 tests passed across 175 files. |
| `npm run e2e -w apps/demo`           | 500 passed in 20.2 min                                                  |
| `npm run e2e:shared -w apps/demo`    | 33 passed in 6.2 min                                                    |
| `npm run e2e:offline -w apps/demo`   | 4 passed in 12.5 s                                                      |

Raw logs, paired screenshots, isolated mutation diffs and performance samples are in `/tmp/blanco-task148-evidence/`. The final gate logs are `check-gated.log`, `t148-suite-default.log`, `t148-suite-shared.log` and `t148-suite-offline.log`.

## Review rework

The seed-39 board contains 8,000 nodes and 2,000 edges. On 2026-12-11 at `602cd8e`, each timing started before a pointer move and ended after its animation frame produced a fresh preview for the dragged rectangle. The harness sampled four 100-move drags per viewport in on/off/off/on order, with 200 samples per setting. Values are milliseconds per processed move.

| Zoom        | Guides on p50 | Guides off p50 | Median increase (budget ≤ 2 ms) | Guides on p95 | Guides off p95 |
| ----------- | ------------: | -------------: | ------------------------------: | ------------: | -------------: |
| 100%        |          26.7 |           26.3 |                       0.4, pass |          44.7 |           34.9 |
| Fit (9.16%) |          33.8 |           31.8 |                  2.0, at budget |          57.1 |           44.9 |

Fit had no median headroom, and the p95 increased by 12.2 ms. The benchmark includes frame scheduling and rendering. Raw samples are in [100%](/tmp/blanco-task148-evidence/review/perf-100%.json) and [Fit](/tmp/blanco-task148-evidence/review/perf-Fit.json).

- **Tidy and quick-add.** A perpendicular centre drag moves the entire selection. A double-click opens the object's editor. The reorder dot has a 12 px target and disappears below a 24 px projected object dimension. Both sets of handles disappear during a canvas move preview and return on release. Quick-add reserves the resize and rotation hit regions. On phone the bottom action clears the rotation handle. At `cddca52`, desktop omitted a conflicting direction. Round 2 restores all four.
- **Movement.** A Shift or grid nudge stops at the first guide it crosses, in either direction. On axes without guide alignment, each selected shape snaps its own translated origin to the grid. Freehand strokes preserve their unsnapped placement.
- **Tests and contracts.** The rectangle-label Ctrl+Enter test complements sticky Escape. Browser assertions check the sticky count during composition, unchanged selection on every Tab to quick-add, and pixels in both equal-gap markers. Guide strokes and preview outlines use independent theme sizes. The design system documents row and column eligibility, and the editor interface documents guide registration separately from personal grid settings.

The refreshed captures show the [centre targets](/tmp/blanco-task148-evidence/review/tidy-centre-targets.png), [single-selection drag](/tmp/blanco-task148-evidence/review/moving-single.png), [multi-selection drag](/tmp/blanco-task148-evidence/review/moving-multi.png), [alignment guide during a drag](/tmp/blanco-task148-evidence/review/guide-drag.png), [small-object resize corners](/tmp/blanco-task148-evidence/review/clear-resize-corners.png), and [four phone targets](/tmp/blanco-task148-evidence/review/phone-quick-add.png).

The 2026-12-11 check log starts with the tested SHA, `cddca523526e046dbbb9759e92ddc2ff07f8dc2b`. Formatting, lint and typechecking passed, followed by 1,655 tests across 175 files with `VITEST_MAX_WORKERS=3 npm run check`. The first checkout lacked the lockfile's nested AJV dependency under `contracts-draft`. Restoring that dependency in the disposable checkout resolved the lint failure. [Check log](/tmp/blanco-task148-evidence/review/check.log)

The first connector regression run showed that clicking a rerouted edge could activate its endpoint's side quick-add button. Moving the side buttons away from centre-port routes restored edge selection. The original N15 case and 15 guide and handle cases passed together. [Focused browser log](/tmp/blanco-task148-evidence/review/connector-and-handles.log)

All three full browser suites passed on 2026-12-11 at `cddca52`, using their configured worker counts and zero retries. The default suite passed 504 tests in 20.3 minutes, shared passed 33 in 6.2 minutes, and offline passed 4 in 11.5 seconds. [Default log](/tmp/blanco-task148-evidence/review/default.log) · [Shared log](/tmp/blanco-task148-evidence/review/shared.log) · [Offline log](/tmp/blanco-task148-evidence/review/offline.log)

## Review round 2 — 2026-12-11

**A.** At `969f176` an 80 × 80 rectangle at 50% zoom exposed only two quick-add buttons. At `4122ea1` the rendered rectangle is 40 × 40 CSS pixels. Tab reaches all four buttons without changing the selection, each direction creates a sibling, and dragging the northeast corner resizes the original. The buttons keep their off-centre positions and move outward when their targets would intersect a transform handle. The toolbar clears those targets using its existing gap. Counting the gap a second time had placed the toolbar over a nearby connector. The unchanged edge-inspector, Tab-order and Fit tests pass with the corrected clearance. [Four buttons](/tmp/blanco-task148-evidence/round2/half-zoom-four-buttons.png) · [Keyboard focus](/tmp/blanco-task148-evidence/round2/half-zoom-keyboard.png) · [Corner resize](/tmp/blanco-task148-evidence/round2/half-zoom-corner-resize.png)

**B.** The guide search extends at most 192 canvas units beyond the moving bounds. At 9.16% zoom this replaces a roughly 2,095-unit radius. At 100% and higher the search is unchanged. The editor test checks the index query at 10%, 100% and 200%. The snap threshold remains six screen pixels.

Each row is an independent seed-39 Playwright run with four 100-move drags in enabled/disabled/disabled/enabled order. Timings include processing and painting the frame. Both enabled drags had to produce a nonempty guide preview, and both disabled drags had to produce zero. Values are milliseconds per move. [Raw samples](/tmp/blanco-task148-evidence/round2/)

| Zoom        | Run | Off p50 | On p50 | Median difference (budget ≤ 2) | Off p95 | On p95 | Moves with guides per enabled drag |
| ----------- | --: | ------: | -----: | -----------------------------: | ------: | -----: | ---------------------------------: |
| 100%        |   1 |    25.8 |   28.4 |                     +2.6, miss |    34.9 |   55.4 |                                100 |
| 100%        |   2 |    26.5 |   27.2 |                     +0.7, pass |    31.0 |   43.0 |                                100 |
| 100%        |   3 |    26.9 |   27.7 |                     +0.8, pass |    43.0 |   62.0 |                                100 |
| Fit (9.16%) |   1 |    32.0 |   32.3 |                     +0.3, pass |    36.5 |   48.5 |                                 16 |
| Fit (9.16%) |   2 |    33.2 |   32.4 |                     −0.8, pass |    45.3 |   49.7 |                                 16 |
| Fit (9.16%) |   3 |    32.6 |   33.2 |                     +0.6, pass |    36.7 |   54.7 |                                 16 |

At Fit the smallest observed margin was 1.4 ms. The first 100% run exceeded the budget by 0.6 ms. The three-run performance command consequently returned a failure. Enabled p95 was higher in all six comparisons.

**C–E.** The original (+60, +40) body drag and the perpendicular centre drag both move the selection in one write. An along-row centre drag reorders it. The design system now groups tidy and quick-add under Canvas selection controls and marks the row/column rule [draft]. The historical verification sections identify their dates and revisions. [Focused tests](/tmp/blanco-task148-evidence/round2/focused.log)

**Full gate.** On 2026-12-11 the Linux checkout at `4122ea174463f177cb60b55e64ace69c86422f19` passed `VITEST_MAX_WORKERS=3 npm run check` (1,656 tests in 175 files). With zero retries, the default suite passed 505 tests in 20.4 minutes, shared passed 33 in 6.4 minutes and offline passed 4 in 11.5 seconds. Each log begins with the tested SHA. Only the report was amended after this gate. [Check](/tmp/blanco-task148-evidence/round2/check.log) · [Default](/tmp/blanco-task148-evidence/round2/default.log) · [Shared](/tmp/blanco-task148-evidence/round2/shared.log) · [Offline](/tmp/blanco-task148-evidence/round2/offline.log)
