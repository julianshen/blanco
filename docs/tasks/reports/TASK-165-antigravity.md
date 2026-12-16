# TASK-165 Report: Phone Sheets and Small Visual Fixes (R5-C)

- **Branch:** `task/165` (base `main` `42de27f` + brief commit)
- **Tested Code SHA:** `6aafcf1` (`399fd2f`, `6d88890`, `b47e434`, `eaec68a`, `f9c051e`, `bd06498`, `2199328`, `d2f6cf1`, `74b56c0`, `2a04ecc`, `d06ad26`, `803b23d`, `f4859ee`, `4637fd1`, `47cb9a2`, `6aafcf1`)

## Summary of Changes

1. **F4 — Export dialog fixed footer + scrollable body (`apps/demo/src/export-dialog.tsx`)**
   - Changed the dialog `<section>` to `maxHeight: "calc(100% - 2 * " + String(size["chrome.inset"]) + "px)"`, `overflow: "hidden"`, `display: "grid"`, `gridTemplateRows: "auto minmax(0, 1fr) auto"`.
   - Wrapped the dialog body between `<DialogTitle>` and the footer in `<div data-export-body="" style={{ overflowY: "auto", minHeight: 0, display: "grid", gap: size.space["2"] }}>`, keeping `Close`, `Copy`, and `Download` visible at all times at both `390 × 844` and `393 × 659`.
2. **F6 — Phone "Actions" button (`packages/react/src/phone-toolbar.tsx`)**
   - Replaced the plain `<button type="button">` with `<PhoneActionButton>` (`Button` with `variant="secondary"`) while keeping `aria-label="More selection actions"` and `data-move-trigger`, matching the font size, background, and height of `Edit`, `Size`, and `Link`.
3. **F7 — Offline status clear of header (`apps/demo/src/offline-status.css`, `apps/demo/src/offline-status.tsx`)**
   - Scoped floating positioning to `[data-blanco-board]:not([data-blanco-phone]) .demo-offline-status` (`position: absolute; inset-block-start: calc(var(--blanco-ui-target) + 3 * var(--blanco-shell-inset)); inset-inline-start: var(--blanco-shell-inset); z-index: 2;`) so `<output aria-label="Offline availability">` stays clear of `.blanco-header` and `.blanco-header-identity` on desktop/tablet boards while preserving Start page flex alignment and polite `<output>` status semantics.
   - On `[data-blanco-board][data-blanco-phone] .demo-offline-status`, kept `<output>` in the accessibility tree while visually hiding it so it covers no canvas area: copied the visually-hidden pattern from `packages/react/src/chrome-styles.ts:58-60` (`position: absolute; clip-path: inset(50%);`) together with `width: 1px; height: 1px; padding: 0; border: 0; margin: 0; overflow: hidden; white-space: nowrap; pointer-events: none;`. Moved `paddingInline: size.space["3"]` in `offline-status.tsx` to `--demo-offline-pad` so the phone rule zeroes it to `1 × 1` without literal sizes beyond the `1px` visually-hidden box.
   - Removed the unused `border-radius: var(--blanco-shell-radius, 8px)` rule (undefined CSS variable with a literal `8px` fallback).
4. **F8 — Single-row Pen style widths (`packages/react/src/chrome-styles.ts`)**
   - Updated `.blanco-pen-panel` (`width: max-content; min-width: ${String(size["colourPicker.width"])}px; max-width: calc(100vw - 2 * ${String(size["chrome.inset"])}px); box-sizing: border-box;`), `.blanco-pen-widths` (`flex-wrap: nowrap`), and `[data-blanco-board] .blanco-pen-widths button` (`flex: 1 0 auto; padding-inline: ${String(size.space["2"])}px;`) so `Thin`, `Medium`, and `Thick` share one row at both `390 px` and `1440 px`.
