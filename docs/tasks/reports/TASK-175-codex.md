# TASK-175 — Round 5 follow-ups (R5-O)

Tested on the Mac against base `e3382c5` and implementation `a500e3b`. Evidence is in `/tmp/blanco-task175-evidence/`. Each verification log starts with the tested SHA. Baseline tests added for this task ran against unmodified base product code.

## Changes and evidence

1. **D-01, storage refusal.** Clicking Your boards starts navigation. Looking up all statuses immediately could resolve both Save state and Object dimensions on the departing board. The test now waits for the Start a board heading before checking the temporary-storage notice. The original test failed 11/20 times. The revised test passed 20/20 (`base-repeat.log`, `repeats-final.log`).
2. **X-09, editing a linked sticky.** The link dialog’s deferred close handler focused the stage unconditionally. When the user had already opened the sticky editor, the resulting blur closed that editor. The original test failed 2/20 times. With the clock paused during dialog dismissal, the new test observed the editor focused, flushed pending cleanup, then observed the editor disappear on base (`clock-red.log`). The product fix restores stage focus only when the document has no focused control. The test keeps its original editing and page-count assertions and passed 20/20 on the final code (`repeats-final.log`).
3. **R5-H, offline update.** The start-page test now names both tested widths and sets each viewport once. It retains the exact token-gap assertion. See `offline.log`.
4. **R5-M / Q-02, shared create form.** New browser assertions cover the three controls, phone type size and phone link target. On base the desktop button was 44 px instead of 40 px, and phone button text was 14 px instead of 16 px. Select and input already met the requirements. The button now uses the corresponding gallery tokens. Restoring the 44 px desktop minimum failed the exact-height assertion (`form-base.log`, `mut-height.log`, `form-final.log`).
5. **Demo Vitest project.** The root project list now declares the demo with `extends: true`, its own include and setup file, and the inherited timeout. The setup file clears the scroll spy before each test. The export-dialog teardown no longer clears it a second time. Both project runs had 11 files and 21 passing tests (`demo-base.log`, `demo-final.log`).
6. **Shared gallery styles.** Select uses the common focus-visible rule. Gallery variables own the shared width, and the existing shared panels consume that same value. Disabled primary buttons keep their resting background on hover. Re-enabling the old hover selector changed the disabled button from rgb(102, 80, 199) to rgb(88, 67, 179) and failed the new assertion (`mut-hover.log`).
7. **Type table.** Display is listed beside heading as the working page-title value accepted in PR #55. The format gate covers the table (`check-final.log`).

## Screenshots

| Viewport   | Base            | Final          |
| ---------- | --------------- | -------------- |
| 1440 × 900 | before-1440.png | after-1440.png |
| 390 × 844  | before-390.png  | after-390.png  |

All four captures show the keyboard focus ring on the select and the pointer over the disabled button. At phone width, changed pixels are confined to the button. At desktop width, the 4 px button-height correction also shifts the link below it up by 4 px. The pixel-difference bounds are in `pixels.log`.

## Final gate

All gates passed at `a500e3b1b54e472451e19fa131f3601dc191d1c9` on the Mac. The three browser suites ran serially with zero retries.

| Gate                  | Result                                                                  | Log             |
| --------------------- | ----------------------------------------------------------------------- | --------------- |
| `npm run check`       | Format, lint and typecheck passed. 1,797 tests passed across 199 files. | check-final.log |
| Default browser suite | 637 passed                                                              | default.log     |
| Shared browser suite  | 37 passed                                                               | shared.log      |
| Offline browser suite | 11 passed                                                               | offline.log     |
