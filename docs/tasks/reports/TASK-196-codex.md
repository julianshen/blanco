# TASK-196 · Phone dialogs above the keyboard

**Observed.** I started `task/196` at `077ccc1`. The evidence directory is `/tmp/blanco-task196-evidence/`. I used Playwright Chromium and WebKit on the Mac with a simulated visual viewport. I overrode its height and top offset, dispatched resize and scroll, then removed the overrides in the tests.

## 1 · Placement

**Observed on both engines.** The table gives rounded vertical bounds in window CSS pixels at 393 × 852. Each cell shows the dialog followed by its field in parentheses. Before the fix, opening the keyboard left the closed bounds unchanged at both offsets. After the fix, closing it restored those same bounds. The keyboard edge stayed at 516 (`before.log`, `after.log`).

| Dialog                     | Closed, and open before | Open after, visible 0–516 | Open after, visible 60–516 |
| -------------------------- | ----------------------- | ------------------------- | -------------------------- |
| Link to URL                | 289–563 (354–402)       | 121–395 (186–234)         | 151–425 (216–264)          |
| Link to object, no matches | 293–559 (358–406)       | 125–391 (190–238)         | 155–421 (220–268)          |
| Command palette            | 170–852 (260–304)       | 0–516 (89–133)            | 60–516 (149–193)           |
| Start page Rename          | 316–536 (407–451)       | 148–368 (239–283)         | 178–398 (269–313)          |
| Shared Versions            | 525–772 (627–671)       | 269–516 (371–415)         | 269–516 (371–415)          |

**Observed screenshots.** The 40 PNGs for these five cases follow `{before,after}-{webkit,chromium}-{Link,Linkpicker,Commandpalette,Rename,Versions}-{closed,open}.png`. Each is 1179 × 2556 at 3× scale. The open captures show the app with a simulated keyboard edge and no painted keyboard. Some closed images differed in pixels (`closed-diffs.log`). For example, in WebKit the Link picker button background at (82, 467) changed from RGB (250, 250, 251) to (243, 243, 246). **Inferred.** The shade difference is consistent with capturing a touch transition at different times.

**Observed safe areas.** With simulated top and bottom insets of 47 and 34 px and the visible interval 60–331, both engines placed both Link views and the palette at 107–284, and Rename and Versions at 107–297. The focused fields fit inside each dialog (`after.log`).

**Observed controls.** The board header stayed at 8–56 and its editable title at 10–54. At offset 60 the field was entirely above the visible area. Share's read-only invite link stayed at 269–313 in WebKit with the dialog at 42–810. In Chromium I recorded 266–310 inside 21–831 in the first run and 258–302 inside 12–840 in the second. Within each run the keyboard did not move Share. Both controls are unchanged. New comment measured 529–772 closed and 273–516 at both open offsets, matching TASK-195's `dialogs-shared.log`.

**Observed in review.** Item 1 (`0341c36`) generalizes the TASK-195 measurement inside React. It intersects the containing layer with the visual viewport and converts the result to board coordinates. Size retains its closed placement calculation. Link and the palette use the new bounds only with the phone keyboard open. In a very short pane the palette keeps the heading and result count accessible but visually hides them to fit the input and a command. The demo shares the comment panel's viewport subscription with Rename and Versions and uses window coordinates for their fixed positioning. Versions also measures its board. Cleanup removes viewport, window and scroll listeners and disconnects resize observers. No public API, CI configuration, TASK-167 test or TASK-195 test changed.

## 2 · Scrolling past the focused field

**Observed.** With the original production files the lower pane started at 426.5. With W still focused, I scrolled to Close and moved the keyboard edge from 516 to 526. Close then ended at 559.375 (`red.log`, `base-repeat.log`). With item 1 alone the same test failed again. Link's Cancel ended at 623.1 against 526 and Rename's Save name at 105.3 against 80 (`scroll-red.log`). All three passed after item 2 (`scroll-fix.log`).

**Inferred cause.** Focus survives a manual scroll. Looking only at the field after the resize cannot distinguish a field newly covered by the keyboard from a field the user already scrolled past.

