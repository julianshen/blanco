# TASK-133b — Phone and tablet chrome

Final base `c503b47` includes TASK-133a. The original implementation was verified on `fecbe18`. The implementation follows R-29 §5 and §8 step 10.

## Changes

- The phone header floats 8 px inside the safe area, leaves the stage beneath it, truncates the title and keeps the full save-state announcement. Export on a local board and Share on a shared board have 44 px icon buttons. Board actions still provides the existing board-link, import and native-save routes.
- The dock is 64 px tall. Its borderless cells have a 52 px minimum height, and the active tool has a primary-colour icon and 2 px underline. Fit and the 52 px selection bar share the row 8 px above the dock. An inverse toast sits another 8 px above the occupied controls. Shared boards can show Comment as the fourth dock cell. Local boards keep Select, Sticky and More.
- More tools groups the 72 px Create tiles into four columns. Tiles keep the sunken fill, 24 px icon, rounded corners and dock-label typography. View groups the grid segments, Snap and history controls. The existing disabled reasons, shape choices, insertion and plugin actions remain available.
- The sheet handle has a 36 × 4 px mark inside its touch target. The active editor fills the visual viewport below 480 px, including its scroll offset. The fields scroll independently and Done stays at the bottom. Selecting a card in short landscape still opens a peek. Details opens the editor. The text field keeps its identity through composition, keyboard dismissal and rotation.
- Tablet keeps the desktop shell, a 52 px dock, 44 px controls and one 320 px overlay inspector. The tablet test selects a sticky that the inspector would cover and checks camera clearance at unchanged zoom, then opens Outline and verifies that the inspector closes.

## Nudge distance

The coordinator reads R-29 §5 “Input parity” together with the retained R-28 G-07 constraint. Direction buttons in Move by use 1 canvas unit with Snap off and one grid step (16 units) with Snap on. The sheet shows the distance. This is the coordinator’s reading, and the owner may revise it. Phone buttons and desktop arrow keys share the step calculation. Shift+Arrow retains the desktop 10-unit increment when Snap is off.

On the base, the single-selection action menu lacked Move by, and the multi-selection Move by sheet lacked Nudge right. Both real-input probes failed waiting for those controls. The two tests passed with the controls in place. They follow the selected IDs, unrelated nodes and write count across each move.

## Browser regressions

Friday ran Chromium in the assigned Linux checkout on ports 4393 and 4394. The new tests use rendered controls, Playwright pointer and keyboard input, Chromium composition events, and a two-contact Pen gesture. Camera and scene assertions poll the demo test probe where updates are asynchronous. The shared presence regression polls the remote label pixels with Playwright’s `expect.poll`.

| On `fecbe18`                                                                                                                                                   | With this change                                                                                                                               |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Dock measured 62 px at 320, 390 and 430 px. Selection and toast gaps were 6 and 12 px.                                                                         | Dock 64 px, both gaps 8 px. An emulated nonzero bottom safe area adds to the 8 px inset.                                                       |
| The More sheet had no Create heading and kept history outside View.                                                                                            | Four-column tile geometry, View controls and Undo from the sheet pass.                                                                         |
| Handle mark was 44 px wide. A landscape Details sheet reached 328 of 390 px. At a visual top of 24 and height of 479 the editor started at 82 with height 421. | Mark 36 px. Landscape fills 390 px. The editor matches the 479 px visual viewport starting at 24. The test also exercises the 480 px boundary. |
| Phone header started at 0 px and its primary actions had text instead of icons. Tablet dock measured 54 px.                                                    | Header starts at 8 px, primary actions measure 44 × 44 px, tablet dock measures 52 px.                                                         |

Focused commands included `npm run e2e -w apps/demo -- phone-polish phone-two-finger-pen` and `npm run e2e:shared -w apps/demo -- --grep 'Share is an accessible'`. The final baseline comparison ran 12 failing default cases and one passing Pen parity case. The shared Share case also failed. With the fixes, all 13 default cases and the shared case passed. Two fingers already navigated with Pen active on the base. The regression also verifies that the gesture leaves the board empty and the next one-finger stroke creates exactly one object.

## Mutations

Each trial ran one affected browser case, required an assertion failure and restored the source file.

| Group                  | Mutated behavior killed by its test                                                                                                                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dock and More (13)     | Dock height, dock inset, cell height, underline, primary icon colour, Fit gap, selection-bar height, toast gap, Create columns, tile height, label typography, View history grouping, safe-area clearance.                |
| Header and tablet (14) | Left/top/right header insets, pill radius, elevation, title ellipsis, compact save dot, Export glyph, Share glyph, primary button width, phone-only label visibility, tablet dock height, inspector width, camera reveal. |
| Nudge (2)              | Moving along the wrong axis and applying a one-unit delta while the sheet shows the snapped distance.                                                                                                                     |
| Editor (6)             | Handle width, short-viewport threshold, viewport offset, remounting the composing field on resize, promoting an automatic peek to full height, disabling body scrolling.                                                  |

