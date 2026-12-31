# TASK-198 · Link errors above the keyboard (R8-O)

**Observed.** I worked on `task/198` in `~/prj/blanco-t198` from `origin/main` at `4e8b316`. Evidence is under `/tmp/blanco-task198-evidence/`. The code and tests are in `3232f0e`.

## Before and after

**Observed.** I submitted `not a url` in the demo using both Enter and a tap on Save, in Playwright Chromium and WebKit. The measurements use CSS pixels and a simulated visual viewport. “Both” means that the complete reason and URL field were inside the dialog. “Below” measures from the dialog bottom to the top of the reason. Heights are visible client height / scroll height **with** the error.

| Layout and keyboard edge     | Height before → after | Before Enter                       | Before Save                                 | After either action                         |
| ---------------------------- | --------------------- | ---------------------------------- | ------------------------------------------- | ------------------------------------------- |
| 393 × 852, none and 516      | 321/321 → 317/317     | Both                               | Both                                        | Both                                        |
| 351 × 621 host, none and 516 | 321/321 → 317/317     | Both                               | Both                                        | Both                                        |
| 393 × 667, none and 331      | 321/321 → 317/317     | Both                               | Both                                        | Both                                        |
| Lower pane, none             | 321/321 → 317/317     | Both                               | Both                                        | Both                                        |
| Lower pane, 516              | 88/321 → 88/317       | Reason 103 px below, field visible | Reason 32–33 px below, field clipped at top | Full reason and lower edge of field visible |

**Observed.** In the tight pane the 48 px field, 4 px gap and 40.6 px reason took 92.6 px. After either action the field ended at y = 470.09 and the message spanned 474.09–514.69 in Chromium. WebKit measured 470.01 and 474.01–514.60. All 32 comparisons of the dialog before submission matched across the two worktree states, including the input and Save positions, scroll offset and height. See `matrix.mjs`, `before.log` and `after.log`. The 393 × 852 screenshots are `{before,after}-{chromium,webkit}-{lower,full}-516-{enter,save}.png` at 3× device scale.

## Behavior and review

**Observed.** Before the change the alert followed the form, with two buttons between it and the URL. Both views place a single alert immediately below their input, ahead of the actions or picker results. The field references its reason through `aria-describedby`. The URL retains its value and `aria-invalid`. The submission and viewport checks saw no focus change caused by the error. Typing cleared it and exposed the full input without moving the dialog frame.

**Observed.** I reviewed the changes before the gate. The local scroll calculation uses the input top and message bottom, prioritizing the bottom if the pair cannot fit. Before changing the height the layout reads whether the alert was fully visible. It then gives that alert priority over the focused field or picker result. With no message the existing focus and list behavior applies. There are no copy, public type, entry point, or CI changes.

**Inferred.** Sampling the alert before changing the height avoids pulling a user back from Cancel. Using one scroll target for that layout pass avoids competing adjustments for the field and its reason. Actual speech from assistive technology cannot be established by the DOM assertions.

## Tests and failures

- **Observed red.** All five new cases failed in each engine (`red-chromium.log`, `red-webkit.log`). Three lower-pane cases had an off-screen alert. The full board and desktop had gaps of 104 and 96 px respectively. All three refusal cases failed with a clipped alert in the 88 px jsdom model (`unit-red.log`).
- **Observed green.** All six Link unit tests passed (`unit-first.log`). The first browser run after the fix passed four of five per engine. After tapping Save, refocusing put the caret at the start and produced `xnot a url` instead of the test's expected `not a urlx` (`first-{chromium,webkit}.log`). The test now places the caret explicitly. All five passed in both engines (`second-{chromium,webkit}.log`), including closed and reopened keyboards, offsets 0 and 90, repeated viewport events with stable scroll, a deliberate scroll to Cancel, and resubmission. All 23 unchanged TASK-196 tests passed in each engine (`compat-{chromium,webkit}.log`). Focused ESLint and both workspace type checks passed (`lint-first.log`).
- **Observed refusal probes.** An external Playwright harness intercepted the local demo module in the browser to refuse session writes to the link property. The first harness timed out looking for Remove link in both engines because its setup had not established the link (`refusal.log`). The corrected setup saved a URL through the dialog before enabling the refusal. Two-line reasons for URL Save, an object choice and Remove link stayed in view at the 516 edge, with the keyboard closed, and across reopening, resizing and panning in both engines (`refusal2.mjs`, `refusal2.log`). These were controlled synchronous refusals.
- **Observed limits.** Physical phones, real IME and screen readers were **not verified**. The fully covered lower pane, retained search scroll and a focused result whose list is outside the dialog remain out of scope.

## Committed gate

**Observed.** The clean tested commit was `3232f0e8adb2476388757bcd3b79705f43c928e1`. Only this report followed. Each gate log starts with that SHA and records system load. `gate.sh` checked port 4173 before each browser suite and ran the suites serially with one worker and no retries.

| Log           | Result                                                                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `check.log`   | Passed formatting, lint, type checks and 1,972 tests in 206 files with `NODE_OPTIONS=--max-old-space-size=6144` and `VITEST_MAX_WORKERS=2` |
| `default.log` | 723 passed, including all five new cases and all 23 TASK-196 cases                                                                         |
| `shared.log`  | 41 passed                                                                                                                                  |
| `offline.log` | 49 passed                                                                                                                                  |

**Observed diagnostics.** `npm ci` succeeded with eight audit findings and deprecation and install-script warnings (`install.log`). Vitest printed “Checkpoint verification failed” and “Checkpoint write failed”. The default suite logged seven ResizeObserver loop errors about undelivered notifications, three near Board actions, three near selection-dock tests and one near a table test. The offline build warned about chunk size and module-level directives. All gate commands exited successfully.
