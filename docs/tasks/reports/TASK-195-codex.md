# TASK-195 · Phone keyboard and WebKit board height

**Observed.** I started `task/195` at `a45199a` and measured Playwright WebKit 27.2 (build 2388) and Chromium 159 on the Mac. Evidence is in `/tmp/blanco-task195-evidence/`. I used the iPhone 15 preset with an explicit 393 × 852 or 393 × 667 viewport, overriding `visualViewport.height` and `offsetTop` and dispatching resize and scroll. The screenshots show the application without a painted keyboard.

## 1 · Position and size

**Observed.** Before the change, the 852 px screen put the dialog at y 267–585 with or without the keyboard. Apply spanned 481–525 and Close 525–569. With a keyboard edge at 516, the last 9 px of Apply and all of Close were below the edge. Both new Chromium cases failed before the fix. The center was 168 px too low at each height (`size-red.log`).

**Observed in review.** Commit `85ff8a2` changes only the phone Size rule and its tests. The rule derives the visible top from the existing visual height and bottom gap, centers within that height and allows internal scrolling. The maximum content height accounts for the dialog's padding and reserves the larger safe-area inset at both ends to keep the center stable. The existing heading focus and desktop styles are unchanged.

**Observed geometry.** Both engines were within 1 px of these values (`before.log`, `after.log`). Values are vertical CSS pixel intervals. The offset column moves the visible top down 60 px without moving the keyboard edge.

| Screen height | Keyboard edge | Original open | Fixed open | Fixed with offset | Closed before and after |
| ------------- | ------------- | ------------- | ---------- | ----------------- | ----------------------- |
| 852           | 516           | 267–585       | 99–417     | 129–447           | 267–585                 |
| 667           | 331           | 175–492       | 7–324      | 60–331            | 175–492                 |

**Observed interaction.** In the tests I also used a 90 px offset. On the short screen the dialog scrolled internally. W, Apply and Close were reachable with targets at least 44 × 44. Opening Size focused the heading. Resizing and restoring the viewport kept focus on W and preserved `240`. Both engines passed. The two existing TASK-167 checks passed in Chromium (`size-first.log`, `size-chromium.log`, `layout-webkit.log`). A separate probe substituted 47 px and 34 px for the safe insets in the page's stylesheet. In the 60–331 visible interval both engines placed the scrollable dialog at 107–284 and all three controls passed touch actionability checks (`safe.log`).

### Other phone dialogs

**Observed.** I focused fields and measured the same 516 px keyboard edge at 393 × 852. Values below are rounded dialog bounds, not just field bounds. Both engines agreed unless specified. Closing the keyboard restored the first column (`dialogs.log`, `dialogs-shared.log`, `kanban-profile.log`).

| Dialog or sheet                        | Closed  | Open    | Open with 60 px offset |
| -------------------------------------- | ------- | ------- | ---------------------- |
| Move by                                | 456–844 | 128–516 | 128–516                |
| Sticky Edit                            | 362–772 | 106–516 | 60–516                 |
| Sticky Details                         | 266–772 | 54–516  | 60–516                 |
| Kanban card Details                    | 161–772 | 0–516   | 60–516                 |
| Search                                 | 726–852 | 390–516 | 390–516                |
| Board outline                          | 666–852 | 330–516 | 330–516                |
| Link to URL                            | 289–563 | 289–563 | 289–563                |
| Link to object search                  | 293–559 | 293–559 | 293–559                |
| Command palette                        | 170–852 | 170–852 | 170–852                |
| Start page Rename                      | 316–536 | 316–536 | 316–536                |
| Shared Versions                        | 525–772 | 525–772 | 525–772                |
| New comment                            | 529–772 | 273–516 | 273–516                |
| Thread reply                           | 416–772 | 160–516 | 160–516                |
| Edit comment                           | 299–772 | 92–516  | 152–516                |
| Share, read-only invite link, WebKit   | 58–794  | 58–794  | 58–794                 |
| Share, read-only invite link, Chromium | 21–831  | 21–831  | 21–831                 |

**Observed limits.** Both Link views, the command palette, Rename and Versions extend below the keyboard edge. Versions starts below it, including the name field at 627–671. Share's link is read-only and the keyboard was simulated there as a control. These dialogs are outside `.blanco-phone` and do not inherit its viewport variables. The other measured phone sheets already followed the keyboard.

**Inferred scope.** Applying the Size rule alone would not give those other dialogs the missing viewport inputs. I left them unchanged.

## 2 · The 48 px board

**Observed.** The new Delete test was red in WebKit before the grid change, showing a root height of 48 instead of 852. Chromium already passed (`layout-red.log`, `layout-chromium-before.log`). **CI installs only Chromium and cannot catch this WebKit failure.** The same test runs in CI without a WebKit dependency. It checks pane, board and stage bounds, the notification and Undo above the dock, and that tapping Undo restores the sticky.