## Embedded SDK layout

Three existing C-05 draft journeys exposed a regression in the first floating-header layout. On the fixture’s 390 px board, the host’s Select card button occupied (8, 8) at 82.7 × 44 px. A hit test at its center returned the header’s outline SVG. The phone header now reserves space for normal-flow host content while the full-board canvas extends beneath the pill. The three original draft journeys and three header/tablet cases passed together on Friday. A browser-only mutation restored absolute positioning. The outline intercepted the host click again, and removing the mutation let the same button select the card. All 80 focused phone, header and layout compatibility cases passed.

## Evidence and integration

Before and after screenshots are paired by filename under `/tmp/blanco-task133b-evidence/screenshots/{before,after}/`. They include 390 × 844 local and shared headers, selected dock, More and inverse toast, plus sheet editing, 844 × 390 rotation, the 768 px tablet inspector and the 1440 × 900 desktop shell. Existing layout and target tests cover 1100 px. Emulated safe-area, visual-viewport and IME results still need physical iOS Safari and Android Chrome verification.

The phone presence container moves down by the header inset in `chrome-styles.ts`. The rework below also passes the rendered header overlap to TASK-133a’s canvas label clamp. The demo declares its direct Lucide dependency at the version already in the lockfile.

## Original gate on fecbe18

All four commands exited 0 in the Friday checkout. Playwright used its default single worker and zero retries.

