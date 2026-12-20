# TASK-173 — Start page and shared-board form

R5-M introduces the proposed `display` token for both page titles. The shared-board creation form uses the start page’s surfaces, primary button states and link colour. Its native select and text field use the control border and medium radius.

## Visual evidence

The captures compare base `efc39e7` with `c315952`. Each cell lists the before and after PNGs in `/tmp/blanco-task173-evidence/`.

| Viewport   | Page                        | Before                | After                |
| ---------- | --------------------------- | --------------------- | -------------------- |
| 1440 × 900 | Start                       | before-1440-start.png | after-1440-start.png |
| 1440 × 900 | Shared board, empty         | before-1440-empty.png | after-1440-empty.png |
| 1440 × 900 | Shared board, title entered | before-1440-typed.png | after-1440-typed.png |
| 390 × 844  | Start                       | before-390-start.png  | after-390-start.png  |
| 390 × 844  | Shared board, empty         | before-390-empty.png  | after-390-empty.png  |
| 390 × 844  | Shared board, title entered | before-390-typed.png  | after-390-typed.png  |

Chromium measured both headings at 28 px, weight 600, with a 36 px line height. Both fields measured 40 px tall on desktop and 44 px on phone, with 16 px phone input text. The phone return link also has a 44 px minimum target.

## Verification

All four gates ran on the Mac at `c315952ee90a2a9ec36c6adc954c0e51097af654`. Logs in the evidence directory begin with that SHA. The browser suites ran serially with zero retries.

| Command                            | Result                                                                                               | Log             |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------- |
| `npm run check`                    | Passed format, lint, typecheck and all 1,797 tests, including the 85 design-token and contrast tests | check-final.log |
| `npm run e2e -w apps/demo`         | 634 passed                                                                                           | e2e.log         |
| `npm run e2e:shared -w apps/demo`  | 37 passed, including creating a real shared board from the start page                                | e2e-shared.log  |
| `npm run e2e:offline -w apps/demo` | 11 passed                                                                                            | e2e-offline.log |