5. **#38 follow-up — Phone Pen style dialog semantics (`packages/react/src/phone-toolbar.tsx`)**
   - Changed the phone Pen style panel from `role="region"` to `role="dialog"` (`aria-label="Pen style options"`), added `aria-haspopup="dialog"` and `ref={penStyleButton}` on the `Pen style` button.
   - Replaced the capture-phase `document` keydown listener with a scoped `onKeyDown` handler on `.blanco-phone-bar` (checking `state.mode === "pen" && penColorOpen && event.key === "Escape" && !event.nativeEvent.isComposing && !event.defaultPrevented`) that closes the panel and returns focus to `penStyleButton.current`, plus an effect resetting `penColorOpen` to `false` when `state.mode !== "pen"`.

## Verification & Mutation Testing

### Browser Tests (`apps/demo/e2e/phone-sheets-visual-task165.test.ts` & `apps/demo/e2e/offline.test.ts`)

- **On `6aafcf1` / `d06ad26` (`friday`, `--retries=0`):**
  - `e2e/phone-sheets-visual-task165.test.ts` (`/tmp/t165-r1-logs/targeted-phone-sheets.log`, `SHA=d06ad26`): `5 passed (12.0s)` (`F4` at `390 × 844`, `F4` at `393 × 659`, `F6`, `F8 & #38` phone with `Thin` focused before `Escape`, `F8` desktop).
  - `e2e/offline.test.ts` (`-c playwright.offline.config.mjs`, `/tmp/t165-r2-logs/targeted-offline.log`, `SHA=6aafcf1`): `5 passed (13.1s)` (including `F7 TASK-165` on Kanban at `1440 × 900` and `F7 TASK-165 phone` at `390 × 844` on Blank board asserting `toHaveCount(1)`, `toHaveText`, and `coversNoCanvas`).
- **On base `42de27f` (`friday`, `--retries=0`):**
  - `e2e/phone-sheets-visual-task165.test.ts` (`/tmp/t165-logs/base_default.log`): `5 failed` (all 5 tests fail).
  - `e2e/offline.test.ts -g "F7 TASK-165"` (`/tmp/t165-logs/base_offline.log`): `1 failed`.
  - `e2e/offline.test.ts -g "F7 TASK-165 phone"` (`/tmp/t165-r2-logs/base_phone_f7.log`, `SHA=42de27f`): `1 failed` at `offline.test.ts:168` (`expect(coversNoCanvas).toBe(true)` failed on assertion — Expected `true`, Received `false` — not by timeout).
- **E2E Mutation Tests on `friday` (`--retries=0`):**
  1. **Mut 1 (`F4`, `2199328`, `/tmp/t165-logs/mut1_f4.log`):** Revert `overflow: "hidden"` / `gridTemplateRows` / `overflowY: "auto"` in `export-dialog.tsx` -> `1 failed` (`phone-sheets-visual-task165.test.ts:53`).
  2. **Mut 2 (`F6`, `2199328`, `/tmp/t165-logs/mut2_f6.log`):** Revert `<PhoneActionButton>` to `<button type="button">` on `Actions` in `phone-toolbar.tsx` -> `1 failed` (`phone-sheets-visual-task165.test.ts:99`).
  3. **Mut 3 (`#38`, `2199328`, `/tmp/t165-logs/mut3_38.log`):** Revert `role="dialog"` to `role="region"` in `phone-toolbar.tsx` -> `1 failed` (`phone-sheets-visual-task165.test.ts:124`).
  4. **Mut 4 (`F7`, `2199328`, `/tmp/t165-logs/mut4_f7.log`):** Remove `[data-blanco-board] .demo-offline-status` from `offline-status.css` -> `1 failed` (`offline.test.ts:140`).
  5. **Mut 5 (`F8`, `2199328`, `/tmp/t165-logs/mut5_f8.log`):** Revert `flex-wrap: nowrap` to `flex-wrap: wrap` and remove `width: max-content` in `chrome-styles.ts` -> `2 failed` (both phone and desktop `F8`, `phone-sheets-visual-task165.test.ts:160`).
  6. **Mut 6 (`#38` focus return, `d06ad26`, `/tmp/t165-r1-logs/mut_r1_focus.log`):** Remove `penStyleButton.current?.focus();` in `phone-toolbar.tsx` -> `1 failed` (`phone-sheets-visual-task165.test.ts:141`: `expect(trigger).toBeFocused()` failed).
  7. **Mut 7 (`#38` Esc handler, `d06ad26`, `/tmp/t165-r1-logs/mut_r1_esc.log`):** Remove the Esc handler body (`setPenColorOpen(false); penStyleButton.current?.focus();`) in `phone-toolbar.tsx` -> `1 failed` (`phone-sheets-visual-task165.test.ts:139`: `expect(dialog).toHaveCount(0)` failed).
  8. **Mut 8 (`F7` phone visually-hidden, `6aafcf1`, `/tmp/t165-r2-logs/mut8_phone_f7.log`):** Restore `display: none;` on `[data-blanco-board][data-blanco-phone] .demo-offline-status` in `offline-status.css` -> `1 failed` (`offline.test.ts:155`: `expect(status).toHaveCount(1)` failed).

