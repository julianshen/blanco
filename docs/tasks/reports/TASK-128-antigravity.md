# TASK-128: export fidelity, canvas and export match

## Summary

Fixed vector and raster export fidelity so every core shape (`core.rect`, `core.ellipse`,
`core.diamond`, `core.text`, `core.sticky`, `core.section`, `core.group`, `core.freehand`,
`core.image`, and `core.connector`) exports without placeholder fallbacks, with explicit `fill` and
`stroke` values matching the canvas, sections drawn behind their contents, PNG downloads matching
the SVG, ID-free fallback messages naming objects by display name and type, and export panel
buttons using the `@blanco/react` `Button` vocabulary.

## Files

- `packages/export/src/svg.ts`: added built-in SVG exporters for `core.section`, `core.text`, and
  `core.group` (so they no longer hit `"no-exporter"` placeholders); sorted `core.section` nodes
  before non-section siblings in `orderNodes` so sections always render behind contents; added
  explicit `stroke`, `stroke-linecap="round"`, and `stroke-linejoin="round"` on `core.freehand`
  `<polyline>`; added explicit `fill`, `stroke`, `stroke-width`, and `rx`/`ry` on `core.sticky`
  `<rect>`; added `font-family="system-ui, sans-serif"` on closed-shape `<text>`.
- `packages/export/src/export-fidelity-svg.test.ts`: new unit tests for `core.section`,
  `core.text`, `core.group`, section z-order behind unparented contents, transparent (`fill: null`)
  rectangles (`fill="none"`), `core.freehand` stroke attributes, and unknown-type fallback.
- `packages/react/src/index.ts`: exported `Button` from `./ui/button`.
- `apps/demo/src/board-files.tsx`: replaced raw `<button>` controls with `@blanco/react`
  `Button` (`primary` / `secondary` / `ghost`), styled the export group, checkbox, and scale
  select using `@blanco/theme` tokens, and replaced `{type} ({id})` in the fallback list with
  `missingObjectLabel` (display name + type, never internal ID).
- `apps/demo/e2e/export-fidelity.test.ts`: new Playwright tests driving real pointer/keyboard
  gestures, rendering exported SVG in the browser to compare pixels against the live Konva canvas,
  verifying PNG download, verifying `.blanco-ui-button` vocabulary, and verifying fallback messages
  omit raw IDs.
- `apps/demo/e2e/files.test.ts`: updated line 248 assertion from
  `"outside.widget (plugin-node) · No vector exporter"` to `"outside.widget · No vector exporter"`
  to match the ID-free fallback requirement.
- `docs/tasks/reports/TASK-128-antigravity.md`: this report.

## Verification

### Red phase on `5245901` (before fix)

- `VITEST_MAX_WORKERS=3 npx vitest run packages/export/src/export-fidelity-svg.test.ts` in a
  disposable `5245901` archive copy: **5 failed (5 tests)**.
- `npm run e2e -w @blanco/demo -- e2e/export-fidelity.test.ts --timeout=15000` in the `5245901`
  copy on port `4178`: **2 failed** (SVG export failed `.blanco-ui-button` / `No vector exporter`
  check, and fallback message exposed `"outside.widget (raw-secret-uuid-9999) · No vector exporter"`).

### Green phase (after fix)

| Check                                                                                                                                                                     | Result                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npx prettier --check` on all touched files                                                                                                                               | Passed                                                                                                                                                                         |
| `npx eslint packages/export apps/demo/src/board-files.tsx packages/react/src/index.ts apps/demo/e2e/export-fidelity.test.ts apps/demo/e2e/files.test.ts --max-warnings 0` | Passed (0 warnings)                                                                                                                                                            |
| `npm run typecheck -w @blanco/export -w @blanco/react -w @blanco/demo`                                                                                                    | Passed (exit 0)                                                                                                                                                                |
| `VITEST_MAX_WORKERS=3 npx vitest run packages/export packages/react`                                                                                                      | 30 files, 194 tests passed                                                                                                                                                     |
| `VITEST_MAX_WORKERS=3 npx vitest run --exclude "apps/server/**"`                                                                                                          | 135 files, 1324 tests passed (`apps/server` failed in `npm run check` only due to sandbox `EPERM` on `127.0.0.1`)                                                              |
| `npm run e2e -w @blanco/demo -- e2e/export-fidelity.test.ts --timeout=15000` (disposable copy, port `4179`)                                                               | 2 passed in 2.9s                                                                                                                                                               |
| `npm run e2e -w @blanco/demo -- e2e/files.test.ts --timeout=15000` (disposable copy, port `4179`)                                                                         | 4 passed, 1 failed (`files.test.ts:85` expected `width: 864`, got `720` from concurrent TASK-127 insert placement changes in `packages/editor`; line 248 fallback test passed) |

### Mutations (disposable copy `/tmp/blanco-t128-e2e`)

1. **Drop explicit `fill="none"`** in `paintClosedShape` (`packages/export/src/svg.ts`):
   `export-fidelity-svg.test.ts` failed (`2 failed | 3 passed`, line 155).
2. **Draw sections after contents** in `orderNodes` (`packages/export/src/svg.ts`):
   `export-fidelity-svg.test.ts` failed (`1 failed | 4 passed`, line 138).

### Evidence

- Side-by-side screenshots: `/tmp/blanco-task128-evidence/canvas-board.png` and
  `/tmp/blanco-task128-evidence/exported-svg.png`.
- Patch against `HEAD`: `/tmp/blanco-task128-evidence/task128.patch`.

## Review fix (canvas/export/hit-test z-order parity)

Based on `8e5c49c`:

- `packages/model/src/order.ts`: added `comparePaintOrder(a, b)` so `core.section` nodes always
  sort before non-section siblings at the same parent level, breaking ties with `compareOrder`.
- `packages/export/src/svg.ts`: `orderNodes` now uses `comparePaintOrder`.
- `packages/konva/src/render-plan.ts`: `buildRenderModel` now uses `comparePaintOrder` for sibling
  ordering so canvas paint order matches SVG export order.
- `packages/konva/src/hit-test.ts`: `hitTest` now uses `comparePaintOrder` when computing
  `paintOrder`, so objects drawn over a late-created section are hit first.
- `apps/demo/src/export-fidelity-order.test.ts`: verifies `buildRenderModel`, `exportSvg`, and
  `hitTest` agree when a section is created after an overlapping loose sticky.
- `apps/demo/e2e/export-fidelity.test.ts`: added a real Playwright pointer click test verifying
  clicking a sticky overlapped by a later section selects the sticky, not the section.

### Re-verification after review fix

| Check                                                                                                                                                                                                                        | Result                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `npx prettier --check` on all touched files                                                                                                                                                                                  | Passed                       |
| `npx eslint packages/model/src/order.ts packages/export packages/konva/src/render-plan.ts packages/konva/src/hit-test.ts apps/demo/src/export-fidelity-order.test.ts apps/demo/e2e/export-fidelity.test.ts --max-warnings 0` | Passed (0 warnings)          |
| `npm run typecheck -w @blanco/model -w @blanco/export -w @blanco/konva -w @blanco/react -w @blanco/demo`                                                                                                                     | Passed (exit 0)              |
| `VITEST_MAX_WORKERS=3 npx vitest run --exclude "apps/server/**"`                                                                                                                                                             | 136 files, 1325 tests passed |
| `npm run e2e -w @blanco/demo -- e2e/export-fidelity.test.ts --timeout=15000` (disposable copy, port `4179`)                                                                                                                  | 3 passed in 5.3s             |

Patch against `8e5c49c`: `/tmp/blanco-task128-evidence/task128-v2.patch`.
