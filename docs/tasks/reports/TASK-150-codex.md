# TASK-150 · Pen tools and placement colours

Tested on 2026-12-11 with Chromium on Linux, Node 26.14.0. The product base was `41ad234`. The eight default journeys and one shared journey each failed on that exact base with only the new tests overlaid. The four mutations and the lifecycle probe used `9c6dd35a9b7eccf7d62f49a27329013167240e2c`. The final check and full browser suites used `e922e57`. Two follow-up commits registered the token provenance and contrast pairs, and updated the existing dock count and phone tile expectations. Regeneration produced identical theme values. Each raw log starts with the tested commit. [Evidence directory](/tmp/blanco-task150-evidence/)

| Item                | Commit    | Behaviour and design choices                                                                                                                                                                                                                                                                                                                                              |
| ------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R7, X-04 presets    | `2f21ff8` | The proposed pen set is Ink, Red, Blue and Green. The three personal presets start at thin ink, medium red and thick blue. Changing width or colour overwrites the active slot. Buttons, the keyboard-accessible toolbar and the three palette entries share one preference store.                                                                                        |
| X-04 highlighter    | `cafbfd3` | Shift+D arms Highlighter. Yellow, green, pink and blue share one width of four medium pens and 40% opacity. The boolean `highlighter` on a v1 freehand survives ordinary node operations. Each canvas stroke and exported SVG group applies opacity once. PNG uses the same export geometry. Marker colour is remembered separately. The schema allows future properties. |
| X-04 eraser         | `b46147d` | E arms Eraser. Each move queries the scene index for the swept area. Hits use the rendered spline, its width and an eight-screen-pixel radius. The preview fades eligible strokes. Release issues one delete command for the hit IDs. Escape clears the preview. A tap handles dots and strokes. Select followed by Delete provides the non-drag alternative.             |
| X-15, R16 placement | `9c6dd35` | Sticky and shape placement each recall the last fill chosen in the placement row, inspector or selection bar. The first defaults are yellow for sticky and no fill for shapes. Click, drag and keyboard placement read the preference. Quick-add copies its source. On phone the chips scroll horizontally within the space beside Fit.                                   |

The four pen contrast ratios against `surface.canvas` are 13.71:1 for Ink, 5.24:1 for Red, 5.85:1 for Blue and 5.29:1 for Green. Existing stored strokes retain their colours. The proposed palette, presets and highlighter settings use the draft defaults from the brief.

## Exact-base browser regressions

The following tests use the committed test files on the product base and on the implementation. [Default baseline log](/tmp/blanco-task150-evidence/base-default.log) · [Shared baseline log](/tmp/blanco-task150-evidence/base-shared.log)

| Journey                           | What the passing assertion exercises                                                                                                                                                                            |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Presets paint red and blue        | Samples real canvas pixels at the thin centreline and off-centre on the thick stroke. Reload restores the edited slot.                                                                                          |
| Phone pen presets                 | Each of the three chips accepts a tap, shows its pressed state and measures at least 44 × 44 px.                                                                                                                |
| A single highlighter loop         | A once-painted and a retraced section over the same pink sticky match the expected composite. The test downloads the PNG.                                                                                       |
| Erasing fades crossed ink         | A single drag picks up pen and marker strokes, leaves the sticky and locked stroke, cancels on Escape, then removes both on release. Undo restores their IDs. Select and Delete remove the selected pen stroke. |
| Phone tap erases ink              | More opens Eraser and tapping removes the ink dot.                                                                                                                                                              |
| Placement chips and inspector     | A click places pink, the inspector sets green for the next sticky, and quick-add copies the source despite a later personal choice of pink.                                                                     |
| Phone placement                   | A 44 px chip chooses the fill, the placement panel clears Fit, and a tap creates a pink sticky.                                                                                                                 |
| Shape drag and keyboard placement | Arrow navigation selects a radio chip. A dragged rectangle and a rectangle placed with Enter use the same fill.                                                                                                 |
| Shared highlighter and erasure    | A second signed-in browser receives both the marker property and the deletion of that same ID.                                                                                                                  |

A supplemental two-stroke journey checked all properties after copy/paste, Undo/Redo, native export/import and reload. [Lifecycle log](/tmp/blanco-task150-evidence/highlighter-lifecycle.log)

## Existing test changes

- `apps/demo/e2e/stage.test.ts` and `layout-guide.test.ts` insert Highlighter and Eraser into the expected toolbar and Tab sequences. The desktop count increases from seven to nine.
- `apps/demo/e2e/phone-polish-dock.test.ts` checks all eight Create tiles in order, including the two additions, with the existing position, size and style assertions.
- `apps/demo/e2e/tools-task137.test.ts` and `review6-task147.test.ts` choose the new saturated Blue in the existing pen journeys. The former checks its matching SVG stroke value. The pointer paths, width and stroke assertions remain.
- `apps/demo/e2e/shared-server.test.ts`, `packages/export/src/export-fidelity-svg.test.ts` and `packages/rules/src/core/core.test.ts` gained independent cases for the new behaviour.

