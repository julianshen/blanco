# TASK-197 · Replacing a board name (R8-N)

**Observed.** I worked on `task/197` in `~/prj/blanco-t197` from `origin/main` at `a6f75fe`. Item 1 is `bfde29f`. Item 2 includes this report. All evidence below is under `/tmp/blanco-task197-evidence/`.

## Before and after

**Observed.** Playwright at 393 × 852 with the iPhone 15 profile, local blank boards and keyboard typing. Both engines gave the same result except where noted. The selection is in UTF-16 offsets.

| Action                                                     | Before (`before.log`)                                                      | After (`after.log`)                                                                                         |
| ---------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Open the header and type `Trip`                            | Caret 14, `Untitled boardTrip`                                             | Selected 0–14, `Trip`                                                                                       |
| Open Rename and type `Trip` immediately                    | Chromium appended at 14. WebKit inserted at 0, giving `TripUntitled board` | Focused, selected 0–14, `Trip`                                                                              |
| Open Rename, tap the middle of the input, then type `Trip` | Caret 14, `Untitled boardTrip`                                             | Chromium retained 0–14 and produced `Trip`. WebKit placed the caret at 14 and produced `Untitled boardTrip` |
| Tap the canvas after editing in the header                 | Focus on Whiteboard, draft still open                                      | Focus on Whiteboard, field closed, title `Trip`. Reload kept it                                             |

**Observed.** Typing immediately replaces the name in both engines. The instrumented Chromium tap made no further call to select. Screenshots for the immediate typing cases are `{before,after}-{chromium,webkit}-{header,rename}-{open,typed}.png`, at 3× scale. All four after-opening images show the selection. In both engines, the header input's top stayed at 10 px and Rename's at 406.64 px.

## Review of the changes

- **Observed.** The header selects on attachment with a stable ref and a guard for an already selected name. Rename selects after the native modal opens. Delete has no name field. The dialog actions, TASK-196 placement, public types and exports are unchanged. On phone and desktop, reopening selected all of `Trip`. A caret edit across a visual viewport resize produced `Road Trip`.
- **Observed.** In WebKit the outline tap blurred to a null destination before its heading received focus. An outside mouse press during a tap distinguishes that case from a bare blur. The listeners belong to the mounted input and are removed on detach. Both engines kept the draft open when blurred directly, made inert or disabled. Canvas, Board actions and Board outline each produced one board-title write and retained destination focus. Enter wrote once and Escape, empty and unchanged wrote zero times. Each browser case checked the name after reload.
- **Observed.** The unit tests exercised a failed save followed by Enter or another blur, unchanged caret and outside focus on failure, Enter plus blur before confirmation, both orders of final input and composition end with a second board editing, and window blur, inert, disabled and unmount. The submission guard takes effect before React rerenders. The pending marker stayed true even when the displayed title caught up before the promise resolved.
- **Observed.** With a waiting service worker, the offline test aborted the first title write in IndexedDB and invoked Update through Board actions. Update refused, the page remained editable, and the field retained `Trip`, its error and the pending marker. Enter succeeded on retry. No existing test was changed to accept different blur behavior.
- **Inferred.** Update and Reload retain their protection. `offline-reload.ts` checks for edits before it publishes busy. `offline-status.tsx` checks composition and pending text before freezing the page. The header keeps a changed name pending through the write and on failure. The save path checks for a connected, enabled field outside inert ancestors, including after deferred composition. An inert transition alone cannot start a write. The direct worker test exercised Update.

Physical phones, real IME and screen readers were **not verified**.

## Red tests and intermediate failures

**Observed.**

