# TASK-131 canvas objects and frame editing

OpenCode implemented the canvas, editor, export and grid changes in the supplied `task131-wip-c503b47.patch`. Codex integrated that work on `5b65c4c`, fixed the frame editor and solid-sticky SVG export, moved the reviewed design values to the theme and verified the integration on Friday.

## Files

- `apps/demo/e2e/canvas-polish.test.ts`
- `apps/demo/e2e/color-picker.test.ts`
- `apps/demo/e2e/grid-canvas.test.ts`
- `apps/demo/e2e/insert-placement.test.ts`
- `apps/demo/e2e/polish-output.test.ts`
- `apps/demo/e2e/section-title.test.ts`
- `apps/demo/e2e/text-tool-create.test.ts`
- `apps/demo/src/drag-tool.ts`
- `docs/design/tokens.json`
- `docs/tasks/reports/TASK-131-codex.md`
- `packages/editor/src/contracts.ts`
- `packages/editor/src/index.ts`
- `packages/editor/src/object-commands.test.ts`
- `packages/editor/src/object-commands.ts`
- `packages/editor/src/resize-transform.test.ts`
- `packages/editor/src/select-transform.ts`
- `packages/export/src/export-fidelity-svg.test.ts`
- `packages/export/src/fill-style.test.ts`
- `packages/export/src/fill-style.ts`
- `packages/export/src/grid-svg.test.ts`
- `packages/export/src/polish2-svg-wrap.test.ts`
- `packages/export/src/svg.ts`
- `packages/export/src/text-wrap.ts`
- `packages/konva/src/connector-endpoint-drag.ts`
- `packages/konva/src/fill-pattern.test.ts`
- `packages/konva/src/fill-style.ts`
- `packages/konva/src/grid-layer.ts`
- `packages/konva/src/hit-test.ts`
- `packages/konva/src/painters.test.ts`
- `packages/konva/src/painters.ts`
- `packages/konva/src/stage.ts`
- `packages/konva/src/text-wrap.ts`
- `packages/react/src/board-chrome.tsx`
- `packages/react/src/board.tsx`
- `packages/react/src/chrome-actions.ts`
- `packages/react/src/inspector.test.tsx`
- `packages/react/src/panels.tsx`
- `packages/react/src/text-input.ts`
- `packages/rules/src/core/core.test.ts`
- `packages/rules/src/core/shapes.ts`
- `packages/theme/src/index.ts`
- `packages/theme/src/tokens.ts`

## Exports

- `@blanco/editor` exports `visibleHandleIds`. Painting and hit-testing consult the same handle set for an object's type and rendered dimensions.
- `Preview.dropTarget?: Id` carries the candidate adopting section during a drag. It is transient and stays out of the scene and undo history.
- `@blanco/theme` exports `MIN_TEXT_CONTRAST` and the generated canvas size tokens. Canvas and SVG use the same WCAG normal-text threshold; the editor, canvas and SVG use the same frame-title gap and typography metrics.
- The renderer-local `contrastRatio`, `stickyNeedsBorder` and `labelPatch` helpers determine ink, paper borders and the backing rectangle for variable fills.

## Commands

The TASK-133b audit mapped each added line of `git diff --unified=0 c503b47 daf1d4a` to its line in `daf1d4a` and intersected those coordinates with the deletions in the integrated tree. All 1,334 additions survived. Desktop arrows and phone Move by still call the geometry package's `nudgeStep`. The Playwright port overrides (4593/4594) and generated performance fixture are local to the checkout.

`node tools/design/generate-theme.mjs` regenerated the theme. The badge, connector endpoints, resize handles, frame drop target, closed-shape text inset and contrast patch read the R-29 design values from `docs/design/tokens.json`.

The desktop regression creates a frame through More, checks the selected title's computed type, collapses its selection with End, then commits with Enter. It polls the edited and painted ink rectangles. Before the fix the browser reported a **234 px line height** (18 × 13) instead of 18 px. The editor now uses the frame title's 500 weight, 13 px font, 18 px line height and selected ink. The four glyph bounds agree within one CSS pixel. The regression ran on the integrated WIP; the app and renderer paths were unchanged between `daf1d4a` and the integration base.

At **390 × 844**, tapping More then Section produced a measured **13 CSS px** font and **18 CSS px** line box after applying the Konva text node's absolute scale. The mobile layout displays the field editor separately in the phone sheet. The size above is the title on the canvas.

A solid grey sticky exported with black text and two rectangles. A Playwright download assertion went red at two rectangles and green at one after removing the extra white SVG backing. Canvas coverage polls both the black glyph pixels and the absence of white backing.

The first full browser run also exposed a regression in the WIP's receipt callback. A delayed sticky editor could open after Escape and intercept the next drag. The N11 journey then found a sticky at (640, 370) under its intended free endpoint instead of at (260, 340). The diagnostic repeated the original failure twice in three runs. Restoring synchronous editor opening for stickies and keeping the receipt wait for sections passed six consecutive N11 journeys. Raw traces are in `N11/{probe,fixed}.log`.