**Observed in review.** The layout now checks for vertical overlap with the old dialog before writing the new bounds. A partially visible input counts as visible. If the field was already outside, the layout leaves scrolling to the browser, including any clamping to the new scroll range. It never calls focus. Otherwise it reveals the field when necessary. The tests check that a visible W stays in view and that focus and typed values survive resizing.

## Verification

**Observed red tests and setup.** On `077ccc1`, all 11 original Chromium checks failed on bounds, including the lower pane, the 667 px palette and Versions, and Size (`red.log`). With the original production files temporarily restored for the final Size and short-host checks, the 351 × 621 host also failed for Link search and the palette. Link to URL already fit (`base-repeat.log`). The files were returned to item 1 immediately afterward. Additional tests caught a clipped focused Link result on two layouts after a second resize and an offscreen active command when filtering a scrolled lower-pane palette (`extra-red.log`). All seven focused list cases passed after the corrections (`extra-fix.log`).

**Observed.** The first focused lint reported missing return types on three hooks and a void callback shorthand. After correction, focused lint, formatting and typechecking passed (`lint1.log`, `lint2.log`, `lint-final.log`). Installation succeeded with seven npm audit findings and install-script warnings (`install.log`). I stopped the isolated Vite preview on 43961 with SIGTERM before the gate (exit 143).

**Observed focused results.** Chromium and WebKit each passed 24/24, comprising the 16 new cases, all six TASK-195 checks and both TASK-167 checks (`focused-chromium.log`, `focused-webkit.log`). They exercised keyboard opening, offsets, closing, the 393 × 852 and 393 × 667 windows, the lower pane, the short host, 44 px targets and result navigation. The Mac's one-minute load was 17.52 at the first measurements. The first scroll regression run sampled 0% idle. The independent base check reproduced the Size failure at 41% idle.

**Observed gate.** The four commands ran strictly in order on clean commit `a29f8304e9554066db51b23988d72026ece627cd`. Every log starts with that SHA and records load before the run. Port 4173 was free before each browser suite, and 4174 was also free for offline. Each browser suite used one worker and zero retries.