- On `a6f75fe` all four selection tests failed in each engine on the typed value (`select-red-{chromium,webkit}.log`). With the first fix, WebKit passed and two Chromium phone assertions failed because the first tap retained the selection (`select-{chromium,webkit}.log`). The instrumented calls showed no new select on tap, and two header calls at mount during development ref replay (`caret2.log`). I guarded the repeated selection. The partial-edit test collapses the initial selection with ArrowRight before tapping and placing the caret. `select-green.log` and `select-lint.log` passed.
- On `bfde29f`, the five leave cases failed and Enter and Escape passed (`blur-red.log`). The outline modal hid the background header from role queries. That first assertion could not establish the title behind the modal. In `blur-first.log` only outline failed in both engines for that reason. Checking the actual header DOM, focused heading, write count and reload passed (`outline.log`). The offline test first saw Update refuse but no failed-write error because blur had made no attempt (`update-red.log`).
- Four of five unit cases were red. Both retries had zero calls, composition submitted early, and the Enter/blur harness initially remounted the provider (`unit-red.log`). Keeping the plugin list stable exposed the premature false pending marker (`unit-red-stable.log`). Five passed in `unit-first.log`. Adding the final-input-after-compositionend case caught a write of `に` instead of `日本` (`ime-order-red.log`). Reading the same field in a microtask after composition end passed both same-turn orders. All six passed in `unit-green.log`.
- `lint-first.log` reported two unbound IndexedDB methods and four async callbacks missing await. Using the method descriptors and awaiting promise settlement cleared them. Focused ESLint and both workspace type checks passed (`lint-second.log`, `lint-final.log`). `focused-final.log` passed all 11 board-name cases plus the offline Update case in each of Chromium and WebKit. WebKit remains a local check.
- `npm ci` succeeded with seven audit findings, deprecation warnings and install-script warnings for esbuild and fsevents. The focused Vite log recorded four ResizeObserver loop errors about undelivered notifications. See the comparison below.

## Committed gate

**Observed.** The clean tested commit was `11732c8916e5592363eaa97c39ae45aaf0ae9210`, preserved in `tested.bundle` against `a6f75fe`. Only this report was added to item 2 after testing. The SHA heads each log. `gate.sh` recorded load, checked port 4173 before each browser suite, and ran the suites in order with one worker and no retries. `fixture.log` records the seed-39 fixture.

| Log           | Result                                                                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `check.log`   | Passed formatting, lint, type checks and 1,964 tests in 205 files with `NODE_OPTIONS=--max-old-space-size=6144` and `VITEST_MAX_WORKERS=2` |
| `default.log` | 703 passed                                                                                                                                 |
| `shared.log`  | 41 passed                                                                                                                                  |
| `offline.log` | 49 passed                                                                                                                                  |

**Observed.** The gate exited successfully at every step. Vitest printed “Checkpoint verification failed” and “Checkpoint write failed”. These messages originate in the server's checkpoint paths in `apps/server/src/submit.ts`. The log did not identify individual emitting tests. The offline build warned about chunk size and module-level directives. The default Vite server logged five ResizeObserver loop errors with undelivered notifications, one around Board actions, three around selection-dock and one around a table test.

**Observed follow-up.** After the gate, `compare.log` and `tracero.log` compared the two UI files loaded directly from Git at the base and tested commits in Chromium at 393 × 852. Only the changed-title tap on Board actions on the new build reproduced the diagnostic in that comparison. No edit, unchanged, and Enter before opening the menu did not. The trace recorded one error between observer callbacks for the menu and header and the next callback for the root. The menu retained focus and measured 200 × 294 at (31, 62) across six subsequent frames. The browser test verified one write and persistence.

**Inferred.** Closing the editor when the write completes while the menu is being positioned appears to trigger another layout observation. The specific observer responsible is unconfirmed. The diagnostic remains open. I left shared placement code unchanged.

## Round 2

**Observed.** I started from `5097960` on `task/197`. Evidence below is under `/tmp/blanco-task197-evidence/round2/`. The code commit changes only the private header title editor and adds two test files. Existing tests, public types and exports, offline handling and menu placement are unchanged.

### Reproduction and fixes

