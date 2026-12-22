# TASK-178 — Group exit and round 6 follow-ups

## Group navigation

On desktop, clicking outside an entered group leaves it and selects the clicked object in its enclosing group context. Clicking empty canvas returns to the root. Escape leaves an entered group even with a member selected. One exit returns to the depth recorded on entry, crossing any sections entered implicitly with the group. A section explicitly entered with the keyboard remains the insertion parent after exiting its child. Phone selection continues to use its own group handling.

The desktop typing test focuses the board title with two objects selected. With the `isTextInput` early return removed, Ctrl+G created one group where the test expected zero. The Chromium failure at `0add2cd` is in `/tmp/blanco-task178-evidence/mutant.log`. Other tests verify the shortcut sheet, locked-object behaviour and Group through the phone Arrange menu.

## Phone dock and history

Phone sizing uses the theme’s compact breakpoint and verification widths. Local and signed-in shared boards are checked at 320, 360 and 390 CSS px, plus the tablet layout at 768. Below the compact breakpoint Undo and Redo keep their icons, accessible names and touch targets. At wider sizes their visible labels inherit the dock font. On a viewer board the dock and More sheet history controls both disable the actions and give the same read-only reason.

## Sheet scrolling and browser verification

The editor test used to measure Done while the sheet still had its previous height. It now polls for the requested 300 px sheet height before comparing Done’s position across a scroll. In Chromium the scrolling case passed 11 of 12 times on base and 12 of 12 on the reviewed branch at `0add2cd`. These repeat runs were not redone after the rebase on `fd9db20`. The whole file passed 47 of 48 and 48 of 48 respectively. The browser suites and captures ran on the Mac. The phone evidence uses touch-enabled Chromium viewports.

## Fix round (Codex)

Rebased the branch on `fd9db20` (main including #63). The rebase preserved the connector Line style controls and phone sheet styles. Part D's sheet-scroll test is unchanged in this round.

- **Escape and section navigation.** When an entered group has a selected member, desktop Escape exits the group and clears the selection. An open text editor or a different active tool retains its existing Escape priority. Each editor records the depth at which a container was entered. One exit returns to that depth, including when a double-click implicitly crossed a section. Explicit keyboard navigation from inner to outer section preserves the outer insertion parent. Neither operation writes a history transaction.
- **Desktop and phone Group tests.** The Escape fixture now checks the group and member parent IDs, then creates a sticky after Escape and checks its parent. The keyboard case checks the selected inner section and the next insertion parent after exiting it. The lock case verifies that the node actually became locked. The phone grouping fixture uses two on-screen stickies, checks both tap coordinates against the stage, and opens Arrange on the multiple-selection toolbar.
- **Viewer and feedback.** A separate 390 × 844 viewer test compares effective disabled state and the “Session is read-only” reason for Undo and Redo in both locations. In this first fix round the invocation check covered both confirmations and errors. The second round below narrows it to successful feedback. The unit case settles Delete before an earlier Duplicate, then verifies the older confirmation never appears.
- **Dock sizing.** Phone verification widths are 320, 360 and 390 in the theme. The compact dock uses the phone layout threshold and the tablet test still runs at 768. Visible history labels inherit the dock font. The shared-form test retains its original 390 px viewport.
- **Follow-up.** Disabled History tiles inside More still have an empty accessible name, as do other disabled tools using the shared component. The viewer case scopes its sheet queries to the History group and visible button text. A broader accessible-name change needs coverage across those tools.

Evidence is under `/tmp/blanco-task178-fix-evidence/`. On rebased pre-fix product `d8a4cd2`, the updated Escape, keyboard section exit and font-size assertions failed (`red-browser.log`). The delayed Duplicate unexpectedly appeared after Delete (`red-feedback.log`). The previous cross-review’s `e2e.log` also records the original lock and viewer selector failures.

Four isolated mutations on `6f0d310` each failed at the intended assertion. Restoring the unsupported lock command left `locked` undefined; restoring desktop positions projected a phone tap to x=583.33 outside the 390 px stage. Enabling the viewer’s dock Undo failed the semantic disabled check. Restoring a literal 359 px CSS cutoff while varying the theme cutoff to 390 left Undo’s label visible at 360 when the layout token required it hidden. See `mut-lock.log`, `mut-phone.log`, `mut-viewer.log` and `mut-compact.log`. All five focused browser journeys passed on the corrected product. The out-of-order unit case passed with the notification guard in place.

**Release verification.** At `d20ca723cca364a5d8e69949d690f4a6c055387a`, `npm run check` passed all 1,818 tests in 200 files. The default, shared and offline suites passed 658, 38 and 11 tests respectively, serially, with zero retries and port 4173 free before each suite. The SHA is the first line of `check.log`, `e2e.log`, `e2e:shared.log` and `e2e:offline.log`. An earlier check on this same SHA observed the existing export-dialog scroll assertion before the effect fired (`check-export-failure.log`); the unchanged test passed in isolation and in the fresh full check. Physical-device behavior was not verified.

## Second fix round (Codex)

A successful Delete or Duplicate waits for its receipt before showing the confirmation and offering Undo. Running Zoom in while waiting preserves that confirmation. A newer reporting command still supersedes an older success. Every rejected receipt reaches the phone’s problem reporter, including when a newer reporting command has already succeeded.

In `/tmp/blanco-task178-fix2-evidence/red.log`, the new tests ran against product code at `d297df3`. After Zoom in, both “Deleted 2 objects” and the server rejection were missing. The third case lost a Duplicate rejection after Delete succeeded. The existing out-of-order success case passed on base. All 15 phone unit cases passed with the fix, including the assertion that the delayed Delete confirmation offers Undo.

**Release verification.** At `ba06a3676341e9e00d2295443a1c7a5f77624d94`, `npm run check` passed all 1,821 tests and the default Chromium suite passed 658 of 658. The first shared run passed 36 of 38 and the first offline run 10 of 11. All three failures were "Process startup timed out" at `shared-server-process.test.ts:43`, while waiting for the test server to start. The cause was not established. With leftover processes cleared and no change to code or timeouts, one rerun of each suite at the same commit passed 38 of 38 and 11 of 11. Playwright retries were zero throughout.

Evidence is in `/tmp/blanco-task178-fix2-evidence/`: `check.log`, `e2e.log`, the first runs in `e2e:shared.log` and `e2e:offline.log`, and the reruns in `e2e:shared-rerun.log` and `e2e:offline-rerun.log`. The first line of each names the tested commit. `green.log` is headed `d297df3` because it ran with the fix still uncommitted. `screenshots.log` records the capture run for `screens/group.png` at 1440 × 900 and the six local and shared dock screenshots at 320, 360 and 390 × 844. Physical-device behaviour was not verified.
