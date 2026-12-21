# TASK-179 — Line and arrow styling

## B08

A selected connector now offers Colour, Width, Dash, Start arrow and End arrow. Desktop controls show their current values. A connector-only multi-selection shows shared values or Mixed. Each choice submits one transaction across the affected edges. The phone selection bar opens a touch-sized Line style sheet. The command palette adds Toggle start arrow and Toggle end arrow. Style controls require a writable board.

Core connectors accept a closed set of shape colour tokens, three named widths and three dash patterns. An edge without the new properties keeps its original solid, medium-width border colour and existing arrowheads. Rules and interchange schema changed together in `24de639`. The sample contract edge now uses the existing canonical property `route`. Plugin edge props retain their own validation.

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
