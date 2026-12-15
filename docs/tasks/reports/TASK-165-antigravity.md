# TASK-165 Report: Phone Sheets and Small Visual Fixes (R5-C)

- **Branch:** `task/165` (base `main` `42de27f` + brief commit)
- **Tested Code SHA:** `2199328` (`399fd2f`, `6d88890`, `b47e434`, `eaec68a`, `f9c051e`, `bd06498`, `2199328`)

## Summary of Changes

1. **F4 — Export dialog fixed footer + scrollable body (`apps/demo/src/export-dialog.tsx`)**
   - Changed the dialog `<section>` to `maxHeight: "calc(100% - 2 * " + String(size["chrome.inset"]) + "px)"`, `overflow: "hidden"`, `display: "grid"`, `gridTemplateRows: "auto minmax(0, 1fr) auto"`.
   - Wrapped the dialog body between `<DialogTitle>` and the footer in `<div data-export-body="" style={{ overflowY: "auto", minHeight: 0, display: "grid", gap: size.space["2"] }}>`, keeping `Close`, `Copy`, and `Download` visible at all times at both `390 × 844` and `393 × 659`.
2. **F6 — Phone "Actions" button (`packages/react/src/phone-toolbar.tsx`)**
   - Replaced the plain `<button type="button">` with `<PhoneActionButton>` (`Button` with `variant="secondary"`) while keeping `aria-label="More selection actions"` and `data-move-trigger`, matching the font size, background, and height of `Edit`, `Size`, and `Link`.
3. **F7 — Offline status clear of header (`apps/demo/src/offline-status.css`)**
   - Added `[data-blanco-board] .demo-offline-status` positioning (`position: absolute; inset-block-start: calc(var(--blanco-ui-target) + 3 * var(--blanco-shell-inset)); inset-inline-start: var(--blanco-shell-inset); z-index: 2;`) so `<output aria-label="Offline availability">` stays clear of `.blanco-header` and `.blanco-header-identity` on every board view (including Kanban) while preserving Start page flex alignment and polite `<output>` status semantics.
4. **F8 — Single-row Pen style widths (`packages/react/src/chrome-styles.ts`)**
   - Updated `.blanco-pen-panel` (`width: max-content; min-width: ${String(size["colourPicker.width"])}px; max-width: calc(100vw - 2 * ${String(size["chrome.inset"])}px); box-sizing: border-box;`), `.blanco-pen-widths` (`flex-wrap: nowrap`), and `[data-blanco-board] .blanco-pen-widths button` (`flex: 1 0 auto; padding-inline: ${String(size.space["2"])}px;`) so `Thin`, `Medium`, and `Thick` share one row at both `390 px` and `1440 px`.
5. **#38 follow-up — Phone Pen style dialog semantics (`packages/react/src/phone-toolbar.tsx`)**
   - Changed the phone Pen style panel from `role="region"` to `role="dialog"` (`aria-label="Pen style options"`), added `aria-haspopup="dialog"` and `ref={penStyleButton}` on the `Pen style` button, and added a `keydown` `Escape` handler when open that closes the panel and returns focus to `penStyleButton.current`.

## Verification & Mutation Testing

### Browser Tests (`apps/demo/e2e/phone-sheets-visual-task165.test.ts` & `apps/demo/e2e/offline.test.ts`)

- **On `2199328` (`friday`, `--retries=0`):**
  - `e2e/phone-sheets-visual-task165.test.ts` (`/tmp/t165-logs/targeted_default.log`): `5 passed` (`F4` at `390 × 844`, `F4` at `393 × 659`, `F6`, `F8 & #38` phone, `F8` desktop).
  - `e2e/offline.test.ts` (`-c playwright.offline.config.mjs`, `/tmp/t165-logs/targeted_offline.log`): `4 passed (13.3s)` (including `F7 TASK-165` on Kanban at `1440 × 900`).
- **On base `42de27f` (`friday`, `--retries=0`):**
  - `e2e/phone-sheets-visual-task165.test.ts` (`/tmp/t165-logs/base_default.log`): `5 failed` (all 5 tests fail).
  - `e2e/offline.test.ts -g "F7 TASK-165"` (`/tmp/t165-logs/base_offline.log`): `1 failed`.
- **E2E Mutation Tests on `friday` (`2199328`, `--retries=0`):**
  1. **Mut 1 (`F4`, `/tmp/t165-logs/mut1_f4.log`):** Revert `overflow: "hidden"` / `gridTemplateRows` / `overflowY: "auto"` in `export-dialog.tsx` -> `1 failed` (`phone-sheets-visual-task165.test.ts:53`).
  2. **Mut 2 (`F6`, `/tmp/t165-logs/mut2_f6.log`):** Revert `<PhoneActionButton>` to `<button type="button">` on `Actions` in `phone-toolbar.tsx` -> `1 failed` (`phone-sheets-visual-task165.test.ts:99`).
  3. **Mut 3 (`#38`, `/tmp/t165-logs/mut3_38.log`):** Revert `role="dialog"` to `role="region"` in `phone-toolbar.tsx` -> `1 failed` (`phone-sheets-visual-task165.test.ts:124`).
  4. **Mut 4 (`F7`, `/tmp/t165-logs/mut4_f7.log`):** Remove `[data-blanco-board] .demo-offline-status` from `offline-status.css` -> `1 failed` (`offline.test.ts:140`).
  5. **Mut 5 (`F8`, `/tmp/t165-logs/mut5_f8.log`):** Revert `flex-wrap: nowrap` to `flex-wrap: wrap` and remove `width: max-content` in `chrome-styles.ts` -> `2 failed` (both phone and desktop `F8`, `phone-sheets-visual-task165.test.ts:160`).

### Full Gate on `friday` (`2199328` in `~/prj/t165a`, cleaned up afterward)

- Generated `tools/perf/fixtures/board-39.blanco` (`2150989 bytes 8000 nodes 2000 edges`) via `node tools/perf/generate-board.mjs --preset board --seed 39 --out tools/perf/fixtures/board-39.blanco`.
- **`npm run check`** (`NODE_OPTIONS="--max-old-space-size=8192" VITEST_MAX_WORKERS=3`): `Test Files  196 passed (196)`, `Tests  1792 passed (1792)`. Log: `/tmp/t165-logs/check.log` (`SHA=2199328`).
- **`default` (`npx playwright test --retries=0`):** `605 passed (27.0m)` (0 failed). Log: `/tmp/t165-logs/default.log` (`SHA=2199328`).
- **`shared` (`npx playwright test -c e2e/shared-server.config.mjs --retries=0`):** `37 passed (8.6m)` (0 failed). Log: `/tmp/t165-logs/shared.log` (`SHA=2199328`).
- **`offline` (`npx playwright test -c playwright.offline.config.mjs --retries=0`):** `5 passed (13.3s)` (0 failed). Log: `/tmp/t165-logs/offline.log` (`SHA=2199328`).

## Screenshots (`/tmp/t165-shots/`)

Captured before (`42de27f`) and after (`2199328`) on `friday`:

- **Phone (`390 × 844`):** `phone-export.png`, `phone-selection-bar.png`, `phone-pen-style.png`
- **Desktop (`1440 × 900`):** `desktop-kanban.png`, `desktop-pen-style.png`

## Real-Device Limitation

A **real phone is not verified**; all phone and touch checks were run in headless Chromium with mobile/touch emulation (`390 × 844` and `393 × 659`).
