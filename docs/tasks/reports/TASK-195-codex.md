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

### Round 2 · Boards that occupy part of the window

**Observed on `fae0b86`.** I measured (d) first. With a 351 × 621 board at the top of a 393 × 852 window, the dialog started 36 px above the visible area. Overriding just `top` with the old `50%` put it at 152–469, inside the area. This confirmed a regression in the first fix (`round2/d-before.log`).

**Observed in WebKit and Chromium.** These are window y coordinates in CSS pixels, rounded except at the split boundary. The logs in `round2/` are `split-projected.log`, `bands-before.log`, `landscape-seeded.log`, `split-final.log` and `bands-final.log`. Closing the keyboard restored the original dialog bounds in every case.

| Case              | Board     | Visual viewport | Size on `fae0b86` | Size after | W after |
| ----------------- | --------- | --------------- | ----------------- | ---------- | ------- |
| (d) Short host    | 0–621     | 90–516          | 54–372            | 144–462    | 314–358 |
| (a) Lower pane    | 426.5–852 | 0–516           | 480–798           | 426.5–516  | 471–515 |
| (a) Offset 150    | 426.5–852 | 150–516         | 451–768           | 426.5–516  | 471–515 |
| (a) Offset 250    | 426.5–852 | 250–516         | 427–693           | 426.5–516  | 471–515 |
| (b) Inset host    | 200–852   | 0–516           | 299–617           | 200–516    | 370–414 |
| (c) Below header  | 48–667    | 0–331           | 55–372            | 48–331     | 218–262 |
| Landscape         | 0–393     | 40–190          | 40–190            | 40–190     | 146–190 |
| Full window       | 0–852     | 0–516           | 99–417            | 99–417     | 269–313 |
| Short full window | 0–667     | 90–331          | 90–331            | 90–331     | 260–304 |

**Observed.** With the keyboard edge fixed at 516, increasing the offset did move the original lower-pane dialog, but both buttons stayed hidden. After the change the dialog scrolled internally by 125 px in that pane and by 64 px in landscape, where W had been at 210–254. W retained focus and the value `240`. Apply and Close could each scroll into view and pass trial taps. The full-window closed bounds stayed at 267–585 and 175–492.

**Inferred cause.** The first rule mixed a board-relative height with distances measured from the window edges. It could neither locate a pane below the top of the screen nor account for space below a short board.

**Observed in review.** The phone Size hook reads its containing layer's bounds, intersects them with the visual viewport measured in `phone-layout.ts`, then converts the result to local coordinates. The workspace helper would exclude the header and dock. A host resize, ancestor scroll or visual viewport change updates the placement. A height change can scroll the dialog to reveal a focused input without calling focus. Other dialogs, public types and the item 2 fix are unchanged.

**Observed safe areas.** Substituting top and bottom insets of 47 and 34 px left only 32 px for the lower-pane dialog with the first attempt at symmetric clearance. The cropped pane now excludes only the safe edges it overlaps, leaving 55.5 px at 426.5–482 with W at 437–481. The full-window safe-area check retained 107–284 (`safe-split-first.log`, `safe-split-final.log`, `safe-final.log`).

**Observed test failures and corrections.** The first red run caught the split and landscape cases but could read the previous frame on the short host. After waiting for the viewport update and checking centering, all three new Chromium cases failed before the production change (`size-red.log`, `size-red2.log`). During development WebKit placed the transformed top at 426.4 against 426.5. The test allows less than half a CSS pixel for rounding. Two Chromium runs saw a button end at 516.375. The test now centers each button for its trial tap and the layout avoids scrolling back to W on repeated measurements of the same height. All six focused tests passed in each engine (`final-chromium.log`, `final-webkit.log`).

**Observed setup issues.** The first landscape probes missed the sticky or its selection. Seeding the sticky resolved that. The first split probe timed out retapping the insertion point. Projecting the sticky through the pane camera resolved it (`bands-before.log`, `landscape-before.log`, `split-before.log`). Focused lint rejected a shorthand callback returning void. With a block body, lint and formatting passed (`lint-final.log`, `lint-final2.log`). I stopped the preview on 43951 before the gate (SIGTERM, exit 143).

### Other phone dialogs

**Observed.** I focused fields and measured the same 516 px keyboard edge at 393 × 852. Values below are rounded dialog bounds, not just field bounds. Both engines agreed unless specified. Closing the keyboard restored the first column (`dialogs.log`, `dialogs-shared.log`, `kanban-profile.log`).

| Dialog or sheet                        | Closed  | Open    | Open with 60 px offset |
| -------------------------------------- | ------- | ------- | ---------------------- |
| Move by                                | 456–844 | 128–516 | 128–516                |
| Sticky Edit                            | 362–772 | 106–516 | 60–516                 |
| Custom colour, Hex                     | 167–772 | 0–516   | 60–516                 |
| New section, title                     | 406–772 | 194–516 | 60–516                 |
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

**Observed in round 2.** The focused Hex field spanned 546–590, 379–423 and 411–455 (410–454 in Chromium) in column order. The section title spanned 538–590, 282–334 and 148–200. `section-list.tsx` displays the section name from `texts.title` and has an outline search field. I measured the editable title in the new section inspector (`round2/fields.log`).

