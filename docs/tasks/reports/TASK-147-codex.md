# TASK-147 · Review 6 polish

The 23 real-input browser journeys in `review6-task147.test.ts` failed on the exact base `29a7dc7` with only the test overlay and the disposable Playwright port change. The four affected unit files produced nine failures on that base. Failure details are in `exact-complete.log` and `base-units.log` in `/tmp/blanco-task147-evidence/`.

## Changes and focused browser results

Each behavioural row below identifies the corresponding failing base test or tests. The 61 screenshots are indexed by item, state, dimensions and relative path in `screenshots.tsv`. Desktop captures are 1440 × 900. Items 1, 7, 8, 9 and 13 also have 390 × 844 phone captures. The desktop controls for the two phone-only changes in items 7 and 9 were captured separately on both revisions.

| Item | Commit  | Observed before and after                                                                                                                                                                                                                                                                                                                                                                     |
| ---- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | 85d4039 | Moving an oversized member reduced zoom to about 47% on desktop and 39% on phone. Both journeys now keep 100% and pan to reveal the member. See `oversized-reveal.png`.                                                                                                                                                                                                                       |
| 2    | 67daf58 | Enter and multiline paste could place members beyond a crowded section. Both tests now keep members inside without growing the section. See `crowded-section.png`.                                                                                                                                                                                                                            |
| 3    | b3bd978 | Direct Delete already removed only the confirmed edge. Escape lost focus when its target unmounted. The combined test now verifies that Escape retains the edge and returns focus to the stage. See `connector-Delete.png` and `connector-Escape.png`.                                                                                                                                        |
| 4    | 55d9f33 | Documented the optional placement, pointer and visible-area inputs in contracts.md. Documentation only.                                                                                                                                                                                                                                                                                       |
| 5    | e137b5c | Editing turned the sampled interior and exterior of an ellipse or diamond white. Both shapes now retain their paint and silhouette. See `shape-edit.png`.                                                                                                                                                                                                                                     |
| 6    | 78ec37b | A 144 px edit field sat on a 160 px sticky. The editor now spans the painted note and reserves the creator footer. See `sticky-editor.png`.                                                                                                                                                                                                                                                   |
| 7    | ce53e85 | Typing on phone produced “AgendaUntitled section”. The first input now replaces the selected title with “Agenda”. See `section-title.png`.                                                                                                                                                                                                                                                    |
| 8    | 8211f5a | Armed insert tools lacked consistent hints, cursor or Text ghost, and More lacked its pressed state on phone. The desktop and phone tests pass. See `armed-*.png` and `phone-armed-*.png`.                                                                                                                                                                                                    |
| 9    | 416c6fa | Twenty phone taps just outside a sticky hit it. All twenty now place text, and a tap inside edits the sticky. See `edge-tap.png`.                                                                                                                                                                                                                                                             |
| 10   | ed15d00 | A completed stroke stayed selected, and pen options occupied drawing space. The proposed layout puts the width name and stroke colour sample beside Pen in one dock button. It expands on request and collapses after colour selection, Escape or an outside press. See `pen-docked.png` and `pen-expanded.png`.                                                                              |
| 11   | e09b7b6 | Two selected stickies produced two inspector close buttons. The inspector now shows one selection, reports mixed values and changes both colours in one undoable edit. See `mixed-inspector.png`.                                                                                                                                                                                             |
| 12   | 62a15bb | None resembled White and inspector labels had two typography styles. The test now verifies the slash on None, its absence on White, and matching field label typography. See `stroke-none.png`.                                                                                                                                                                                               |
| 13   | 8993793 | The desktop tooltip and phone text were both absent. Both tests now pass, including moving a rectangle into the chosen frame. See desktop and phone `outline-move.png`.                                                                                                                                                                                                                       |
| 14   | 5ab00ce | Chromium painted bare b, c, d and o in the 46 × 58 fixture shapes while the downloaded SVG appended an ellipsis to each. The shared fit reserves an em for an ellipsis and retains the initial if both cannot fit. The wider cropped-label case retains its ellipsis. See `seed-39-initials.png` for the canvas and `exported-initials.png` for the downloaded SVG rendered on each revision. |
| 15   | 28d577e | Transparent background was initially checked and choosing 1× reverted to 2× on reopening. The scale and background choices now belong to the editor instance. The journey downloads all three scopes, checks dismissal each time, and reloads to verify fresh defaults. See `export-choices.png`.                                                                                             |
| 16   | 24420c9 | The selection bar overlapped the outside title. Fit left 8 px above the title. Phone More → Fit placed the title 48 px behind the header. The phone now dismisses the sheet before measuring. The bar now accounts for screen-sized title geometry and Fit reserves headroom for it and the active selection bar. See `section-selection.png` and `section-fit.png`.                          |
| 17   | 0272a51 | Modified zero left the camera at 125% or 156%. Both modifiers now reset zoom and the shortcut sheet identifies the keys and fades its cut edge. Duplicate moves the selection 16 world units in each axis. Cancel is a secondary button below the targets with a separate footer. See `shortcut-scroll.png` and `connector-cancel.png`.                                                       |

## Unit and existing test coverage

- The workspace-camera and object-command tests cover oversized reveals, crowded-section placement, and duplicate displacement. Geometry and SVG fidelity cases exercise the narrow label and its initial. The sticky masking test still verifies that the underlying text is hidden during editing.
- `tools-task137.test.ts` opens the new Pen settings disclosure before choosing its width and colour.
- `export-fidelity.test.ts` explicitly chooses a transparent background for its existing SVG and PNG alpha assertions. `polish-output.test.ts` exercises the background switch and returns it to opaque before checking the downloaded background. `export-dialog.test.tsx` supplies independent editor preferences to its two existing dialog fixtures.

