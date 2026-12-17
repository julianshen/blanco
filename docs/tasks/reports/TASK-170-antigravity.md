# TASK-170 Report: Housekeeping 2 (R5-J)

- **Branch:** `task/170` (base `main` `1bd406b` + brief commit)
- **Tested Code SHA:** `40e56ea` (`da2d2c2`, `8bb459a`, `1911070`, `b148f13`, `ebf1599`, `1cfdeec`, `861889d`, `ca8788a`, `ec3463a`, `8b94eea`, `40e56ea`)

## Summary of Changes

1. **Esc while phone search is active (`packages/react/src/board-search.tsx`, `packages/react/src/phone-toolbar.tsx`, `packages/react/src/board-search.test.ts`, `apps/demo/e2e/phone-sheets-visual-task165.test.ts`)**
   - Added `aria-controls={penColorOpen ? penStylePanelId : undefined}` on the phone `Pen style` button and `id={penStylePanelId}` on `.blanco-pen-panel` in `packages/react/src/phone-toolbar.tsx`.
   - Updated `isOverlayBlockingSearch(target)` in `packages/react/src/board-search.tsx` to resolve `aria-controls` on a focused `[aria-haspopup='dialog'][aria-expanded='true']` trigger and yield only when the controlled element has `role="dialog"`, is not `.blanco-search-panel`, and is visible. Search triggers (`SearchTrigger`, desktop header `Search`) and `Sections` triggers do not block `Escape`.
   - Pressing `Escape` once closes `Pen style options` first via `.blanco-phone-bar`'s `onKeyDown`; pressing `Escape` a second time ends search.
   - Added unit tests in `packages/react/src/board-search.test.ts` and browser tests in `apps/demo/e2e/phone-sheets-visual-task165.test.ts` covering both the phone `390 × 844` Pen style + active search case and the desktop `1440 × 900` focused header `Search` button case.
2. **Pen style width (`apps/demo/e2e/phone-sheets-visual-task165.test.ts`)**
   - Added a bounding-box assertion in `F8 & #38` verifying the phone `Pen style options` panel stays within `0..390` (`panelBox.x >= 0` and `panelBox.x + panelBox.width <= 390`). It passes without changing `chrome-styles.ts`; rendering is unchanged.
3. **Export test (`apps/demo/src/export-dialog.tsx`, `apps/demo/e2e/phone-sheets-visual-task165.test.ts`)**
   - Added `noticeRef` and a `useEffect` in `apps/demo/src/export-dialog.tsx` calling `noticeRef.current.scrollIntoView({ block: "nearest" })` (guarded by `typeof noticeRef.current?.scrollIntoView === "function"` for jsdom/non-browser hosts) when `notice` appears.
   - Updated `F4 TASK-165 Export footer` in `apps/demo/e2e/phone-sheets-visual-task165.test.ts` to select `PNG`, scroll `[data-export-body]` to its `lastElementChild` first, tap `Copy` to trigger the `role="alert"` notice, and assert the alert bounding box lies within `[data-export-body]`'s visible box without scrolling afterward.
4. **Dot inset (`packages/react/src/floating-placement.ts`, `packages/react/src/quick-add.tsx`, `packages/react/src/quick-add.test.ts`)**
   - Exported `inset` from `packages/react/src/floating-placement.ts`, imported it in `packages/react/src/quick-add.tsx` (`sideArea`), and renamed the local `const inset` in `QuickAdd` to `handleInset`.
   - Added `packages/react/src/quick-add.test.ts` building `preferred` with `handleMetrics.touchHit / 2` like production and verifying that in the review 8 corner case a quick-add dot sits flush with its object edge (clearance `0 ± 0.5 px`). Removing `inset` from `sideArea` fails the test (`expected undefined to be defined`). Rendering is unchanged.