**Observed limits.** Both Link views, the command palette, Rename and Versions extend below the keyboard edge. Versions starts below it, including the name field at 627–671. Share's link is read-only and the keyboard was simulated there as a control. These dialogs are outside `.blanco-phone` and do not inherit its viewport variables. The other measured phone sheets already followed the keyboard.

**Inferred scope.** Applying the Size rule alone would not give those other dialogs the missing viewport inputs. I left them unchanged.

## 2 · The 48 px board

**Observed.** The new Delete test was red in WebKit before the grid change, showing a root height of 48 instead of 852. Chromium already passed (`layout-red.log`, `layout-chromium-before.log`). **CI installs only Chromium and cannot catch this WebKit failure.** The same test runs in CI without a WebKit dependency. It checks pane, board and stage bounds, the notification and Undo above the dock, and that tapping Undo restores the sticky.

**Observed trigger.** Delete, Duplicate and Lock all inserted an absolutely positioned notification lane directly under the board. Each collapsed the WebKit root and stage. Opening the selection menu, going Back, closing Size or Details, removing the selection bar alone and setting the notice clearance variable alone preserved 852 px. Suppressing that variable write during Delete did not help. Hiding the lane prevented the collapse. Changing the header to 87 px changed the collapsed height to 87 px (`cause.log`, `isolate.log`).

**Observed isolation.** Adding an absolute child to a blank board reproduced the failure without a command. An empty absolute child on a board with a selected sticky also reproduced it. Static, relative, fixed, hidden and nested controls did not (`synthetic.log`). A small standalone grid without React or a canvas reproduced 852 → 48 with the grid item still 852. An in-flow child, a static board, or a grid item with an explicit 100% height prevented it. The first standalone reduction did not reproduce it. Its grid had hidden overflow, which also prevented the failure in the later reduction (`minimal.log`, `reduced.log`).

**Inferred cause.** In this WebKit layout, adding an out-of-flow child to the positioned board invalidates its percentage height. WebKit appears to use the in-flow header height during that layout instead of the stretched grid item's height. I did not inspect WebKit internals.

**Inferred.** An SDK host using a stretched grid item without an explicit height may still encounter the WebKit collapse.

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

### Round 1 verification

**Observed.** The Mac had 14 logical CPUs. I checked load before timed runs. The one-minute average was 21.58 at the start of the first Delete series, with 57.82% CPU idle at that sample. The gate ran in the order below, strictly serial, on clean commit `d0588975e575e5e1bd89c10cf1b3b6c55de6620c`. Each log starts with that SHA. Each browser suite used one worker and zero retries. Port 4173 was free before each browser suite and 4174 was also free before offline.

| Log           | CPU idle at start | Observed result                                                                                                                                                 |
| ------------- | ----------------: | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check.log`   |            81.75% | `npm run check` passed formatting, lint, typechecking and 1,958 tests across 204 files with `NODE_OPTIONS=--max-old-space-size=6144` and `VITEST_MAX_WORKERS=2` |
| `default.log` |            83.30% | 666/666 passed, including all three R8-L cases                                                                                                                  |
| `shared.log`  |            77.89% | 41/41 passed                                                                                                                                                    |
| `offline.log` |            80.26% | 48/48 passed                                                                                                                                                    |

**Observed.** Vitest printed “Checkpoint verification failed” and “Checkpoint write failed” during the passing unit suite. All gate commands exited zero. I retained the tested commit in `tested.bundle` and amended only this report into item 2 after the gate. No application or test file changed after verification.

### Round 2 verification

**Observed.** All four commands ran in order on clean commit `b23c19daff5b3bd4141fb199e8640b653a5f7bac` and exited zero. Each log under `/tmp/blanco-task195-evidence/round2/` starts with that SHA and records the load before the run. Port 4173 was free for each browser suite, as was 4174 for offline. Each used one worker and zero retries.

| Log           | Start (Taipei) | CPU idle | Observed result                                                                                               |
| ------------- | -------------- | -------: | ------------------------------------------------------------------------------------------------------------- |
| `check.log`   | 14:24:23       |   81.39% | Formatting, lint, types and 1,958 tests in 204 files passed with the same heap and worker settings as round 1 |
| `default.log` | 14:26:21       |   82.80% | 669/669 passed, including all six R8-L cases                                                                  |
| `shared.log`  | 14:34:43       |   83.31% | 41/41 passed                                                                                                  |
| `offline.log` | 14:36:44       |   80.54% | 48/48 passed                                                                                                  |

**Observed.** Vitest again printed “Checkpoint verification failed” and “Checkpoint write failed” during the passing unit suite. Vite logged four unhandled “ResizeObserver loop completed with undelivered notifications” errors in the passing default suite. Three appeared among the selection dock results, as in round 1, and one among the table results. None appeared among the R8-L results. The log does not identify the responsible observer.

**Observed.** I retained the tested commit in `round2/tested.bundle`. Only this report was added to the round 2 commit after the gate.

**Observed coverage limits.** Physical phones, real IME and screen readers were not verified.
