# TASK-179 — Line and arrow styling

## B08

A selected connector now offers Colour, Width, Dash, Start arrow and End arrow. Desktop controls show their current values. A connector-only multi-selection shows shared values or Mixed. Each choice submits one transaction across the affected edges. The phone selection bar opens a touch-sized Line style sheet. The command palette adds Toggle start arrow and Toggle end arrow. Style controls require a writable board.

Core connectors accept a dedicated palette of high-contrast line colours, three named widths and three dash patterns. An edge without the new properties keeps its original solid, medium-width border colour and existing arrowheads. Rules and interchange schema changed together in `24de639`. The sample contract edge now uses the existing canonical property `route`. Plugin edge props retain their own validation.

The canvas and export share the theme widths, dash lengths and arrow dimensions. The shaft and both open arrowheads use the chosen colour. Arrow length scales with width. The creation and reattachment previews use the connector painter. Hit testing retains its mouse and touch tolerances. The PNG exporter rasterizes the SVG.

## Verification

Mac Chromium, base `9a847a4dbb616e3cf9ad55cdfc896a0fb0367d52`, tested commit `624bc25c7fd348c52d452499b15923dfc50a303c`. Logs and captures are in `/tmp/blanco-task179-evidence/`.

The browser fixture creates two sticky endpoints. Desktop tests draw the connector with the mouse and operate the bar with keyboard and pointer. The phone test draws by tapping the endpoints at 390 × 844, opens the sheet by touch, and checks each field measures at least 44 × 44. The test caught the connector feedback message covering the phone action. The message now clears that bar and the sheet stays operable.

The desktop tests at 1440 × 900 check the bar against the connector bounds for horizontal, vertical, diagonal and elbow routes. The tests check the exported colour, width, dash pattern and both markers. One Undo reverts only the last arrow choice. A separate mixed-width test checks that one Undo restores each connector’s own previous width and that a palette command toggles both start arrows.

The final six browser tests all failed on the base product. Four desktop cases reached the missing Colour control, the phone case reached the missing Line style action, and the multi-selection case reached the missing Width: Mixed button (`base-final.log`). The spec is unchanged between `822c265` and the tested commit. The final phone sheet uses the shared form control. The desktop, phone and multi-selection cases all passed on the tested commit (`candidate-final.log`).

The focused contract, rules, painter, SVG and design-system unit tests passed 193/193 (`style-units.log`).

### Captures

| Evidence                                   | File under `screens/`     |
| ------------------------------------------ | ------------------------- |
| Styled straight arrow                      | `horizontal.png`          |
| Styled elbow arrow                         | `elbow.png`               |
| Open style menu beside the horizontal line | `horizontal-bar-open.png` |
| Open style menu beside the diagonal line   | `diagonal-bar-open.png`   |
| Touch layout with the five fields          | `phone-sheet.png`         |
| Downloaded PNG, 1564 × 184                 | `styled-arrow.png`        |

### Release gate

| Gate                                   | Result                               | Log               |
| -------------------------------------- | ------------------------------------ | ----------------- |
| Format, lint, typecheck and unit tests | Passed, 1,801 tests across 199 files | `check.log`       |
| Default browser suite                  | 652 passed                           | `e2e.log`         |
| Shared browser suite                   | 37 passed                            | `e2e:shared.log`  |
| Offline browser suite                  | 11 passed                            | `e2e:offline.log` |

Each release log starts with the tested SHA. The browser suites ran serially with zero retries after checking that port 4173 was free.

## Fix round

Review started from `7ec02d2`. The viewer, touch-target and hit-test mutations ran at `635f04c`; the final palette and gate use `7805afe`. Evidence is under `/tmp/blanco-task179-evidence/r1/`.

**Desktop menus.** Each style menu is horizontally anchored to its own button and clears both the connector bounds and its attached nodes. When a long selection menu cannot fit at full height, it can scroll above or below its trigger before moving to the side. The browser checks every open menu against the trigger and the rectangle enclosing the line and its two stickies on horizontal, vertical, diagonal and elbow layouts. The original Start arrow placement failed on all four layouts (`before.log`). Changing only the anchor still left the long Colour menu too far away (`allmenus-red.log`). Updated captures include `screens/horizontal-bar-open.png` and `screens/diagonal-bar-open.png`.

**Phone Done button.** At 390 × 844, Done measured 364 × 44 at (13, 707). On the pre-fix commit, `document.elementFromPoint` returned Done at 5%, 25%, 50%, 75% and 95% of its width immediately after opening and after a 650 ms observation interval. The left-hand sample faded from #d2ceea to #eeeef3 while the right stayed #eeeef3. All five pixel samples matched after settling. This identifies the transient tap highlight. The regression test checks both targets against the 44 × 44 minimum, checks all five hit points, waits for matching button backgrounds and closes the sheet by tapping its left side. See `phone-probe.log`, `done-pixels.log`, `probe/` and `screens/phone-sheet.png`.

**Viewer and deletion.** The shared-board test joins as a provisioned viewer and selects the board’s only connector. It verifies that the desktop Colour and Width controls, phone Line style action and palette command ID `connector.startArrow` are absent. Deleting a multi-selection announces the number of connectors. The pre-fix notice was “Deleted connector” after deleting two (`delete-before.log`).

| Mutation                                                      | Failure                                                                                   |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Remove the viewer guards on desktop, phone and in the palette | Each forbidden control or command appeared once (`mut-viewer.log`).                       |
| Shrink the trigger or Done independently                      | Each measured 17.6 px high against the 44 px minimum (`mut-trigger.log`, `mut-done.log`). |
| Remove Done from pointer hit testing                          | All five samples missed Done (`mut-hit-test.log`).                                        |

**Line palette.** The owner chose ten line colours for desktop and phone. Outline grey remains the default. Ink, Purple, Teal, Red, Amber, Rust, Blue, Plum and Olive use existing theme tokens. The palette omits the two presence tokens that duplicate Purple and Teal. The model, server rules and interchange schema agree on the allowed values. Both pickers use the same names and theme samples.

The contrast regression checks each allowed stroke against both `surface.canvas` and `surface.panel`. On `88e8bca` it rejected 15 of the 16 old entries; only Outline grey passed (`contrast-before.log`). All ten current colours pass. Amber is the minimum at **3.08:1 on canvas** and **3.28:1 on panel**. The rules reject white and pastel shape fills, the schema test compares its enum with the model, and the browser journeys choose Blue and check its stroke in the downloaded SVG.

**Final verification.** At `7805afe`, `npm run check` passed, including 1,812 tests across 199 files. The default, shared and offline browser suites passed 652, 38 and 11 tests respectively, running serially with zero retries and port 4173 free before each suite. Each log starts with the tested SHA: `palette-check.log`, `palette-e2e.log`, `palette-e2e:shared.log` and `palette-e2e:offline.log`.
