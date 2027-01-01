# TASK-199 · Board actions while editing the name

**Observed.** Base `0e5c6db`, tested commit `6892cbbbc55937b05913c4011f9301394df018e6` on `task/199`. Evidence is in `/tmp/blanco-task199-evidence/`. Physical phones, real IME and screen readers are **not verified**.

## What moved

**Observed.** In `trace-base.log`, the click opened the menu, the input blurred and the menu took focus. On Chromium with an unchanged name, the first post-paint task saw the trigger already at 173.6 px but the menu still at 159 px. It moved to 95.6 px in the next sample. With a held write, the phone trigger moved from 237 to 109 px on completion while the identity group stayed 307 px wide and the button stayed 44 px wide. The menu was still at 159 px at the end of the trace.

**Inferred.** The initial placement can measure the editor before focus leaves it. A later scheduled measurement can be a frame late. After a slow save there may be no measurement at all, because neither observed width has to change and replacing the title form is not itself a floating surface mutation.

**Observed.** In the Chromium Trip trace, a resize callback ran at 439.7 ms. A menu style mutation caused the placement observer to disconnect and register its targets again during delivery. The deeper targets arrived, the loop error followed at 443.9 ms and the root arrived at 458 ms. `trace-desktop-base.log` also shows the menu left style changing during delivery. In `trace-fixed.log`, the title replacement and menu style update precede resize delivery, which includes the root. The traces wrap browser observers for diagnosis only. The tests use native observers unchanged.

**Inferred.** Reobserving the shallower board during delivery explains the undelivered notification. The changed name can therefore give an error even when the post-paint sample is aligned. In the base traces a measurement already in flight during opening sometimes caught the new position before paint.

**Observed.** The fix adds a watch on the identity group only while the Board actions menu is mounted. Title replacement, text changes and read-only or invalid state changes run the existing placement calculation in a synchronous React update before paint. The menu is portalled outside the watched group. Cleanup disconnects the added observer and stops the original placement watch. Header layout, focus, saving, copy and the public API are unchanged.

## Frame evidence

**Observed.** `board-actions-menu-task199.test.ts` ran serially five times per case in each engine, before and after. See `red-{chromium,webkit}.log` and `green-{chromium,webkit}.log`. Each R8P line contains the rectangles, writes, press positions and errors. The committed test attaches the JSON to Playwright and the evidence reporter prints it. The red run printed the same data directly. A MessageChannel task posted in each animation frame reads the rectangles from before the press through three more paints after the final title or error. Each visible sample must center on the live trigger, clamped to the 12 px inset, 8 px below the group, within 1 px. Both window errors and Playwright page errors count.

**Observed.** Left edges in CSS px, rounded to one decimal. Trigger spans pre-press to last sample, menu spans first visible to last. A single number means equal endpoints. Phone is 393 × 852 with touch, desktop 1280 × 800 with mouse. Short is `Trip`, long is `A much longer board name here`. This e2e dev build measured a 200 px menu, so the phone coordinates differ slightly from the brief. A dash means zero failures. Jump means misalignment and error means the ResizeObserver error.

| Engine   | Layout  | Name      | Trigger before | Menu before   | Red / 5 | Trigger after | Menu after    |
| -------- | ------- | --------- | -------------- | ------------- | ------- | ------------- | ------------- |
| Chromium | phone   | closed    | 173.6          | 95.6          | –       | 173.6         | 95.6          |
| Chromium | phone   | unchanged | 237 → 173.6    | 159 → 95.6    | 5 jump  | 237 → 173.6   | 95.6          |
| Chromium | phone   | short     | 237 → 109      | 159 → 31      | 5 error | 237 → 109     | 159 → 31      |
| Chromium | phone   | long      | 237 → 276      | 159 → 181     | 5 error | 237 → 276     | 159 → 181     |
| Chromium | phone   | empty     | 237 → 173.6    | 95.6          | –       | 237 → 173.6   | 95.6          |
| Chromium | phone   | slow      | 237 → 109      | 159           | 5 jump  | 237 → 109     | 159 → 31      |
| Chromium | phone   | refused   | 237            | 159           | –       | 237           | 159           |
| Chromium | desktop | closed    | 344.5          | 264.5         | –       | 344.5         | 264.5         |
| Chromium | desktop | unchanged | 407.9 → 344.5  | 264.5         | –       | 407.9 → 344.5 | 264.5         |
| Chromium | desktop | short     | 407.9 → 265.7  | 327.9 → 185.7 | 5 error | 407.9 → 265.7 | 327.9 → 185.7 |
| Chromium | desktop | long      | 407.9 → 481.3  | 327.9 → 401.3 | 5 error | 407.9 → 481.3 | 327.9 → 401.3 |
| Chromium | desktop | empty     | 407.9 → 344.5  | 264.5         | –       | 407.9 → 344.5 | 264.5         |
| Chromium | desktop | slow      | 381.7 → 265.7  | 301.7 → 185.7 | 5 jump  | 381.7 → 265.7 | 301.7 → 185.7 |
| Chromium | desktop | refused   | 407.9          | 327.9         | –       | 407.9         | 327.9         |
| WebKit   | phone   | closed    | 173.6          | 95.6          | –       | 173.6         | 95.6          |
| WebKit   | phone   | unchanged | 276 → 173.6    | 181 → 95.6    | 5 jump  | 276 → 173.6   | 95.6          |
| WebKit   | phone   | short     | 276 → 109      | 31            | 5 error | 276 → 109     | 31            |
| WebKit   | phone   | long      | 276            | 181           | –       | 276           | 181           |
| WebKit   | phone   | empty     | 276 → 173.6    | 181 → 95.6    | 5 jump  | 276 → 173.6   | 95.6          |
| WebKit   | phone   | slow      | 276 → 109      | 181           | 5 jump  | 276 → 109     | 181 → 31      |
| WebKit   | phone   | refused   | 276            | 181           | –       | 276           | 181           |
| WebKit   | desktop | closed    | 344.5          | 264.5         | –       | 344.5         | 264.5         |
| WebKit   | desktop | unchanged | 451.9 → 344.5  | 371.9 → 264.5 | 5 jump  | 451.9 → 344.5 | 264.5         |
| WebKit   | desktop | short     | 451.9 → 265.7  | 185.7         | 5 error | 451.9 → 265.7 | 185.7         |
| WebKit   | desktop | long      | 451.9 → 481.3  | 401.3         | 5 error | 451.9 → 481.3 | 401.3         |
| WebKit   | desktop | empty     | 451.9 → 344.5  | 371.9 → 264.5 | 5 jump  | 451.9 → 344.5 | 264.5         |
| WebKit   | desktop | slow      | 425.7 → 265.7  | 345.7 → 185.7 | 5 jump  | 425.7 → 265.7 | 343.7 → 185.7 |
| WebKit   | desktop | refused   | 451.9 → 449.9  | 371.9 → 369.9 | 5 jump  | 451.9 → 449.9 | 369.9         |

