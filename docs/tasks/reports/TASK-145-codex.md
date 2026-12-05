# TASK-145 — navigation, inspector and output

## Status

Delivery base `09affa0` (TASK-144 followed by TASK-143). The original regression baseline was `4ff7eae`. macOS verification paused after Chromium failed to start with launchd error 141. Browser verification ran in the dedicated Linux checkout on friday using Node 26.14.0, with default ports for the initial focused runs and assigned ports 4393/4394 for the full Linux gate. The TASK-144 patch and this patch have no file paths in common.

## Changes and regression coverage

| Bug | Behaviour                                                                                                                                                                                                               | Regression                                                                                                                                                                    |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K4  | Search and Board outline fit the selected object's world bounds between visible controls and cap zoom at 100%. Kanban, Org and Workshop now return local shape bounds so the scene index applies object placement once. | Jump to small and oversized rectangles by both routes. Check zoom, containment and vertical centring. Existing search and sections journeys now measure the usable workspace. |
| K5  | Details displays a named Stroke colour swatch. Choosing a colour edits the stroke property.                                                                                                                             | Open a rectangle's Details, check the pressed Outline grey swatch, choose Accent blue and inspect the saved stroke.                                                           |
| K6  | Connect to numbers duplicate target names. The desktop list uses an unobstructed corner or reserves a column and fits the objects alongside it. Phone uses the existing sheet.                                          | Open the list from a selected rectangle, compare two Idea labels, check the picker against both object bounds and choose the second target by keyboard.                       |
| K7  | Restoring a saved camera preserves a view containing content. If it falls in empty space, the board fits the new viewport. The visibility check considers each object's geometry, including connector segments.         | Pan on desktop, reopen on a phone with the saved view between two objects and check that both fit.                                                                            |
| K9  | SVG measures the painted connector path, stroke and open arrowhead before adding a space-4 margin. PNG rasterizes that SVG. The old 16-unit margin surrounded endpoint bounds, which omitted the arrow wings.           | Draw an arrow by pointer, download both files, check the SVG marker and bounds, PNG dimensions and raster alpha inside and on the chevron. Pixel checks poll.                 |
| K14 | The phone Export sheet has a visible Export heading, a bordered Close button and a scrollable content-sized panel.                                                                                                      | Open Export at 390 × 844, check its title, button and space below the button, then close it.                                                                                  |

## Commands and results

The macOS disposable copy used ports 4520 and 4521. Logs are in `/tmp/blanco-task145-evidence/`.

- `npm ci --offline --no-audit` installed the workspace in the disposable copy.
- `npm run e2e -w apps/demo -- navigation-output.test.ts` against the untouched production base produced **7 failed** (`red.log`). Both navigation cases exceeded the framing tolerance. Details lacked the named swatch, the target names were identical, and the restored phone view contained neither object. The exported viewBox and PNG heights were 32 and 64 instead of 46 and 92, and the marker was filled. The phone Export panel lacked its heading.
- The first focused run with the fixes produced **9 passed, 3 failed** across the new cases and existing search and sections journeys (`focused.log`). All seven new cases passed. Three existing cases expected the old framing. Their assertions have since been updated.
- `VITEST_MAX_WORKERS=3 npm run check` — passed formatting, lint, type checking and **1,521 tests in 156 files** (Vitest 57.86 s, `check2.log`).
- On friday, `npx playwright install chromium` completed. With only the regression file applied, all seven cases failed on `4ff7eae` (`linux-red.log`).
- With the patch, all seven regressions passed, including the polled PNG pixel assertion. The desktop Search and Outline journeys exposed an additional layout issue. The camera measured the previous selection's inspector and dock. A desktop Search result landed 31 pixels below the usable centre; the Outline jump used a 768-pixel-wide workspace that expanded to 1,100 pixels after selection. Navigation now selects first and measures on the next animation frame, cancelling the pending frame when leaving the result.
- `npm run e2e -w apps/demo -- navigation-output.test.ts search.test.ts sections.test.ts` on friday produced **12 passed** (`linux-focus2.log`).

## Linux gate on the original base and evidence

- `VITEST_MAX_WORKERS=3 npm run check` passed formatting, lint and type checking. Vitest reported 1,521 tests passed in 156 files (301.11 s, `linux-final-check.log`).
- `npm run e2e -w apps/demo` reported 332 passed (14.9 min, `linux-final-e2e.log`).
- `npm run e2e:shared -w apps/demo` reported 31 passed (6.9 min, `linux-final-e2e-shared.log`).
- `npm run e2e:offline -w apps/demo` reported 4 passed (13.2 s, `linux-final-e2e-offline.log`).

All four commands exited 0. Each browser suite ran with one worker and zero retries. The patch excludes the temporary Playwright ports and the ignored board fixture. The source and regression-test diff on friday matched the local diff byte for byte.

The evidence folder contains screenshots named for each navigation route and object size (`K4-outline-*.png`, `K4-search-*.png`), plus `K5-stroke.png`, `K6-targets.png`, `K7-reopen.png` and `K14-export.png`. `K9-export.svg` and `K9-export.png` are the actual downloads. The PNG is 568 × 92 pixels.

