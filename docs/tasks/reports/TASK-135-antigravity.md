# TASK-135: make the first CI run green

## Linux reproduction

Cloned `HEAD` (`cd8174e`) to `/tmp/blanco-t135-linux` and ran inside an OrbStack Linux container
(`node:26-bookworm-slim`, `npm ci`, `npx playwright install --with-deps chromium` v1.65.1 /
Chromium 159, plus `node tools/perf/generate-board.mjs --preset board --seed 39 --out tools/perf/fixtures/board-39.blanco`; `mcr.microsoft.com/playwright:v1.65.1-noble` hit a host disk-space
limit on the WebKit layer, so `node:26-bookworm-slim` with Chromium-only Playwright install was used).

- Baseline run of `e2e/org.test.ts`, `e2e/phone-layout-guide.test.ts`, and `e2e/start.test.ts`:
  **22 passed, 1 failed** — `e2e/phone-layout-guide.test.ts:81` failed identically to CI
  (`Pen tools` remained open after `Done.tap()`).
- In the full default suite on Linux, `e2e/phone.test.ts:6` also failed (`More.tap()` after a
  1-finger CDP `Input.dispatchTouchEvent` drag did not open `More tools`).

## Root causes and fixes

1. **Canvas font (`e2e/org.test.ts:273`):** `packages/konva/src/painters.ts` drew `PaintItem`
   text, closed-shape labels, and sticky body text with `"system-ui, sans-serif"`, while
   `packages/export/src/svg.ts` also used `"system-ui, sans-serif"` for `core.text`,
   `core.section`, closed-shape labels, and `core.sticky`. On `ubuntu-latest`, `system-ui`
   resolved to a wider system font, wrapping `"Engineering director"` onto two lines. Moreover,
   `apps/demo/e2e/org-page.tsx` did not import `../src/fonts.css`.
   - **Decision:** switched canvas and SVG export text to the self-hosted `font.ui` token
     (`Inter` + `Noto Sans TC`, matching the R-29 / guideline-v2 typography decision and the
     existing creator-footer font) rather than loosening `org.test.ts`, and imported
     `../src/fonts.css` in `apps/demo/e2e/org-page.tsx`. Both canvas and SVG export continue to
     match (`e2e/export-fidelity.test.ts` passes).
   - **Section placeholder:** `packages/konva/src/painters.ts` also renders `"Untitled section"`
     in `color["text.secondary"]` for empty `core.section` titles (matching `packages/export/src/svg.ts`).
   - **Regression tests:** added unit tests in `packages/konva/src/painters.test.ts` (checking
     `fontFamily === font.ui` on `Text` paints from `nodePaint` for `core.text`, `core.section`,
     `core.rect`, `core.sticky`, and `paintItemToPaint`) and `packages/export/src/svg.test.ts`
     (checking `exportSvg` for the same four node types contains no `system-ui` and every `<text>`
     uses `escapeXml(font.ui)`). Confirmed both tests fail when `font.ui` is mutated back to
     `"system-ui, sans-serif"` and pass without the mutation.
2. **CDP touch followed by `.tap()` (`e2e/phone-layout-guide.test.ts:119`, `e2e/phone.test.ts:48,57`):**
   Event instrumentation in the Linux container showed that after a 1-finger drag dispatched via raw
   CDP `Input.dispatchTouchEvent`, Playwright's `.tap()` delivered `pointerdown`, `touchstart`,
   `pointerup`, and `touchend` to the button (`defaultPrevented: false` on all four), yet Linux
   headless Chromium suppressed synthetic `click` dispatch on the button.
   - **Fix:** used `.click()` on the toolbar buttons immediately following raw CDP
     `Input.dispatchTouchEvent` strokes (`Done` in `e2e/phone-layout-guide.test.ts`, `More` and
     `Pan` in `e2e/phone.test.ts`).
3. **Tab-close Web Lock release race (`e2e/start.test.ts:97`):** `page.close()` resolves before
   Chromium finishes releasing the closed tab's `navigator.locks` lease, so an immediate
   `Clear board` click in the gallery tab can hit `ownership.claim(id, { wait: false }) === null`
   and show `"This board is open in another tab"`.
   - **Fix:** poll `navigator.locks.query()` until `held?.length === 0` after `await page.close()`
     before clicking `Clear board`.

## Files changed

- `packages/konva/src/painters.ts` (lines 104, 126, 172: `fontFamily: font.ui`; `core.section` empty-title `"Untitled section"` placeholder)
- `packages/konva/src/painters.test.ts` (`font.ui` unit test for `nodePaint` and `paintItemToPaint`)
- `packages/export/src/svg.ts` (`font.ui` for `core.text`, `core.section`, `core.sticky`, and
  closed-shape `<text>`)
- `packages/export/src/svg.test.ts` (`font.ui` / no-`system-ui` unit test for `exportSvg`)
- `apps/demo/e2e/org-page.tsx` (import `../src/fonts.css`)
- `apps/demo/e2e/phone-layout-guide.test.ts` (`.click()` on `Done` after CDP touch stroke)
- `apps/demo/e2e/phone.test.ts` (`.click()` on `More` and `Pan` after CDP touch drags)
- `apps/demo/e2e/start.test.ts` (wait for `navigator.locks.query()` held locks to clear after
  `page.close()`)
- `docs/tasks/reports/TASK-135-antigravity.md`

## Verification

| Check                                                                                                             | Result                                                                                              |
| ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `npx eslint` and `npm run typecheck -w @blanco/konva -w @blanco/export -w @blanco/demo`                           | Passed (0 warnings)                                                                                 |
| `VITEST_MAX_WORKERS=3 npx vitest run packages/konva/src/painters.test.ts packages/export/src/svg.test.ts`         | Passed (`17 passed` across 2 files; both new tests failed under `"system-ui, sans-serif"` mutation) |
| `VITEST_MAX_WORKERS=3 npm run check` (macOS)                                                                      | Passed: `format:check`, `lint`, `typecheck`, `154` test files / `1505` tests                        |
| Linux container 5× loop (`org.test.ts`, `phone-layout-guide.test.ts`, `start.test.ts`, `export-fidelity.test.ts`) | Passed 5/5 runs (`26 passed` each: `27.7s`, `58.6s`, `41.9s`, `28.0s`, `22.2s`)                     |
| Linux container full default browser suite (`npm run e2e -w apps/demo`)                                           | `257 passed (3.5m)`                                                                                 |

Patch against `HEAD` (`cd8174e`): `/tmp/blanco-task135-evidence/task135-v2.patch`.
