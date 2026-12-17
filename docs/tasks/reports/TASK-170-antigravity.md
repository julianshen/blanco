# TASK-170 Report: Housekeeping 2 (R5-J)

- **Branch:** `task/170` (base `main` `1bd406b` + brief commit)
- **Tested Code SHA:** `1cfdeec` (`da2d2c2`, `8bb459a`, `1911070`, `b148f13`, `ebf1599`, `1cfdeec`)

## Summary of Changes

1. **Esc while phone search is active (`packages/react/src/board-search.tsx`, `packages/react/src/board-search.test.ts`, `apps/demo/e2e/phone-sheets-visual-task165.test.ts`)**
   - Updated `isOverlayBlockingSearch(target)` in `packages/react/src/board-search.tsx` to return `true` when `target.closest("[aria-haspopup='dialog'][aria-expanded='true']")` matches, so search's window-capture `Escape` listener yields when focus is on an expanded non-modal dialog trigger such as the phone `Pen style` button.
   - Pressing `Escape` once closes `Pen style options` first via `.blanco-phone-bar`'s `onKeyDown`; pressing `Escape` a second time ends search.
   - Added unit test `packages/react/src/board-search.test.ts` and browser test `TASK-170: Esc closes phone Pen style panel before ending active search at 390x844` in `apps/demo/e2e/phone-sheets-visual-task165.test.ts`.
2. **Pen style width (`apps/demo/e2e/phone-sheets-visual-task165.test.ts`)**
   - Added a bounding-box assertion in `F8 & #38` verifying the phone `Pen style options` panel stays within `0..390` (`panelBox.x >= 0` and `panelBox.x + panelBox.width <= 390`). It passes without changing `chrome-styles.ts`; rendering is unchanged.
3. **Export test (`apps/demo/e2e/phone-sheets-visual-task165.test.ts`)**
   - In `F4 TASK-165 Export footer`, explicitly selected `PNG`, mocked `navigator.clipboard.write` to reject, tapped `Copy` to trigger the `role="alert"` notice, scrolled `[data-export-body]` to its `lastElementChild`, and asserted the alert bounding box lies within `[data-export-body]`'s visible box. Rendering is unchanged.
4. **Dot inset (`packages/react/src/floating-placement.ts`, `packages/react/src/quick-add.tsx`, `packages/react/src/quick-add.test.ts`)**
   - Exported `inset` from `packages/react/src/floating-placement.ts` and imported it in `packages/react/src/quick-add.tsx` (`sideArea`).
   - Added `packages/react/src/quick-add.test.ts` verifying that in the review 8 corner case a quick-add dot sits flush with its object edge (clearance `0 ± 0.5 px`). Removing `inset` from `sideArea` fails the test (`expected 12 to be less than or equal to 0.5`). Rendering is unchanged.
5. **Tidy (`docs/design/tokens.json`, `packages/theme/`, `README.md`, `docs/design/design-system.md`)**
   - Moved `phone.quickAddGlyph` and `phone.resizeHandleGlyph` out of the `pen.*` group to the end of `size` in `docs/design/tokens.json`, formatted `pen.chipGap` multi-line like its neighbours, and regenerated `packages/theme/` via `node tools/design/generate-theme.mjs`.
   - Updated `README.md` to state `"You must not set"` instead of `"Avoid setting"` for the Canvas stacking context.
   - Cited `index.tsx` (`[index][save]`) alongside `start-page.tsx` (`[open]`) for `"Could not open this board."` in `docs/design/design-system.md`. Rendering is unchanged.

## Verification & Evidence

- **Unit tests (local):**
  - `npx vitest run tools/design/theme.test.js`: `3 passed` (OD-12 byte-for-byte match).
  - `npx vitest run packages/react/src/board-search.test.ts`: failed on base (`expected false to be true`), passed after fix (`1 passed`).
  - `npx vitest run packages/react/src/quick-add.test.ts`: `1 passed`; mutant removing `inset` in `sideArea` failed (`expected 12 to be less than or equal to 0.5`).
- **Base `1bd406b` browser check (`friday`, `--retries=0`, `/tmp/t170-logs/base_item1.log`):**
  - `e2e/phone-sheets-visual-task165.test.ts -g "TASK-170: Esc closes phone Pen style"` -> `1 failed` at line 210 (`expect(penDialog).toHaveCount(0)` failed).
- **Targeted browser suite on `1cfdeec` (`friday`, `--retries=0`, `/tmp/t170-logs/targeted-phone-sheets.log`):**
  - `e2e/phone-sheets-visual-task165.test.ts`: `6 passed (12.7s)`.
- **Phone screenshots for Item 1 (`friday`, `/tmp/t170-shots/`):**
  - `item1-before-esc.png` (`31K`), `item1-after-first-esc.png` (`22K`) at `390 × 844`.
- **Full Gate on `1cfdeec` (`friday`, `~/prj/t170a`, cleaned up afterward):**
  - Generated `tools/perf/fixtures/board-39.blanco` (`2150989 bytes 8000 nodes 2000 edges`).
  - **`npm run check`** (`NODE_OPTIONS="--max-old-space-size=8192" VITEST_MAX_WORKERS=2`): `Test Files  198 passed (198)`, `Tests  1794 passed (1794)`. Log: `/tmp/t170-logs/check.log` (`SHA=1cfdeec`).
  - **`default` (`npx playwright test --retries=0`):** `618 passed (25.9m)` (0 failed). Log: `/tmp/t170-logs/e2e-default.log` (`SHA=1cfdeec`).
  - **`shared` (`npx playwright test -c e2e/shared-server.config.mjs --retries=0`):** `37 passed (8.6m)` (0 failed). Log: `/tmp/t170-logs/e2e-shared.log` (`SHA=1cfdeec`).
  - **`offline` (`npx playwright test -c playwright.offline.config.mjs --retries=0`):** `4 passed (13.4s)` (0 failed). Log: `/tmp/t170-logs/e2e-offline.log` (`SHA=1cfdeec`).

## Real-Device Limitation

A **real phone is not verified**; all phone and touch checks were run in headless Chromium with mobile/touch emulation (`390 × 844` and `393 × 659`).