| Command                              | Output                                                                                                |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check` | Prettier, ESLint and workspace typechecking passed. Vitest reported 157 files and 1,523 tests passed. |
| `npm run e2e -w apps/demo`           | 396 passed (16.6m).                                                                                   |
| `npm run e2e:shared -w apps/demo`    | 32 passed (6.6m).                                                                                     |
| `npm run e2e:offline -w apps/demo`   | 4 passed (12.0s).                                                                                     |

Full output is in `/tmp/blanco-task133b-evidence/gate/t133b-release-{check,default,shared,offline}.log`. File checksums matched before and after the browser gate. The original patch excluded the Friday port overrides and generated perf fixture.

## Coordinator review and rework on c503b47

The reviewed patch reproduced the five screenshot findings on Friday. On the reviewed patch, 11 of 14 browser cases failed. A separate two-browser probe on the rebased tree found the canvas label behind the header.

| Finding                                      | Before                                                                                                                                                                      | Fix and regression                                                                                                                                                                                                           |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Move by competing with the selection toolbar | The DOM still displayed three background action surfaces for a single selection and one for a multiple selection.                                                           | Move by occupies the lower sheet space. The dock, Fit and selection actions yield to it. Escape returns focus to the action that can reopen the sheet. Both selection modes are exercised with real taps and keyboard input. |
| Cyan rectangle                               | Chromium reported `rgba(51, 181, 229, 0.4)` for native tap feedback. Pixels inside the rectangle were `rgb(173, 225, 245)`, exactly that colour over the surrounding white. | Phone controls use the theme’s primary action colour at 20% opacity for native tap feedback. The test samples the computed style on the dock, in More and in the multiple-selection toolbar.                                 |
| Move by form                                 | Label-to-input gap was 0 px. A two-column intermediate layout also failed the stricter edge alignment on single and multiple selections.                                    | Each label sits 8 px above its full-width field. The tests compare each input’s left and right edges with the directional row and Apply.                                                                                     |
| Distance and direction copy                  | The group showed “Nudge 16 cu”. Its arrows announced only the direction.                                                                                                    | The design-system Copy table specifies no nudge string. The sheet now shows “Nudge by 1” or “Nudge by 16 (grid)”. Each button announces its direction and distance, for example “Nudge left by 16”.                          |
| Selection labels and Fit                     | “Move to frame” occupied two rendered lines at 320, 360, 390 and 430 px.                                                                                                    | The buttons size from their labels and share the remaining width. This keeps the full action name, Fit, the 44 px targets and the two 8 px gaps. Tests measure rendered text rectangles, verify containment and tap Fit.     |
| More tools                                   | At 390 × 844 the history controls extended to 778.95 px while the scrollport ended at 762.56 px.                                                                            | More can use the space from below the header to above the dock. The test measures the initial scrollport and both history controls before tapping or scrolling.                                                              |

The original failed assertions, intermediate form comparison, final screenshots and mutation logs are under `/tmp/blanco-task133b-evidence/review/`. Run `npm run e2e -w apps/demo -- phone-nudge phone-polish-dock phone-tap-feedback` for the 15 focused cases. Reintroducing the extra toolbar, removing the label gap, shrinking an input, restoring jargon or distance-free button names, breaking focus return, reverting label sizing, limiting More to its old scrollport, or restoring Chromium’s default tap colour each failed its targeted assertion. The nudge-axis and snap mutations also failed.

The first full default run exposed an additional interaction on a board with a longer creation menu. With a Duplicate toast visible, its bottom plus the required clearance was 75 px and More tools began at 64 px. That run passed 405 of 406 cases. The notification lane now publishes its measured height and gap to its own board, and More subtracts that clearance while the toast is visible. The existing toast placement test and the new history-row test both passed together in 5.9 seconds. The failed run and the focused confirmation are in `review/t133b-review-toast-red.log` and `review/t133b-review-toast.log`.

### Integration with TASK-133a and rebase points for TASK-131

Ian’s phone and Yuki’s desktop joined the same room. Near the top edge, the phone avatar cleared the pill. The first matching pixels of Yuki’s name chip appeared at 19 px, behind the header ending at 56 px. With the inset, the remote name clears the header. Dropping the inset from label placement reproduced **19 px versus 56 px**. The probe isolates the chip past the arrow tip and polls every pixel read. A populated-board screenshot is in `review/screenshots-after/phone-peer-cursor-on-board.png`. Run `npm run e2e:shared -w apps/demo -- --grep 'remote avatars and the canvas cursor name'`.

The following are the integration hunks against `c503b47`. Line numbers refer to that base.

- `packages/react/src/board.tsx`, after import line 20 and inside `Canvas` after line 361. The phone presence binding measures the rendered header bottom relative to its stage using the owning board’s header. An embedded canvas beginning below the header yields zero.
- `packages/konva/src/stage.ts`, `StageOptions` after line 62 and `createStage.redrawPresence` at line 193. The optional `presenceTopInset` callback supplies the overlap to the presence layer.
- `packages/konva/src/presence-overlay.ts`, `PresenceViewport` after line 21, `clampCoord` at lines 48–51, and `drawPresence` at lines 100 and 139. The optional top inset adjusts vertical placement of name chips and overflow badges. The remaining viewport retains the existing 8 px margin. Cursor, camera, selection and scene coordinates retain their original paths.

## Final gate on c503b47

Friday ran all four commands on the rebased changes with zero retries. The Linux checkout used ports 4393 and 4394. File hashes matched before and after the run.

| Command                              | Result                                                          | Wall time |
| ------------------------------------ | --------------------------------------------------------------- | --------- |
| `VITEST_MAX_WORKERS=3 npm run check` | 1525 tests in 158 files. Formatting, lint and typecheck passed. | 396.7 s   |
| `npm run e2e -w apps/demo`           | 406 passed                                                      | 982.8 s   |
| `npm run e2e:shared -w apps/demo`    | 33 passed                                                       | 373.4 s   |
| `npm run e2e:offline -w apps/demo`   | 4 passed                                                        | 12.3 s    |

The full logs are in `/tmp/blanco-task133b-evidence/review/t133b-review-gate-{check,default,shared,offline}.log`. The default suite includes TASK-133a’s viewport-clamping browser coverage. The shared suite exercises the additional header inset with two signed-in members.

## File list

- `apps/demo/e2e/phone-nudge.test.ts`
- `apps/demo/e2e/phone-polish-dock.test.ts`
- `apps/demo/e2e/phone-polish-editor.test.ts`
- `apps/demo/e2e/phone-polish-header-tablet.test.ts`
- `apps/demo/e2e/phone-tap-feedback.test.ts`
- `apps/demo/e2e/phone-two-finger-pen.test.ts`
- `apps/demo/e2e/shared-server.test.ts`
- `apps/demo/package.json`
- `apps/demo/src/index.tsx`
- `apps/demo/src/shared-board.tsx`
- `apps/demo/src/style.css`
- `docs/design/tokens.json`
- `docs/tasks/reports/TASK-133b-codex.md`
- `package-lock.json`
- `packages/geometry/src/grid.ts`
- `packages/konva/src/presence-overlay.ts`
- `packages/konva/src/stage.ts`
- `packages/react/src/board-chrome.tsx`
- `packages/react/src/board-grid.tsx`
- `packages/react/src/board.tsx`
- `packages/react/src/chrome-styles.ts`
- `packages/react/src/notify.tsx`
- `packages/react/src/phone-sheet.tsx`
- `packages/react/src/phone-styles.ts`
- `packages/react/src/phone-toolbar.tsx`
- `packages/theme/src/tokens.ts`