5. **Tidy (`docs/design/tokens.json`, `packages/theme/`, `README.md`, `docs/design/design-system.md`)**
   - Moved `phone.quickAddGlyph` and `phone.resizeHandleGlyph` out of the `pen.*` group to the end of `size` in `docs/design/tokens.json`, formatted `pen.chipGap` multi-line like its neighbours, and regenerated `packages/theme/` via `node tools/design/generate-theme.mjs`.
   - Updated `README.md` to state `"You must not set"` instead of `"Avoid setting"` for the Canvas stacking context.
   - Cited `index.tsx` (`[index][save]`) alongside `start-page.tsx` (`[open]`) for `"Could not open this board."` in `docs/design/design-system.md`. Rendering is unchanged.

## Verification & Evidence

- **Unit tests (local):**
  - `npx vitest run tools/design/theme.test.js`: `3 passed` (OD-12 byte-for-byte match).
  - `npx vitest run packages/react/src/board-search.test.ts`: `2 passed` (search trigger `aria-expanded="true"` returns `false`; controlled visible non-search dialog returns `true`).
  - `npx vitest run packages/react/src/quick-add.test.ts`: `1 passed`; mutant removing `inset` in `sideArea` failed (`expected undefined to be defined`).
  - `npx vitest run apps/demo/src/export-dialog.test.tsx`: `3 passed` (jsdom `scrollIntoView` guard).
- **Base `1bd406b` browser check (`friday`, `--retries=0`, `/tmp/t170-logs/base_item1.log`):**
  - `e2e/phone-sheets-visual-task165.test.ts -g "TASK-170: Esc closes phone Pen style"` -> `1 failed` at line 210 (`expect(penDialog).toHaveCount(0)` failed).
- **Targeted browser suite & mutant on `40e56ea` (`friday`, `--retries=0`):**
  - `e2e/phone-sheets-visual-task165.test.ts` (`/tmp/t170-r1-logs/targeted-phone-sheets.log`, `SHA=40e56ea`): `7 passed (16.9s)`.
  - Mutant removing `scrollIntoView({ block: "nearest" })` in `export-dialog.tsx` (`/tmp/t170-r1-logs/mut_r1_export_scroll.log`, `SHA=40e56ea`): `1 failed` at `phone-sheets-visual-task165.test.ts:77` (`expect(alertBox!.y + alertBox!.height).toBeLessThanOrEqual(bodyBox!.y + bodyBox!.height + 1)`).
- **Phone screenshots for Item 1 (`friday`, `/tmp/t170-shots/`):**
  - `item1-before-esc.png` (`31K`), `item1-after-first-esc.png` (`22K`) at `390 × 844`.
- **Full Gate on `friday` (`~/prj/t170a`, cleaned up afterward):**
  - Generated `tools/perf/fixtures/board-39.blanco` (`2150989 bytes 8000 nodes 2000 edges`).
  - **`npm run check`** (`NODE_OPTIONS="--max-old-space-size=8192" VITEST_MAX_WORKERS=2`): `Test Files  198 passed (198)`, `Tests  1795 passed (1795)`. Log: `/tmp/t170-r1-logs/check.log` (`SHA=40e56ea`).
  - **`default` (`npx playwright test --retries=0`):** `619 passed (25.8m)` (0 failed). Log: `/tmp/t170-r1-logs/e2e-default.log` (`SHA=8b94eea`).
  - **`shared` (`npx playwright test -c e2e/shared-server.config.mjs --retries=0`):** `37 passed (8.2m)` (0 failed). Log: `/tmp/t170-r1-logs/e2e-shared.log` (`SHA=8b94eea`).
  - **`offline` (`npx playwright test -c playwright.offline.config.mjs --retries=0`):** `4 passed (12.7s)` (0 failed). Log: `/tmp/t170-r1-logs/e2e-offline.log` (`SHA=8b94eea`).

## Real-Device Limitation

A **real phone is not verified**; all phone and touch checks were run in headless Chromium with mobile/touch emulation (`390 × 844` and `393 × 659`).