### Full Gate on `friday` (`~/prj/t165a`, cleaned up afterward)

- Generated `tools/perf/fixtures/board-39.blanco` (`2150989 bytes 8000 nodes 2000 edges`) via `node tools/perf/generate-board.mjs --preset board --seed 39 --out tools/perf/fixtures/board-39.blanco`.
- **`npm run check`** (`NODE_OPTIONS="--max-old-space-size=8192" VITEST_MAX_WORKERS=3`): `Test Files  196 passed (196)`, `Tests  1792 passed (1792)`. Log: `/tmp/t165-r2-logs/check.log` (`SHA=6aafcf1`).
- **`offline` (`npx playwright test -c playwright.offline.config.mjs --retries=0`):** `6 passed (12.7s)` (0 failed). Log: `/tmp/t165-r2-logs/e2e-offline.log` (`SHA=6aafcf1`).
- **`default` (`npx playwright test --retries=0`):** `605 passed (24.5m)` (0 failed). Log: `/tmp/t165-r2-logs/e2e-default.log` (`SHA=f3034a9`). Not re-run after `f3034a9` because subsequent commits only changed `apps/demo/e2e/offline.test.ts` (offline suite only), `apps/demo/src/offline-status.css`, and `apps/demo/src/offline-status.tsx` (rendered only when `import.meta.env.PROD && "serviceWorker" in navigator`).
- **`shared` (`npx playwright test -c e2e/shared-server.config.mjs --retries=0`):** `37 passed (7.2m)` (0 failed). Log: `/tmp/t165-r2-logs/e2e-shared.log` (`SHA=f3034a9`, same reason).

## Screenshots (`/tmp/t165-shots/`)

Captured before (`42de27f`) and refreshed after (`f3034a9` / `6aafcf1`) on `friday`:

- **Phone (`390 × 844`):** `phone-export.png`, `phone-selection-bar.png` (`f3034a9`), `phone-pen-style.png` (`6aafcf1`)
- **Desktop (`1440 × 900`):** `desktop-kanban.png`, `desktop-pen-style.png`

## Follow-Ups

- Esc while search is active
- Desktop chip placement on the solo host view

## Real-Device Limitation

A **real phone is not verified**; all phone and touch checks were run in headless Chromium with mobile/touch emulation (`390 × 844` and `393 × 659`).

## Coordinator note: F7 removed from this change (2026-12-16)

The coordinator ran WebKit with the iPhone 15 preset (393 × 659) on builds of `1d8be3a` and of the same branch rebased onto `5bb016f`. On both, the phone F7 rule from fix round 2 (`position: absolute` on the visually hidden status inside `.blanco-root`) collapses the phone board root to 48 px tall: the stage measures 393 × 48 and the phone bar sits at y = −24. Once TASK-164 (#42) is present, "Add a sticky" then creates nothing, because the phone workspace measures an empty area. On current `main` the root is 659 px tall and the action works. Hiding the status with an injected `display: none` on the rebased build makes the action work again.

The owner chose to ship TASK-165 without F7. `apps/demo/src/offline-status.css`, `apps/demo/src/offline-status.tsx` and `apps/demo/e2e/offline.test.ts` are restored to `main`. F7 (offline status placement on desktop example views, and keeping it a polite status on the phone without changing the layout) moves to a follow-up that needs a placement decision and a phone layout test.
