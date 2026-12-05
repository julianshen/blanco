# TASK-141 verification and implementation

## Scope

The regression base was `256b871`. I reviewed OpenCode's patch on `2e9d64d` and integrated it onto `e2e214b` after TASK-140 landed. All edits and test runs used one detached worktree. The default and offline browser configurations used ports 4520 and 4521. The shared suite allocated its own ephemeral listeners.

## Behaviour

- **M3 and M4.** Move to frame keeps an already-clear position or scans member rows and free rows for a place below the title. All four edges reserve the inset, and siblings reserve the gap. Availability and execution use the same placement routine. A full frame shows “No free space inside this frame” in the outline, selection menu and phone picker. The desktop and phone tests check the disabled control's computed colour against the theme.
- **M5 and N19.** The demo stores each camera in browser storage by board and pane, and additionally by server and member on shared boards. Stored cameras go through editor validation. First open measures the board's own stage and chrome, including phone controls. It preserves an already-visible scene, recentres distant content and zooms out for oversized content. An empty board keeps its default. Opening a targeted search result or section keeps that navigation's camera. Scene bounds include connector endpoints. Camera restoration and first-open fitting are view changes and create no board transaction. Two real native imports check all four edges at 1440 and 390 pixels. A real wheel pan followed by reload exercises persistence.
- **M6.** Desktop insert actions reveal the created object's world bounds after placement. Phone inserts use the inspector reveal. Image insertion reveals its new node after the asset command succeeds. These operations preserve a camera that already shows the new object. Insets and frame-member transforms apply before fitting.
- **M8.** Live and released marquees use the same transformed corners. Sections require enclosure. For ordinary objects, the separating-axis test rules out the empty corner of a rotated bounding box. The tests hold the pointer down to inspect live selection, then release and check it again. Cancelling restores the prior selection.
- **M10.** Fit retains a 44-pixel touch target above the selection controls. The inspector reserves room for Fit, and its target and a moved object are revealed in the usable workspace. At Fit, core text uses the projected body-font height. The browser test checks opaque glyph pixels inside the text node using `expect.poll`. Canvas touch handling consumes the synthetic click that Chromium would otherwise deliver to a newly opened sheet button under the finger.

## Review of the handoff

I retained TASK-130's committed tokens, added the frame inset, gap and title band, and ran `node tools/design/generate-theme.mjs`. The same generator emits the editor's three geometry metrics so a pure editor package can use the design values. A byte-for-byte test checks both generated outputs. I dropped the WIP debug test, scratch Playwright configurations, duplicated geometry literals, global board query, animation-frame retry loop and blanket text-detail override.

TASK-140 overlap includes the editor barrel, the Konva stage, the phone toolbar, the selection bar, and its connector browser test. TASK-141 adds the shared fit calculation export, canvas touch completion, phone frame/fit handling, the visible frame reason and a camera-aware phone tap. The new camera code consumes TASK-140's existing fit calculation.

The legacy image probes now sample through the active camera or detect the fixture colour on the shared scene layer. Table interactions and the two phone gesture journeys project their points through the active camera, including after the inspector moves it. Positive frame-placement fixtures reserve room for the new insets. The 10,000-object benchmark explicitly sets its specified 100% start camera for its 300-visible assertion.

The pan and input harness sets its specified camera before sampling. Calling the real harness helpers after an import on port 4520 returned `{"camera":{"zoom":1,"offsetX":0,"offsetY":0},"visible":300}`. This was a workload-readiness check. I did not run the timed performance configuration.

## Regression evidence

I ran the initial 11 journeys red before applying production changes. I added separate checks for the phone picker and the open inspector while reviewing the WIP, then reran all 13 on the original base. Fixture creation uses existing test helpers. Wheel input, native file selection, canvas drags and taps, and keyboard activation of the frame destination and Section command drive the operations under test. On `256b871` the wheel test expected an X offset of −200 after reload and received 0. The frame landed at Y 32, below the required minimum of 48. Both native imports cut off content. The rotated-shape cases disagreed during drag or on release, and the glyph read returned 0 dark pixels.

```sh
node_modules/.bin/playwright test -c /tmp/blanco-task141-evidence/probe.config.mjs camera-restore frame-full frame-placement insert-visible marquee-rotated phone-fit
# 256b871: 13 failed
# e2e214b + patch, same tests with screenshot capture: 13 passed
```

`base-final.log`, `green.log` and the 13 Chromium screenshots under `screenshots/` are in the evidence directory. The selected phone Fit test also checks browser hit-testing at the centre of its target with the inspector both open and closed.

## Independent mutations

Each row changed one behaviour in the disposable copy, ran the named browser assertion with the same probe configuration and restored the production source. All mutant invocations exited 1.

