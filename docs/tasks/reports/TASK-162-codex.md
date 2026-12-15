# TASK-162 · Phone direct manipulation

In Select mode, crossing the touch movement threshold now selects the object under the initial press and previews its move. Releasing commits one move. Pressing an already selected member keeps the multi-selection together. A second finger cancels a pending object gesture and hands the touches to camera navigation.

Two taps on the same editable sticky, shape or text label within 350 ms and within touch tolerance open the existing canvas text editor. The visual viewport resize listener pans the canvas when needed to keep the field visible. The single-tap inspection path and explicit sheet editing remain available.

A single editable object has four corner targets, each 44 × 44 CSS px. When its shorter projected side falls below 88 px, only the bottom-right corner remains and its target moves outward so the centre is available for dragging. The touch tool forwards the corner and drag delta to the existing transform tool, including its preview, snapping and release handling. A stationary tap inside a corner still selects the object beneath it. This preserves the sequence-diagram journey that selects the request after moving DB and closing the inspector. The link icon clears the targets. Size and Details → Position and size remain available. Phone quick-add dots measure 16 px inside 44 px targets. Their placement reserves space for the body, link, corners and other dots within the viewport.

## Evidence

Chromium ran on friday at 390 × 844 with touch input. Six new journeys failed on base `faa2d76`. On `c2f19b0` all six passed, as did the four existing phone link cases at 100% and 25% zoom. The move test first pans over empty canvas and pinches to 120%. It then drags an unselected sticky 100 screen pixels, verifies selection and preview before release, and restores the original pose with one Undo. The resize test starts near the outer edge of the hit box, checks preview and durable pose independently, and undoes the resize. The sticky editor test also shrinks the emulated visual viewport and checks that the field stays visible and focused.

The report artifacts are in `/tmp/blanco-task162-evidence/` on friday and the Mac. Each of `before/` and `after/` contains `selected-sticky.png`, `linked-rectangle.png` and `label-editor.png`. The before editor capture shows the selection after the second tap on the original implementation. `drag-trace.zip` and `resize-trace.zip` contain the corresponding Playwright recordings.

Touch feel, the on-screen keyboard and safe areas on a real iPhone are **not verified**.

## Mutation checks

Each mutation ran separately against the committed browser tests on `c2f19b0`. Each log begins with the SHA of the unmutated checkout.

| Change                                      | Assertion that failed                                                | Log                       |
| ------------------------------------------- | -------------------------------------------------------------------- | ------------------------- |
| Require a prior selection to move an object | Dragging a fresh sticky selects it                                   | `mutation-select.log`     |
| Disable empty-canvas pan in Select          | Camera translates 28 px horizontally                                 | `mutation-empty-pan.log`  |
| Hold pinch factor at one                    | Camera zoom reaches 1.2                                              | `mutation-pinch.log`      |
| Ignore the second tap                       | Canvas textbox receives focus (sticky, rectangle and text)           | `mutation-double-tap.log` |
| Ignore visual viewport resize               | Focused sticky editor fits above the keyboard boundary               | `mutation-keyboard.log`   |
| Drop corner pointer moves                   | Preview width follows the drag while the stored pose stays unchanged | `mutation-resize.log`     |
| Use the desktop 8 px dot                    | Visible phone dot is at least 16 px                                  | `mutation-size.log`       |
| Remove viewport placement                   | Left dot's complete target stays on screen                           | `mutation-clamp.log`      |

## Full gate

On 2026-12-14, `npm run check` passed on `c2f19b0253bbeff2cd161001397058ce1e512c59` with 1,782 tests across 196 files. Playwright passed all 580 default, 36 shared and 4 offline cases with `--retries=0`. The first default run exposed the stationary corner-tap regression in A-07 U-06. Both the desktop and phone versions of that journey passed in the final run.

## Verifier fix round

The corner double-tap test failed on `148cf45` before the fix (`review-corner-red.log`). A stationary press ten pixels inside the selected sticky's corner now counts toward a double-tap. Crossing the resize threshold clears tap history. Releasing over empty canvas in a corner target deselects. Hidden corners do not intercept presses while a field has focus or while a drag preview exists.

Enter in phone Sticky or Place mode gives text editing to the sheet. The browser test counts both possible editors and checks that the sheet's existing “body” textbox has focus. A unit test also checks that placing the sticky never issues the canvas edit command, including during the transition to the sheet.

At 25% zoom, dragging the single outward target by 15 × 20 screen pixels adds 60 × 80 canvas units to the object's size. The pinch test adds a second finger after the first has already produced a move preview and checks that the preview disappears, zoom changes and the stored pose remains intact. A locked sticky stays stationary. A second test uses a real shared viewer session and checks the label's screen position during and after the drag, absence of submitted edits, and selection by a subsequent tap.

The add dots and canvas editor now share a measurement of the usable stage between the rendered header and bottom controls, intersected with the visual viewport. Tests cover both edges, keyboard resize and scrolling the visual viewport while the field retains focus.

All twelve isolated mutations failed on code head `8310ca1146b3c7c5533d61f232e18579a1cde16c`, which includes `origin/main` at `b456aa5`. The logs are in `/tmp/blanco-task162-evidence/review-mut-<name>.log` on both machines.

| Mutation log name | What changed and what detected it                                                                                                                        |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| corner            | Clearing tap history on corner press prevented the second tap from focusing the editor.                                                                  |
| placement         | Routing phone Enter through canvas editing issued an extra edit command during placement. The unit test caught it even though the final sheet had focus. |
| pinch             | Skipping the two-finger handoff left the one-finger move preview active.                                                                                 |
| locked            | Including locked objects in the movable set previewed a move of the locked sticky.                                                                       |
| viewer            | Granting phone gesture writes to a shared viewer moved the painted label during the drag.                                                                |
| compact           | Skipping resize routing at 25% zoom left the durable width and height unchanged.                                                                         |
| empty             | Ignoring an empty tap inside the corner target kept the previous selection.                                                                              |
| editing, preview  | Removing each visibility guard separately turned a press on a hidden corner into a resize.                                                               |
| header, dock      | Ignoring the measured header or bottom controls allowed add targets to overlap them. Ignoring the bottom controls also left the editor behind them.      |
| scroll            | Ignoring visual viewport scroll left the input above the viewport's new top edge.                                                                        |

On 2026-12-15 the full gate on friday passed at `8310ca1`. The check suite passed 1,791 tests in 196 files. Playwright passed 595 default, 37 shared and 4 offline cases with `--retries=0`. The four logs (`review-check.log`, `review-default.log`, `review-shared.log`, `review-offline.log`) each start with the full tested SHA.