### Delivery gates

- `NODE_OPTIONS=--max-old-space-size=8192 VITEST_MAX_WORKERS=3 npm run check` passed formatting, lint, typechecking and **1,544 tests in 160 files**. The first run exhausted Node's default 4 GiB heap during ESLint. The larger heap was a local environment setting for the Friday checkout.
- `npm run e2e -w apps/demo` passed **420 tests in 16.9 minutes** with one worker and zero retries.
- `npm run e2e:shared -w apps/demo` passed **33 tests in 6.2 minutes**. `npm run e2e:offline -w apps/demo` passed **4 tests in 12.1 seconds**. Both used zero retries.
- `node_modules/.bin/playwright test -c tools/perf/codex-perf.config.ts codex-ab.perf.ts` ran the shadow comparison below. The temporary config and harness changed the port and sampling duration only.

### Mutation checks

Each mutation ran alone on Friday. The driver restored each file and ran `cmp` against its saved original before moving to the next mutation. The browser regressions failed on:

| Mutation                                                           | Assertion that failed                                             |
| ------------------------------------------------------------------ | ----------------------------------------------------------------- |
| Use the pixel height as a unitless CSS line height                 | The 13 px title acquired a 234 px line box                        |
| Drop the gap from the editor transform                             | Edited and drawn glyph bounds diverged by more than 1 px          |
| Use the note font on the painted frame title                       | The phone title exceeded its 13 px screen font                    |
| Disable initial selection, then separately disable Enter-to-commit | N13 title selection and commit                                    |
| Disable full-detail sticky shadows                                 | Missing shadow pixels below the paper                             |
| Move the outside title onto the frame                              | Outside-title ink disappeared                                     |
| Colour the halo purple                                             | The white flank pixel disappeared                                 |
| Enable the sticky's edge handles                                   | A side drag resized the sticky                                    |
| Remove small-selection handle suppression                          | Dragging the top-left changed the small rectangle                 |
| Enable frame rotation handles                                      | The loaded frame acquired an opaque rotate handle                 |
| Suppress the union, then separately suppress the lock badge        | Shift-click selection lost its purple union or its dark lock body |
| Disable drop-target painting                                       | The drag preview stayed transparent inside the adopting section   |
| Replace the Pen curve with a line                                  | The downloaded SVG lacked the quadratic path command              |
| Use minor spacing on the major grid                                | The major layer reported the wrong CSS spacing                    |
| Replace the black fallback with primary ink                        | The grey paper contained no black glyph pixels                    |
| Remove the major SVG pattern fill                                  | The downloaded gridded SVG lost the major layer                   |

The first rotation mutation survived OpenCode's browser test because its sample rotated around the frame's top-left. The corrected test computes the bottom handle relative to the frame centre, waits for that handle to paint, then attempts a real drag outside the border hit band. The green test and the killed rotation mutation are in `extra-green.log` and `mut-section-rotation.log`.

### Shadow measurement

The seed-39 board has 8,000 nodes and 2,000 edges. The port-local copy of `tools/perf/pan.perf.ts` used three 15-second pans per viewport and mode. The off run set only the full-detail sticky's shadow opacity to zero. Konva's `hasShadow()` omits shadow processing at zero opacity. The painter was restored and compared byte for byte.

| Viewport               | Visible | Shadow |     p50 |     p95 |      Max |  p95 budget |
| ---------------------- | ------: | ------ | ------: | ------: | -------: | ----------: |
| 1440 × 900, 1× CPU     |     300 | on     | 50.0 ms | 83.4 ms | 166.7 ms | 20 ms, miss |
| 1440 × 900, 1× CPU     |     300 | off    | 50.0 ms | 83.3 ms | 150.0 ms | 20 ms, miss |
| 390 × 844, 4× throttle |      77 | on     | 16.7 ms | 83.3 ms | 133.4 ms | 33 ms, miss |
| 390 × 844, 4× throttle |      77 | off    | 16.7 ms | 83.3 ms | 133.3 ms | 33 ms, miss |

The desktop p50 difference on this tree was 0.0 ms. The specified cache threshold is greater than 2 ms. The earlier OpenCode evidence includes a slower pair (83.3 vs 66.7 ms desktop), so the absolute timings vary across runs. The fresh measurements support leaving the renderer uncached on this branch.

Screenshots and raw logs are in `/tmp/blanco-task131-evidence/`. `shots/codex-before/` and `shots/codex-after/` contain desktop and phone captures. The desktop before image is the title regression's red run; the phone before image is OpenCode's supplied selected-section capture.

## Guesses

The shadow cache decision uses the matched desktop p50 on the integrated branch, as requested.

## Contract problems

No persisted scene format, wire operation or schema changed.

## Not verified

Physical devices and frame-time budgets on production hardware remain unverified. Both headless p95 measurements exceeded budget. OpenCode's handover also identifies scaling a text block's font with corner resize as outstanding.