| Guarantee     | Mutation                                       | Observed failure                                                                  |
| ------------- | ---------------------------------------------- | --------------------------------------------------------------------------------- |
| M3 desktop    | Omit the outline's visible reason              | Reason text missing                                                               |
| M3 phone      | Render the reason only as a hidden description | Reason text hidden                                                                |
| M4            | Remove the member-aligned candidate rows       | Expected Y 120, received 48                                                       |
| M5 reload     | Ignore the stored camera                       | Expected X offset −200, received 0                                                |
| M5 / N19 open | Skip first-open reveal                         | Both desktop and phone imports failed the four-edge check                         |
| M6            | Skip reveal after toolbar insertion            | Inserted section intersected the chrome or left the viewport                      |
| M8            | Accept the axis-aligned bounds corner          | Live selection contained a rectangle ID when the pointer touched only empty space |
| M10 Fit       | Hide Fit while selected                        | Fit button missing                                                                |
| M10 move      | Skip reveal after moving to a frame            | Moved sticky outside the visible area                                             |
| M10 inspector | Skip reveal when the sheet opens               | Inspected sticky clipped                                                          |
| M10 text      | Restore the fixed 0.4 zoom cutoff              | Expected more than five dark glyph pixels, received zero                          |

The individual output files use the prefix `mut-`. The additional `fit-hit.log` records the intermediate failure where a visible, correctly sized Fit button was covered by the inspector.

The keyboard versions of M4 and M6 were also run separately on `256b871` with `npm run e2e -w apps/demo -- frame-placement insert-visible`. Both failed at their placement assertions (`base-keyboard.log`), then passed on the delivery base. I repeated their mutations and the rotated-corner mutation after consolidating the final marquee update.

## Full gate

| Command                                                                                      | Output                                                                                                               |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check`                                                         | Formatting, lint and typecheck passed. Vitest reported `Test Files 156 passed (156)` and `Tests 1521 passed (1521)`. |
| `npm run e2e -w apps/demo -- --output=/tmp/blanco-task141-evidence/delivery-default-results` | `321 passed (4.1m)`                                                                                                  |
| `npm run e2e:shared -w apps/demo`                                                            | `31 passed (2.2m)`                                                                                                   |
| `npm run e2e:offline -w apps/demo`                                                           | `4 passed (4.1s)`                                                                                                    |

The browser runs used zero retries. The separate default output directory preserved the shared run's artifacts. An earlier full run identified two phone tests whose second tap or drag assumed the inspector kept the initial camera. Both retained their transaction and editor-state assertions, passed individually after projection through the active camera, and passed in the full default gate. An earlier shared run also identified a fixed-coordinate sample in the preview policy test. Its updated pixel probe finds the fixture's opaque green in the fitted scene layer. The policy and original-byte assertions remain in the same journey.

The patch applies against `e2e214b`. Browser port edits, generated benchmark archives and test artifacts are outside the patch.

## Files

- `apps/demo/e2e/asset-regressions.test.ts`
- `apps/demo/e2e/assets.test.ts`
- `apps/demo/e2e/camera-restore.test.ts`
- `apps/demo/e2e/connector-gestures.test.ts`
- `apps/demo/e2e/drag-alternatives.test.ts`
- `apps/demo/e2e/fixtures-10000.test.ts`
- `apps/demo/e2e/frame-full.test.ts`
- `apps/demo/e2e/frame-placement.test.ts`
- `apps/demo/e2e/image-sample.ts`
- `apps/demo/e2e/insert-visible.test.ts`
- `apps/demo/e2e/marquee-rotated.test.ts`
- `apps/demo/e2e/outline-board.test.ts`
- `apps/demo/e2e/outline-move-to-frame.test.ts`
- `apps/demo/e2e/phone-fit.test.ts`
- `apps/demo/e2e/phone-layout-guide.test.ts`
- `apps/demo/e2e/phone.test.ts`
- `apps/demo/e2e/shared-server.test.ts`
- `apps/demo/src/board-camera.tsx`
- `apps/demo/src/board-views.tsx`
- `apps/demo/src/index.tsx`
- `apps/demo/src/insert-image.tsx`
- `apps/demo/src/shared-board.tsx`
- `docs/design/tokens.json`
- `docs/tasks/reports/TASK-141-codex.md`
- `packages/editor/src/frame-metrics.generated.ts`
- `packages/editor/src/frame-placement.ts`
- `packages/editor/src/frames-panels-placement.test.ts`
- `packages/editor/src/index.ts`
- `packages/editor/src/select-gesture.test.ts`
- `packages/editor/src/select-transform.ts`
- `packages/konva/src/render-plan.ts`
- `packages/konva/src/stage.ts`
- `packages/react/src/board-chrome.tsx`
- `packages/react/src/index.ts`
- `packages/react/src/phone-sheet.tsx`
- `packages/react/src/phone-styles.ts`
- `packages/react/src/phone-toolbar.tsx`
- `packages/react/src/section-list.tsx`
- `packages/react/src/selection-bar.test.tsx`
- `packages/react/src/selection-bar.tsx`
- `packages/react/src/ui/styles.ts`
- `packages/react/src/workspace-camera.ts`
- `packages/theme/src/tokens.ts`
- `tools/design/generate-theme.mjs`
- `tools/design/theme.test.js`
- `tools/perf/helpers.ts`