| Log           | Start (Taipei) | CPU idle | Result                                                                                                                                               |
| ------------- | -------------- | -------: | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check.log`   | 15:45:21       |   31.69% | `npm run check` passed formatting, lint, types and 1,958 tests in 204 files with `NODE_OPTIONS=--max-old-space-size=6144` and `VITEST_MAX_WORKERS=2` |
| `default.log` | 15:48:19       |   11.83% | 685/685 passed, including all 16 R8-M cases                                                                                                          |
| `shared.log`  | 15:58:31       |   77.12% | 41/41 passed                                                                                                                                         |
| `offline.log` | 16:00:52       |   12.27% | 48/48 passed                                                                                                                                         |

**Observed diagnostics.** Vitest printed “Checkpoint verification failed” and “Checkpoint write failed”. Vite logged three “ResizeObserver loop completed with undelivered notifications” errors among the selection dock results in `default.log`, as in TASK-195. None appeared among the R8-M results. The log does not identify the observer. All four commands exited zero. I retained the tested commit in `tested.bundle` and amended only this report into item 2 afterward.

**Coverage limits.** Physical phones, real IME and screen readers were not verified.

## Round 2 · Result scrolling and initial Link focus

**Observed.** I measured both failures on clean `a4cfdbf` before editing. Chromium and WebKit agreed to within 1 CSS px at 393 × 852. All logs below are in `/tmp/blanco-task196-evidence/round2/`. The measurements in `before.log` and `after.log` use the same simulated viewport.

### Results lists

**Observed.** Each palette run started with the keyboard edge at 516, offset 0 and list scrollTop 600. Moving the edge to 526 or 506, or keeping it at 516 and panning the top to 8, reset scrollTop to 0 in all three cases. After the fix it stayed at 600. ArrowDown then exposed the next command. In Link search, the focused button at 42–86 was inside the dialog but outside the list at 122–420. Moving the edge to 506 reset the list from 80 to 0 before the fix and left it at 80 afterward.

**Inferred cause.** The palette used the search field's visibility to decide whether to scroll to the active command. Link checked the result against the outer dialog. Neither check could tell that the user had scrolled past a result in its own list.

**Observed in review.** Both checks now sample vertical overlap with the result's own list before writing the new height. Arrow navigation and filtering are unchanged.

### Link opened from the palette

**Observed.** I selected a sticky in the lower pane, typed `link` in the palette and tapped Link with the keyboard already open. The URL input received focus after the dialog had its compact height. The table shows window y coordinates.

| Keyboard edge | Dialog    | URL before | URL after | URL after a further 1 px increase in the edge |
| ------------- | --------- | ---------- | --------- | --------------------------------------------- |
| 516           | 426.5–516 | 492–540    | 467–515   | 467–515                                       |
| 470           | 426.5–470 | 492–540    | 424–472   | 425–473                                       |

**Observed.** Before the fix the 1 px change at 470 left the input entirely outside. Afterward the 48 px input fills the available 43.5 px, then 44.5 px. The dialog scrolls without changing focus or reducing the input's height.

**Inferred cause.** The first layout ran too early to reveal the input. Once it was completely hidden, the existing resize guard treated it like a field scrolled away intentionally. **Observed in review.** Link now listens once for initial focus when it mounts with the keyboard up. Cleanup removes the listener. No timer, focus call or public API change was added.

**Observed controls with the keyboard already up.** At edge 516, reopening an existing object link through the palette focused Search objects at 467–515. Switching from URL to search also worked. The lower-pane palette opened with its input at 426.5–470.5. Start page Rename focused Board name at 239–283. Shared Versions focused its heading with the name input at 371–415. Size was absent from palette results, and its toolbar button disappeared with the keyboard up. I opened More selection actions first, raised the keyboard and pressed Enter on Position and size. Size focused its heading, with the first unfocused input below the visible band at 526–570. These results held in both engines before and after (`others-before.log`, `check-others.log`, `seed.log`, `controls-after.log`).

**Observed setup failures.** Directly seeding the link did not open search. Waiting for search, tapping the missing Size button and tapping the menu entry timed out in both engines. Creating the link through the UI and using Enter for the menu entry resolved the probe failures. I stopped the preview before the gate (SIGTERM, exit 143).

### Round 2 verification

**Observed.** Six tests failed before the fix in each browser, covering three palette movements, one Link list movement and two URL openings. The control for opening the keyboard with a visible active command already passed (`red-chromium.log`, `red-webkit.log`). All seven then passed. Each browser passed 31/31 focused tests, including the entire 23-case TASK-196 spec and the unchanged TASK-167 and TASK-195 tests (`focused-chromium.log`, `focused-webkit.log`). Focused lint, formatting and typechecking passed (`lint.log`).

**Observed gate.** I checked load before the timed runs. The gate ran strictly in order on clean commit `adca11d2617f942b8b68214c7db51154228fad05`. All four logs start with that SHA and end with exit 0. Each browser suite used one worker and zero retries. Port 4173 was free before each suite, as was 4174 before offline.

| Log           | Start (Taipei) | CPU idle | Observed result                                                                                                                  |
| ------------- | -------------- | -------: | -------------------------------------------------------------------------------------------------------------------------------- |
| `check.log`   | 16:21:25       |   60.33% | `npm run check` passed formatting, lint, types and 1,958 tests in 204 files with the same CI heap and worker settings as round 1 |
| `default.log` | 16:23:30       |   76.14% | 692/692 passed, including all 23 R8-M cases                                                                                      |
| `shared.log`  | 16:32:20       |   76.90% | 41/41 passed                                                                                                                     |
| `offline.log` | 16:34:36       |   71.44% | 48/48 passed                                                                                                                     |

**Observed diagnostics.** Vitest printed “Checkpoint verification failed” and “Checkpoint write failed”. Vite again logged three “ResizeObserver loop completed with undelivered notifications” errors among the selection dock results and none among the R8-M results. I saved the tested commit in `tested.bundle` and added only this report after verification. Physical phones, real IME and screen readers were not verified.

### Follow-ups left unchanged

**Reported by review.** An invalid URL error can appear outside a short visible area. Lower-pane Link search can retain some scroll after the keyboard closes. At 393 × 667 with the keyboard edge at 331, none of the lower pane is visible and its dialogs collapse. I left all three cases unchanged.
