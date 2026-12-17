# TASK-169 · Phone creation and camera control

On 2026-12-17, Chromium reproduced the colour-change snap-back on `1bd406b`. After a touch pan left the camera at (230, −205), tapping Pink moved it to (77, −230). On `4ea3f87`, tapping Pink changed the sticky colour and preserved both camera offsets and the zoom.

The creation reveal now follows the selected object’s ID across content edits. A pan, selection or mode change, or a change to the open sheet’s height or detent ends the creation reveal. Reopening the inspector for the same selection respects the camera the user left in place. A visual viewport resize or scroll checks keyboard visibility before attempting a creation pan.

## Evidence

All six new browser cases failed on `1bd406b`. They passed on `4ea3f87` along with all five TASK-164 placement cases. The new cases cover a colour change after a pan, first and subsequent Edit after Add object, resizing the sheet, swiping it to full, and a simulated keyboard resize and scroll.

SHA-tagged logs and the paired 390 × 844 colour-change screenshots (`before.png`, `after.png`) are in `/tmp/blanco-task169-evidence/`. Browser verification used touch input in Chromium on Linux. A real phone and native on-screen keyboard were not verified.

Creation eligibility is event-based. An untouched Add object selection remains eligible for its first Edit while idle. This preserves TASK-164’s immediate Edit behavior without introducing a timer.

| Mutation                                                      | Regression detected                                 |
| ------------------------------------------------------------- | --------------------------------------------------- |
| Keep the creation target on one-finger pan                    | Colour change after pan and first Edit after pan    |
| Run the ordinary inspector reveal despite a preserved camera  | Reopening Edit after explicitly closing and panning |
| Ignore changes to the measured sheet height                   | Resizing the open sheet                             |
| Leave the creation height limit on the element during cleanup | Swiping the sheet to full                           |
| Measure and pan while the visual keyboard is open             | Keyboard resize and scroll                          |

Disabling only the detent-change branch also ran. Both of its cases passed because resizing the sheet or subsequently panning independently ends the reveal in those journeys. The stale-cap mutation above reproduced the visible full-sheet regression.

The zero-retry gate on `4ea3f87` passed formatting, lint, typechecking and all 1,792 unit tests. Playwright passed 623 default, 37 shared and 4 offline tests.