**Observed.** In the phone probe, `input.blur()` left focus on the body, `Trip` pending and zero board writes. On the original build, tapping the canvas, Board actions, Board outline, Export or Sticky left that draft open with zero writes in Chromium and WebKit. Canvas and Board actions produced pointer-down without mouse-down. On the fixed build each destination received the interaction, the title closed and exactly one write recorded `Trip` (`before.log`, `after.log`).

**Inferred.** Once focus has left the input, another target cannot cause a second blur of that input. The previous outside mouse-down flag could miss the tap or outlive a cancelled gesture.

**Observed.** The editor now waits after a bare blur while the document is focused. A trusted outside pointer press, click or focus move in the focused document goes through the existing save guards. Refocusing the field or detaching it clears that wait. The editor no longer keeps a mouse-down flag. It remembers the opening title to avoid overwriting a newer prop with an untouched draft and resets composition when the input detaches. I reviewed the diff for focus restoration, duplicate writes, stale listeners, disabled and inert fields, and pending edits before the gate.

**Observed.** The first implementation closed on pointer-down even for Board actions. In both engines the empty and unchanged cases lost that button's click on both layouts (four failures per engine in `first-{chromium,webkit}.log`). In a held mouse press at phone size the trigger's left edge moved from 237 px in Chromium or 276 px in WebKit to 173.56 px before release. With a changed name it moved to 109 px. None of the six held presses opened the menu (`press-first.log`). Waiting for that trigger's click kept it in place through the press and all six opened the menu (`after.log`). The subsequent menu jump and ResizeObserver diagnostic remain a follow-up.

### Tests and limits

- **Observed red.** All 14 initial browser cases failed in each engine on `5097960` because the input remained mounted (`red-chromium.log`, `red-webkit.log`). The additional non-focusing control test failed in Chromium because there was no write to abort (`red-press.log`). All five new unit cases failed on the original code (`unit-red.log`). Leaving wrote the stale original title, restoring write access mid-composition blocked both leaving and Escape, and a bare blur saved after either pointer cancellation or drag end.
- **Observed green.** Both engines passed the 15 new and 11 existing browser cases (`second-chromium.log`, `second-webkit.log`). At 393 × 852 and 1280 × 800 the canvas and Board actions kept destination focus. Changed names wrote once and survived reload. Empty and unchanged names closed with zero writes and the original name after reload. The failed write left the draft, pending marker and error without taking focus. Enter retried successfully. Both title unit files passed all 11 cases. Focused ESLint and both workspace type checks passed (`lint-final.log`).
- **Observed limits.** The tests use bare blur for keyboard dismissal and dispatched window blur and focus events. The draft stayed open until an actual outside focus move. After completing the tap and held-press probes, `after.log` ended with a Playwright setup error from trying to open a second page in a single-page context. With an explicit browser context, switching headless tabs kept the document visible and focused in both engines (`tab-context.log`). Real app switching, physical phones, real IME and screen readers were **not verified**.

### Committed gate

**Observed.** The tested tree was clean at `1c6286f513fa70b356df5d06f01e05e67e339f79`. Only this report followed. Each log starts with the tested SHA and records load. The gate ran serially, checked port 4173 before each browser suite, and used one worker and no retries.

| Log           | Result                                                                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `check.log`   | Passed formatting, lint, type checks and 1,969 tests in 206 files with `NODE_OPTIONS=--max-old-space-size=6144` and `VITEST_MAX_WORKERS=2` |
| `default.log` | 718 passed                                                                                                                                 |
| `shared.log`  | 41 passed                                                                                                                                  |
| `offline.log` | 49 passed, including Update refusal after a failed title write                                                                             |

**Observed diagnostics.** The focused Vite server logged ten ResizeObserver loop errors about undelivered notifications. The default suite logged six more, three around Board actions and three around selection-dock tests. Vitest printed “Checkpoint verification failed” and “Checkpoint write failed” again. The offline build warned about chunk size and module-level directives. Every gate command exited successfully.
