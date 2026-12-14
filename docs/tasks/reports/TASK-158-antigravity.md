# TASK-158 Report: Link and Size on the Phone Selection Bar (R4-B)

- **Branch:** `task/158` (base `main` `9253867` + brief commit)
- **Code SHA:** `6127e99` (implementation + unit/E2E tests), `40ffa91` (E2E connector creation fix in `apps/demo/e2e/phone-selection-bar-task158.test.ts`)

## Summary of Changes

1. **`packages/react/src/phone-toolbar.tsx`**
   - Added `Size` (`aria-label="Size"`) and `Link` (`aria-label="Link"`, rendered when `selected?.v === 1 && isLinkableType(selected.type) && !writeReason`) buttons to the primary phone selection bar (`.blanco-phone-selection`).
   - Tapping `Size` opens a `<Dialog>` containing `PoseEditor` directly for the selected node.
   - Kept both `Link…` and `Position and size…` inside the `Actions` sheet (`PhoneMenuSheet` `case "selection"`).
   - Made `Move to frame` conditional on `selected && hasFrames` (`frameTargets(scene.nodes, selected).length > 0`) on both the primary bar (using `<Icon icon={Frame} />` with `aria-label="Move to frame"`) and inside the `Actions` sheet. When no frame is available to move to, `Move to frame` is hidden.
2. **`packages/react/src/phone-styles.ts`**
   - Added `.blanco-phone .blanco-pose-dialog` styling using `@blanco/theme` tokens (`size["target.min"]`, `size.space`, `size["inspector.width"]`, `color["surface.panel"]`, `size.radius.xl`, `shadow.overlay`).
3. **`packages/react/src/phone.test.tsx`**
   - Added unit test `B10 TASK-158: Link and Size are on the phone selection bar and Move to frame hides without frames`:
     - Verifies `Size` and `Link` are on the bar and `Move to frame` is absent when no frames exist.
     - Verifies `Size` opens `Position and size` directly.
     - Verifies `Move to frame` appears once a frame exists on the board.
4. **`apps/demo/e2e/phone-selection-bar-task158.test.ts`**
   - Added `390 × 844` touch Playwright test verifying sticky (no frames: `Link` + `Size` visible, `Move to frame` hidden, all buttons `>= 44 × 44`, `>= 1 px` gaps, total bar width `<= 390 px`), `Link` URL save, `Size` width edit (`240`), shape + frame (`Move to frame` visible, fits `390 px`), and line/connector (`fits 390 px`), plus screenshots.
5. **`apps/demo/e2e/shapes-links-task152.test.ts:347`**
   - **Why updated:** The existing phone link test created a single sticky on a blank board (no frames) and previously asserted `Move to frame` was visible (disabled) on the bar. Per TASK-158 requirement 2, `Move to frame` is now hidden when the board has no frame to move to; updated line 347 to assert `Link` is visible and `Move to frame` has count `0`.

## Verification & Mutation Testing

- **Before/After (E2E):**
  - On base `9253867`, `e2e/phone-selection-bar-task158.test.ts` failed (`1 failed`: missing `Link` button on the phone selection bar).
  - On `40ffa91`, `e2e/phone-selection-bar-task158.test.ts` passed (`1 passed (5.4s)`).
- **Mutation Testing (`packages/react/src/phone-toolbar.tsx`):**
  - Temporarily removed `hasFrames` from `{selected && hasFrames && (` in `PhoneDock`: `npx vitest run packages/react/src/phone.test.tsx` failed on `B10 TASK-158` (`expected <button ...> to be null`, exit `1`). Restored `phone-toolbar.tsx` and re-ran: `7 passed (7)`.
- **Unit & Static Check (`NODE_OPTIONS="--max-old-space-size=8192" VITEST_MAX_WORKERS=3 npm run check`):**
  - Local Mac (`6127e99`): passed (`194` test files, `1773` tests, `0` prettier/eslint/typecheck errors).
  - `friday` (`6127e99`, `~/prj/t158a`): passed (`Test Files  194 passed (194)`, `Tests  1773 passed (1773)`). _(Note: an earlier `npm run check` on `friday` without `NODE_OPTIONS="--max-old-space-size=8192"` hit a Node V8 OOM.)_
- **Playwright Suites on `friday` (`--retries=0`, `6127e99` in `~/prj/t158a`):**
  - `shared` (`-c e2e/shared-server.config.mjs`): `36 passed (8.5m)`.
  - `offline` (`-c playwright.offline.config.mjs`): `4 passed (13.6s)`.
  - `default`: `564 passed (25.8m)`, `2 failed`:
    1. `e2e/fixtures-10000.test.ts:8` (`A-09: the generated board has 10,000 objects and 300 visible at the start`) — fails in a fresh worktree because the gitignored `board-39.blanco` fixture is not present.
    2. `e2e/asset-regressions.test.ts:166` (`RV30-02: two native imports cannot assign one ID to different bytes`) — failed once during the full default run while another suite was concurrently running on `friday`; re-running `npx playwright test e2e/asset-regressions.test.ts --retries=0` on `6127e99` passed (`4 passed (12.6s)`).
- **Targeted `e2e/phone-selection-bar-task158.test.ts` on `friday` (`40ffa91`):** `1 passed (5.4s)`.

## Phone Screenshots (`390 × 844`)

Captured on `friday` (saved locally under `/tmp/t158-shots/`):

- **Before (`9253867`):**
  - `/tmp/t158-shots/before/phone-bar-sticky.png`
  - `/tmp/t158-shots/before/phone-bar-shape.png`
  - `/tmp/t158-shots/before/phone-bar-line.png`
- **After (`40ffa91`):**
  - `/tmp/t158-shots/after/phone-bar-sticky.png` (`[Edit] [Size] [Link] [Actions]` + `[Fit]`, no `Move to frame`)
  - `/tmp/t158-shots/after/phone-bar-shape.png` (`[Edit] [Size] [Link] [Move to frame icon] [Actions]` + `[Fit]`)
  - `/tmp/t158-shots/after/phone-bar-line.png` (`[Details]` + `[Fit]`)

## Real-Device Limitation

Touch feel on a real phone is **not verified**; all touch tests and screenshots were run in headless Chromium with `390 × 844` mobile/touch emulation (`hasTouch: true`, `isMobile: true`).