## Mutations

Each mutation changes one implementation behaviour and runs the named committed browser case. The raw log and diff use the same filename stem. [Mutation evidence](/tmp/blanco-task150-evidence/mutations/)

| Stem        | Change                                               | Failing journey               |
| ----------- | ---------------------------------------------------- | ----------------------------- |
| presets     | Force preset activation back to slot 1               | Presets paint red and blue    |
| highlighter | Draw at full opacity                                 | A single highlighter loop     |
| eraser      | Suppress the release delete                          | Erasing fades crossed ink     |
| placement   | Omit the chosen fill from the desktop create command | Placement chips and inspector |

## Screenshots

Both directories use the filenames below. The base captures show the closest available board or tool state for features introduced here. [Before, 41ad234](/tmp/blanco-task150-evidence/before/) · [After, e922e57](/tmp/blanco-task150-evidence/after/)

| Size                | Files                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------ |
| Desktop, 1440 × 900 | `pen-options.png`, `red-blue.png`, `highlighter.png`, `eraser-preview.png`, `sticky-colours.png` |
| Exported board PNG  | `highlighter-export.png`                                                                         |
| Phone, 390 × 844    | `phone-presets.png`, `phone-eraser.png`, `phone-placement.png`                                   |

## Verification

All gates ran on `e922e57515a80ba23c7bdbfc2f6e67d954900b47`. The browser suites used their configured workers and zero retries.

| Command                              | Result                                                                                                                      |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check` | Formatting, lint and type checks passed. All 1,673 tests in 180 files passed. [Log](/tmp/blanco-task150-evidence/check.log) |
| `npm run e2e -w apps/demo`           | 530 passed in 22.4 minutes. [Log](/tmp/blanco-task150-evidence/e2e.log)                                                     |
| `npm run e2e:shared -w apps/demo`    | 35 passed in 7.5 minutes. [Log](/tmp/blanco-task150-evidence/e2e-shared.log)                                                |
| `npm run e2e:offline -w apps/demo`   | 4 passed in 14.2 seconds. [Log](/tmp/blanco-task150-evidence/e2e-offline.log)                                               |

The eraser benchmark measured 100 pointer moves on the 10,000-object fixture, from dispatch to the next animation frame. The median was **6.6 ms**, p95 was **9.6 ms** and the maximum was **71.7 ms**. The benchmark checked that the preview faded a crossed stroke before release. Command: `node_modules/.bin/playwright test -c tools/perf/playwright.config.ts eraser-input`. [Benchmark log](/tmp/blanco-task150-evidence/perf.log) · [All samples](/tmp/blanco-task150-evidence/erase-timings.json)

All 18 before and after PNGs decoded successfully. The 764 × 744 exported board contains 5,317 opaque pixels at RGB (169, 164, 228), the blue marker composited over the pink sticky. [Exported PNG](/tmp/blanco-task150-evidence/after/highlighter-export.png)

## Review fixes

On release the eraser filters its hits against the current scene and checks every ancestor for a lock. In the regression test, another edit removes one hit and locks the frame containing another. Before the fix the delete command included all three IDs. Afterward it includes only the remaining editable stroke. Command failures and rejected receipts reach the board's problem reporter.

The path tests now cover a diagonal near miss inside the stroke's bounding box and a locked parent. The browser sweep crosses the projected centre of the sticky and the painted line of the locked stroke. Other new assertions check the thick preset's stored width, the blended centre pixel in the downloaded PNG, restoration and corrupt data for both preference stores, and a native round trip that retains both the highlighter flag and an unknown brush property.

The inspector updates placement preferences only for eligible node types. The phone toolbar identifies Highlighter by tool ID.

### Items for the owner

- On phone, the three preset buttons occupy the pen row. The width control moved into the **Pen colour** sheet.
- The server's `core.freehand` validation accepts extra properties. It validates the recognized fields without enforcing an allowed-key list, so older clients can preserve an unfamiliar property through a native round trip (hard rule 11).

### Review verification

Linux Chromium ran the browser suites with their configured workers and zero retries. Each log starts with the tested SHA. The two commits after `caed2e8` corrected unit-test fixtures: the node-map type and the native fixture's order key. Both retain the same production and browser-test code.

| Command                              | SHA       | Result                                                                                                                                        |
| ------------------------------------ | --------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check` | `1ad6bff` | Format, lint and type checks passed. All 1,679 tests in 180 files passed. [Check log](/tmp/blanco-task150-evidence/review/check-verified.log) |
| `npm run e2e -w apps/demo`           | `caed2e8` | 530 passed in 21.0 minutes. [Default log](/tmp/blanco-task150-evidence/review/default.log)                                                    |
| `npm run e2e:shared -w apps/demo`    | `1ad6bff` | 35 passed in 6.7 minutes. [Shared log](/tmp/blanco-task150-evidence/review/shared.log)                                                        |