## Mutation results on friday

Each run changed one production behaviour, ran the matching browser case and restored the file before the next run. Command: `npm run e2e -w apps/demo -- navigation-output.test.ts --grep '<bug>:'`.

| Mutation                                                  | Failure observed                                                            |
| --------------------------------------------------------- | --------------------------------------------------------------------------- |
| K4 raised the navigation zoom cap from 1 to 8             | Both outline and Search failed their framing checks on the small rectangle. |
| K5 removed stroke from the inspector colour-picker branch | Details had no pressed Outline grey button.                                 |
| K6 removed duplicate-name numbering                       | Two Idea targets exposed one distinct name.                                 |
| K6 skipped desktop picker placement                       | The picker overlapped a listed rectangle.                                   |
| K7 skipped camera validation after restoring a saved view | The phone reopened between the objects and failed the content-fit check.    |
| K9 removed the export margin                              | The SVG height was 14 instead of 46. The PNG height was 28 instead of 92.   |
| K9 filled the arrowhead                                   | The exported marker fill was `#78778c` instead of `none`.                   |
| K14 stretched the phone sheet to the bottom bar           | The gap under Close was 525.7 pixels, above the 28-pixel limit.             |

The eight logs are named `linux-mut-*.log` in the evidence directory.

## Integration on TASK-144

The first integration run used `30838ab`. On friday, `git apply -3 /home/julianshen/prj/blanco-task144.patch` applied TASK-144 to `4ff7eae`. Adding the committed round brief and `.gitignore` change reproduced the exact tree of `30838ab`, `afe52765b2de3e5497e9330f45e1d2b11fdc5f55`. Friday's local validation commit is `a423f02`. The 19-path TASK-145 patch then applied without conflicts or source changes.

The intermediate gate passed on friday with three Vitest workers and zero browser retries. Check passed 1,521 tests; default passed 340, shared passed 31 and offline passed 4. The default run used the freshly generated seed-39 board (8,000 nodes and 2,000 edges). See `rebase-check.log`, `rebase-fixture.log` and `rebase-e2e*.log`.

## Final integration on TASK-143 and TASK-144

On friday, `git apply -3 /home/julianshen/prj/blanco-task143.patch` on the local TASK-144 commit produced TASK-143 commit `9df149b`. Its Git tree, `ed9df14ccc95772688653362dc57dc13cf94cc1d`, matches local main `09affa0` exactly. TASK-145 applied on top. The only common file was `apps/demo/src/board-files.tsx`. TASK-143 added Escape handling to the close callback. TASK-145 added the phone Export heading and changed the Close button's visual variant. The hunks applied independently. The code and test diff on friday matched the local delivery copy byte for byte.

The final gate ran on Linux with ports 4393 and 4394 and no retries.

| Command                                                                                                 | Result                                                                                                                                         | Local evidence         |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| `VITEST_MAX_WORKERS=3 npm run check`                                                                    | Format, lint and type checks passed. Vitest passed all 1,521 tests in 156 files (197.52 s).                                                    | `main-check.log`       |
| `node tools/perf/generate-board.mjs --preset board --seed 39 --out tools/perf/fixtures/board-39.blanco` | Regenerated before the default suite, 8,000 nodes and 2,000 edges. SHA-256 `e854c7b4276ee7b83934f24d3aff30faccb6e4ad2570822051be389b363cee1e`. | `main-fixture.log`     |
| `npm run e2e -w apps/demo`                                                                              | 344 passed (13.3 min), including the seven TASK-145 cases and TASK-143's Export Escape and focus-restoration test.                             | `main-e2e.log`         |
| `npm run e2e:shared -w apps/demo`                                                                       | 31 passed (5.9 min).                                                                                                                           | `main-e2e-shared.log`  |
| `npm run e2e:offline -w apps/demo`                                                                      | 4 passed (11.4 s).                                                                                                                             | `main-e2e-offline.log` |

All four gate commands exited 0. The evidence folder includes the eight screenshots from the final default run. The fixture and disposable port edits are excluded from the patch.

## Files

- `apps/demo/e2e/navigation-output.test.ts`
- `apps/demo/e2e/navigation-workspace.config.ts`
- `apps/demo/e2e/search.test.ts`
- `apps/demo/e2e/sections.test.ts`
- `apps/demo/src/board-camera.tsx`
- `apps/demo/src/board-files.tsx`
- `apps/demo/src/phone.css`
- `apps/demo/src/style.css`
- `docs/tasks/reports/TASK-145-codex.md`
- `packages/export/src/svg.ts`
- `packages/react/src/board-search.tsx`
- `packages/react/src/board-sections.tsx`
- `packages/react/src/color-picker.tsx`
- `packages/react/src/connector-targets.tsx`
- `packages/react/src/panels.tsx`
- `packages/react/src/workspace-camera.ts`
- `plugins/kanban/src/rules/shapes.ts`
- `plugins/org/src/rules/shapes.ts`
- `plugins/workshop/src/rules/shapes.ts`