**Observed trigger.** Delete, Duplicate and Lock all inserted an absolutely positioned notification lane directly under the board. Each collapsed the WebKit root and stage. Opening the selection menu, going Back, closing Size or Details, removing the selection bar alone and setting the notice clearance variable alone preserved 852 px. Suppressing that variable write during Delete did not help. Hiding the lane prevented the collapse. Changing the header to 87 px changed the collapsed height to 87 px (`cause.log`, `isolate.log`).

**Observed isolation.** Adding an absolute child to a blank board reproduced the failure without a command. An empty absolute child on a board with a selected sticky also reproduced it. Static, relative, fixed, hidden and nested controls did not (`synthetic.log`). A small standalone grid without React or a canvas reproduced 852 → 48 with the grid item still 852. An in-flow child, a static board, or a grid item with an explicit 100% height prevented it. The first standalone reduction did not reproduce it. Its grid had hidden overflow, which also prevented the failure in the later reduction (`minimal.log`, `reduced.log`).

**Inferred cause.** In this WebKit layout, adding an out-of-flow child to the positioned board invalidates its percentage height. WebKit appears to use the in-flow header height during that layout instead of the stretched grid item's height. I did not inspect WebKit internals.

**Observed fix and review.** The demo now sets `height: 100%` on `.demo-view` so the board has an explicit containing height relative to its grid track. The SDK root, stage and notification logic are unchanged. No timer, forced layout read, browser detection or message clamp was added to the application.

| Observed at 393 × 852     | Root and stage | Message and Undo | After a canvas tap                                      |
| ------------------------- | -------------- | ---------------- | ------------------------------------------------------- |
| WebKit before, 10/10      | 48 px          | y −76 to −32     | 9/10 still collapsed, 1/10 recovered after a screenshot |
| WebKit after, 10/10       | 852 px         | y 728–772        | 10/10 full height                                       |
| Chromium before and after | 852 px         | y 728–772        | Full height                                             |

**Observed controls.** The pane stayed 852 px tall. The intact dock started at 780, leaving an 8 px gap (`delete-before.log`, `delete-after.log`). Duplicate and Lock also kept 852 px after the fix (`actions-after.log`). Before and after, both engines kept a 1280 × 760 desktop board after keyboard Delete, 639.5 × 760 side-by-side panes, 393 × 425.5 stacked panes and a 351 × 621 independently sized host. Stage and root matched each host (`controls-before.log`, `controls-after.log`).

### Screenshots and probe limitations

**Observed.** The PNGs are `{before,after}-{webkit,chromium}-{closed,open}.png` and `delete-{before,after}-{webkit,chromium}-delete.png`. WebKit screenshot capture can itself restore the board's height. With the original pane CSS applied at page load, I recorded 48 px immediately before capture and 852 px immediately after it, with Undo still at −76 (`capture-original.log`). The frame `delete-webkit-original-frame.png` from `webkit-original-pane.webm` shows the collapsed layout without a screenshot interrupting it (`recording.log`). Changing the pane CSS after mount did not reproduce the failure (`capture.log`).

**Observed setup and failures.** The first preview port, 4395, was occupied. I used 43951 and stopped that server before the gate (intentional SIGTERM, npm exit 143). The first Kanban probe's exact example name missed the button in both browsers. With the corrected locator, a nonpersistent WebKit page remained on the gallery and timed out waiting for the card or save state. A fresh persistent WebKit profile opened the example. The first shared probes used the preset's 659 px default height. I repeated them with 852 px explicitly set and used those results above. The focused test logs include the expected red results described above. Focused lint and formatting passed (`lint-final.log`). Installation succeeded and npm reported seven dependency vulnerabilities (`install.log`).

## Verification

**Observed.** The Mac had 14 logical CPUs. I checked load before timed runs. The one-minute average was 21.58 at the start of the first Delete series, with 57.82% CPU idle at that sample. The gate ran in the order below, strictly serial, on clean commit `d0588975e575e5e1bd89c10cf1b3b6c55de6620c`. Each log starts with that SHA. Each browser suite used one worker and zero retries. Port 4173 was free before each browser suite and 4174 was also free before offline.

| Log           | CPU idle at start | Observed result                                                                                                                                                 |
| ------------- | ----------------: | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check.log`   |            81.75% | `npm run check` passed formatting, lint, typechecking and 1,958 tests across 204 files with `NODE_OPTIONS=--max-old-space-size=6144` and `VITEST_MAX_WORKERS=2` |
| `default.log` |            83.30% | 666/666 passed, including all three R8-L cases                                                                                                                  |
| `shared.log`  |            77.89% | 41/41 passed                                                                                                                                                    |
| `offline.log` |            80.26% | 48/48 passed                                                                                                                                                    |

**Observed.** Vitest printed “Checkpoint verification failed” and “Checkpoint write failed” during the passing unit suite. All gate commands exited zero. I retained the tested commit in `tested.bundle` and amended only this report into item 2 after the gate. No application or test file changed after verification.

**Observed coverage limits.** Physical phones, real IME and screen readers were not verified.