**Observed.** On the base, 35/70 Chromium cases and 50/70 WebKit cases failed. Closed controls never moved. WebKit phone long stayed at the same clamped position. Refusal kept the field and the trigger position except on WebKit desktop, where a 2 px shift exposed stale placement. Chromium empty and desktop unchanged first appeared already aligned. These passing rows check correct alignment, focus and write behavior without establishing a painted jump on the base. On desktop, the slow case also caught the intermediate stale position as the save label changed. The initial six-case Chromium smoke run also failed both slow cases (`baseline-smoke.log`).

**Inferred.** The first visible post-paint task can see a position already corrected by a scheduled measurement. A pre-layout read in an animation frame need not represent what the user saw.

**Observed.** The held case put an edit in the write queue using `delayWrites`. The menu took focus and was visible while the title input was still read-only, before `releaseWrites`. The edit wrote the old title, then the rename wrote Trip once. Successful changes survived reload. The refusal aborted the first board write and left the pending invalid draft and menu focus intact. The press recorded equal trigger positions at pointerdown and click. Empty and unchanged names made zero writes.

## Adjacent behavior

**Observed.** Pre-gate diff review covered observer lifetime, the portal boundary, the unchanged placement calculation and the test's press, focus, write and error checks. Other triggers return the original cleanup directly. The following are the runtime callers of `floating-placement.ts` and the default suite coverage checked for each. `connector-style-controls.tsx` imports only a type.

| Caller                                               | Coverage                                                                     |
| ---------------------------------------------------- | ---------------------------------------------------------------------------- |
| `ui/menu.tsx`                                        | New tests, `header-rebuild` and the Fit and dock menus in `polish-placement` |
| `selection-bar.tsx`                                  | `selection-dock-task161`, `selection-bar`                                    |
| `notify.tsx`                                         | Desktop and phone toast clearance in `polish-placement`                      |
| `workspace-camera.ts`                                | Inspector and outline reveal in `polish-placement`                           |
| `phone-workspace.ts` (workspace and creation reveal) | `phone-placement-task164`, `phone-creation-task169`                          |
| `board-search.tsx`, `board-sections.tsx`             | `search`, `sections`                                                         |
| `quick-add.tsx`, `canvas-keyboard.tsx`               | `guides-quickadd-task148`, `keyboard-canvas-task129`                         |

**Observed.** In `other-base.log` I ran instrumented copies outside the checkout of the two selection dock cases at lines 141 and 243 and the paired table case at line 283. All nine runs passed, with 12 loop diagnostics. The traces show placement observers registering the board again during resize delivery following selection bar or menu style mutations.

**Inferred.** They share the observer mechanism, but have different triggers from title editing. The shared registration and scheduling paths and these other surfaces were left alone.

## Verification

**Observed.** The first focused ESLint run failed on optional chaining, two void callbacks and console output (`lint.log`). After cleanup and switching to the Playwright attachment, focused lint and the React and demo typechecks passed (`lint2.log`). The initial scoped fix passed 14/14 per engine (`identity-*.log`). On the committed tree the repeated run passed 70/70 per engine with no misaligned sample or page error. WebKit remains a local check.

**Observed.** The gate ran once on the clean tested commit, in order, one browser worker and no retries, with port 4173 free before each suite. The SHA heads each log.

| Log           | Result                                                                                                                |
| ------------- | --------------------------------------------------------------------------------------------------------------------- |
| `check.log`   | `npm run check` with `NODE_OPTIONS=--max-old-space-size=6144` and two Vitest workers passed, 1,972 tests in 206 files |
| `default.log` | 737/737                                                                                                               |
| `shared.log`  | 41/41                                                                                                                 |
| `offline.log` | 49/49                                                                                                                 |

**Observed.** The existing `header-title.test.tsx`, `header-title-blur.test.tsx`, `board-name-task197.test.ts` and `board-name-blur-task197.test.ts` stayed unchanged and green. The latter two account for 26 browser cases.

**Observed diagnostics.** `npm ci` succeeded with nine audit findings, deprecations and install-script warnings (`install.log`). Vitest printed “Checkpoint verification failed” and “Checkpoint write failed” from the server checkpoint paths in `apps/server/src/submit.ts`. The focused server logged 52 loop errors (`vite.log`), matching 35 in the red tests, five in the base traces and 12 in the separate dock and table probes. The default gate logged four loop errors near `selection-dock-task161.test.ts` lines 141 and 243 and `table.test.ts` line 283. None occurred in the new cases on the committed tree.
