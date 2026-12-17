# TASK-169 · Phone creation and camera control

On 2026-12-17, Chromium reproduced the colour-change snap-back on `1bd406b`. After a touch pan left the camera at (230, −205), tapping Pink moved it to (77, −230). On `4ea3f87`, tapping Pink changed the sticky colour and preserved both camera offsets and the zoom.

The creation reveal follows the selected object’s ID across content edits. A pan, selection or mode change, phone layout-height change, or sheet detent change ends the creation reveal. Reopening Edit preserves a camera the user panned. Without a pan, Edit reveals the object in the available workspace. A visual viewport resize or scroll checks keyboard visibility before attempting a creation pan.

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

## Verifier round 1

Closing the creation sheet used to mark the camera as manually positioned. On `2af8b5d`, after closing and dragging the selected sticky down, reopening Edit left its bottom 336 px behind the sheet. At `68ed138` the drag changes the sticky’s position without panning, and Edit reveals it above the sheet. A stationary two-finger contact also leaves creation active until the fingers actually navigate.

The creation reveal now compares the board’s layout height. The sheet can resize as its own CSS cap takes effect. User detent changes still retire the cap directly in the phone interaction state. The 393 × 659 tests check the upper half and both top handles after 400 ms at normal zoom, then change colour without a pan and check that neither the camera nor the cap was reset. At 3× zoom the cap limits the half sheet to 157 px. The test holds the uncapped style through the first layout and releases it so Chromium cannot combine the two layouts into one paint. The reviewed code removed the limit. The fix retains it through the size change and releases it when the user swipes to full. A separate test clears the selection through the host command and reselects the same object by touch before opening Edit.

The coordinator independently observed the colour-after-pan behavior in the iOS 26.1 Simulator. This fix round used Chromium touch emulation on Linux. A physical phone remains unverified.

All 16 focused phone creation and placement cases passed at `68ed138`. Each isolated mutation failed its intended assertion on that commit.

| Mutation                                           | Observed failure                                                          |
| -------------------------------------------------- | ------------------------------------------------------------------------- |
| Preserve the camera when the creation sheet closes | The dragged sticky extended 336 px behind the reopened sheet.             |
| Infer a user resize from the measured sheet height | The 157 px cap disappeared during the sheet’s own resize.                 |
| Ignore the swipe from half to full                 | The full sheet retained a 261 px cap.                                     |
| Recreate the reveal effect on node identity change | Changing colour removed and reapplied the active cap.                     |
| Ignore a selection change during creation          | Reselecting the object and opening Edit incorrectly applied a 626 px cap. |
| Treat the second stationary finger as a pan        | Touching with two fingers retired the cap before the camera moved.        |
| Ignore two-finger navigation                       | Moving both fingers left the 502 px cap active.                           |
| Ignore a board layout-height change                | Resizing the phone left a 302 px cap active.                              |

The full Friday gate on `68ed138` passed formatting, lint, typechecking and all 1,792 unit tests. Playwright passed 628 default, 37 shared and 4 offline tests with zero retries. The SHA-tagged gate logs, focused cases and isolated mutation logs are in `/tmp/blanco-task169-review-evidence/`.

## Verifier round 2

Only a newly created selection is eligible to keep the camera where the user pans it. Closing the creation sheet preserves eligibility for that selection. Changing the selection, target or tool ends it. Tapping an existing sticky and opening Edit after a pan therefore reveals it above the inspector.

The new 390 × 844 touch test closes the creation sheet, deselects the sticky, taps it again, pans its centre to 610 px and opens Edit. On `34fb59c` its bottom extended 336.375 px behind the sheet. Restoring the broad pan guard on `da64293` reproduced that failure. The fixed test requires at most 1 px of overlap. Both short-phone tests now poll the rendered sheet height across animation frames and check that its transitions have finished. The coordinator separately measured 0 px of overlap in the Close, drag down, Edit journey on the iOS 26.1 Simulator.

On `da64293`, all 12 focused phone tests passed. The full gate on Friday passed Prettier, lint, typechecking and 1,792 unit tests. Playwright passed 631 default, 37 shared and 11 offline tests with zero retries. SHA-tagged logs are in `/tmp/blanco-task169-round2-evidence/`.