## Verification

The full workspace check on `0272a51` passed formatting, lint, typechecking and 1,646 tests in 172 files. Run command: `VITEST_MAX_WORKERS=3 npm run check`. See `check.log`.

The tested production files and new regression tests on `0272a51` are identical to those on `74daee9`, where the mutation matrix ran. On friday, each production change was reversed alone while all tests and the other items remained in place. The runner restored the production tree after each test and verified it against the implementation commit. All 16 reversions were killed. Item 4 changes only the contract documentation. The exact diffs and output are paired in `t147-final-mutations/item<N>.diff` and `item<N>.log`.

| Item | Failing browser cases on the original base and under the isolated reversion            |
| ---- | -------------------------------------------------------------------------------------- |
| 1    | Move to frame reveals an oversized member, desktop and phone                           |
| 2    | Crowded section, Enter and multiline paste                                             |
| 3    | Connector target, direct Delete and Escape                                             |
| 5    | Editing preserves the ellipse and diamond silhouettes                                  |
| 6    | Sticky edit surface covers the note and clears its footer                              |
| 7    | Phone typing replaces the entire section title                                         |
| 8    | Armed desktop tools, hint, crosshair and Text ghost; armed phone More tile             |
| 9    | Twenty near-edge phone taps and one inside the sticky                                  |
| 10   | Docked Pen options and unselected finished strokes                                     |
| 11   | One inspector for shared fields with one Undo                                          |
| 12   | Stroke None and White differ and field labels share one style                          |
| 13   | Discoverable Outline action and successful frame move, desktop and phone               |
| 14   | Downloaded seed-39 initials match the visible canvas glyphs                            |
| 15   | Export defaults, remembered scale/background, and download dismissal across all scopes |
| 16   | Desktop title and Fit clearance; phone More-sheet Fit clearance                        |
| 17   | Modified-zero reset and scroll fade; duplicate displacement and Cancel footer          |

### Existing browser journeys

- The alpha checks in `color-picker.test.ts`, `files.test.ts`, `grid-canvas.test.ts` and `navigation-output.test.ts` now choose Transparent background. They still inspect the exported pixels, including the transparent margin around the arrow.
- `connector-gestures.test.ts` still checks that copying one connected sticky excludes its edge, copying both endpoints includes it, and every copy stays visible. Paste retains its free-space assertion. The menu and shortcut now assert the specified 16-unit diagonal displacement. The menu journey undoes the first copy before selecting the two original endpoints.
- `insert-placement.test.ts` checks the duplicate's exact displacement at the right edge and keeps all four viewport bounds. A separate paste in the same journey checks the free-space guarantee against both stickies.
- `section-gestures.test.ts` uses one near-edge frame whose offset copy fits and one whose copy requires a pan. The journeys retain their camera, screen-bound and Undo assertions.

### Full browser gate

Friday ran all three suites at `0272a5186841f3ae1359a9218e0de490453523b4` using their configured workers and zero retries. Each raw log starts with the tested SHA.

| Command                            | Result                 | Log                 |
| ---------------------------------- | ---------------------- | ------------------- |
| `npm run e2e -w apps/demo`         | 487 passed in 20.0 min | `suite-default.log` |
| `npm run e2e:shared -w apps/demo`  | 33 passed in 6.2 min   | `suite-shared.log`  |
| `npm run e2e:offline -w apps/demo` | 4 passed in 11.5 s     | `suite-offline.log` |

## Rework after review of 649ff26

| Finding                     | Fix and browser evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R9 · multi-selection fields | `e81e515` replaces automatic capitalization of stored keys with an explicit list of supported labels in the Copy table. On two selected stickies the old inspector showed an empty Body row. The revised journey checks that Colour and Lock remain visible, raw labels are absent, and changing the common colour still undoes in one step.                                                                                                                                              |
| R5 · shape editor contrast  | `794135f` uses the canvas painter’s `closedFill(props).ink` for the transparent editor, including the painter’s treatment of opacity and pattern. Both the ellipse and diamond failed the light-ink assertion on the original purple fill. Both now use `text.onPrimary` and retain their silhouettes.                                                                                                                                                                                    |
| R15 · Fit board             | `18d5b29` sends both phone Fit controls through the touch command handler. More still dismisses before measuring the workspace. The test taps Fit on a valid small rectangle whose fitted camera exceeds the coordinate range. The old path silently dropped the error. The phone now displays “Fit exceeds the camera domain”. The same journey verifies headroom above a fitted section.                                                                                                |
| R6 · selected Pen width     | `9db74ee` makes the selected width a primary button and gives its selected style precedence. On the baseline Thick already had `aria-pressed=true`, Medium had `aria-pressed=false`, and the dock said Thick. With the pointer moved away, the computed Thick background was the pale shared-button colour (`rgb(238, 233, 255)`). The regression checks both pressed states and the settled fills before capturing the panel. Thick now uses `action.primary` and Medium is transparent. |

On `9db74ee`, `VITEST_MAX_WORKERS=3 npm run check` passed formatting, lint, typechecking and all 1,646 unit tests in 172 files. On Friday, Playwright passed all 97 cases across 13 files in 3.9 minutes, with one configured worker and zero retries. This includes all 23 cases in `review6-task147.test.ts`. The exact command and file list are at the top of `/tmp/blanco-task147-review/browser-final.log`. An earlier run passed 96 cases and stopped asset-preview during server startup because the disposable checkout lacked its nested AJV dependency. After restoring the dependency, the full 13-file run passed.

The focused red and green logs, workspace check output, and refreshed `mixed-inspector.png`, `shape-edit.png` and `pen-expanded.png` are in `/tmp/blanco-task147-review/`.
