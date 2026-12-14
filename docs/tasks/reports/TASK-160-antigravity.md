# TASK-160 Report: Phone Target Sizes, Pen Tap Dot, and Plain HTTP (R4-D)

- **Branch:** `task/160` (base `main` `9253867` + brief commit)
- **Tested Code SHA:** `bcc68ae` (`eb307da`, `080c614`, `01f694e`, `5625719`, `de1d283`, `4b28da0`, `bcc68ae`)

## Summary of Changes

1. **Phone Export dialog target sizes (`apps/demo/src/export-dialog.tsx`)**
   - Added `style={{ minWidth: size["target.min"], minHeight: size["target.min"] }}` to segmented buttons in `Segments` (including `0.5×`, `1×`, `2×`) and `Choose section` buttons so every button in the Export dialog is at least `44 × 44` at `390 × 844`.
2. **Dismissing Pen settings leaves no dot (`packages/react/src/board.tsx`)**
   - In the stage `useEffect`, registered a `window` capture `pointerdown` listener (`detectPenPopover`, running before `PenPanel`'s `document` capture listener closes the popover) and a stage `element` capture `pointerdown` listener (`stopForPenPopover`, registered before `createStage` with `event.stopImmediatePropagation()`).
   - When `[aria-label="Pen settings"][aria-expanded="true"]` or `[aria-label="Pen style"][aria-expanded="true"]` is open on the board and the pointer-down targets the stage, `PenPanel` still receives the `document` capture event and closes, while Konva's stage `pointerdown` does not start a stroke. Subsequent deliberate taps on the canvas with the popover closed draw a dot normally.
   - Did not touch `pen-panel.tsx` or `phone-toolbar.tsx`.
3. **Plain HTTP UUID v4 fallback (`packages/model/src/id.ts` + call sites)**
   - Added `newId()` in `packages/model/src/id.ts` (exported from `@blanco/model`), using `crypto.randomUUID()` when available and falling back to `crypto.getRandomValues()` with RFC 4122 version 4 (`0x40`) and variant (`0x80`) bits.
   - Replaced all browser `crypto.randomUUID()` calls with `newId()` in: `packages/react/src/board-provider.tsx` (and updated `packages/react/src/contracts.ts` doc comment), `apps/demo/src/index.tsx` (3 sites), `apps/demo/src/board-catalog.ts`, `apps/demo/src/shared-comments.tsx`, `apps/demo/src/shared-versions.tsx` (2 sites), `apps/demo/src/shared-board.tsx`, `apps/demo/src/shared-share.tsx` (3 sites), `apps/demo/src/shared-identity.tsx`, and `apps/demo/src/shared-server-api.ts`.
   - Updated `apps/demo/src/start-page.tsx:234` `.catch(...)` so raw exception text never reaches the user; board creation failures show the plain-language message `"Could not open this board."`.

## Verification & Mutation Testing

### Unit Tests (`packages/model/src/id.test.ts`)

- Verifies `newId()` produces valid RFC 4122 v4 UUIDs when `crypto.randomUUID` is missing, produces `10,000` unique UUIDs without duplicates, and delegates to `crypto.randomUUID` when present (`3 passed`).

### Browser Tests (`apps/demo/e2e/small-fixes-task160.test.ts`)

- **On `bcc68ae` (`friday`, `--retries=0`):** `3 passed (8.5s)` (`/tmp/t160-logs/targeted.log`).
- **On base `9253867` (`friday`, `--retries=0`):** `3 failed` (`/tmp/t160-logs/base.log`) — all three tests (`B21`, `B16`, `P0`) fail before the fixes.
- **E2E Mutation Tests on `friday` (`bcc68ae`, `--retries=0`):**
  1. **Mutation 1 — Remove `minWidth`/`minHeight` from `export-dialog.tsx` (`mut1.log`):** `1 failed` at `expect(box!.width).toBeGreaterThanOrEqual(44)` (`small-fixes-task160.test.ts:27`).
  2. **Mutation 2 — Remove `event.stopImmediatePropagation()` from `board.tsx` (`mut2.log`):** `1 failed` at `expect(afterDismiss).toBe(0)` (`small-fixes-task160.test.ts:57`).
  3. **Mutation 3 — Restore `crypto.randomUUID()` in `apps/demo/src/index.tsx` (`mut3.log`):** `1 failed` at `await expect(saveState(page)).toHaveText("Saved locally")` (`small-fixes-task160.test.ts:80`).

### Full Gate on `friday` (`bcc68ae` in `~/prj/t160a`, cleaned up afterward)

- Generated `tools/perf/fixtures/board-39.blanco` (`2150989 bytes 8000 nodes 2000 edges`) via `node tools/perf/generate-board.mjs --preset board --seed 39 --out tools/perf/fixtures/board-39.blanco`.
- **`npm run check`** (`NODE_OPTIONS="--max-old-space-size=8192" VITEST_MAX_WORKERS=3`): `Test Files  195 passed (195)`, `Tests  1775 passed (1775)`. Log: `/tmp/t160-logs/check.log` (`SHA=bcc68ae`).
- **`default` (`npx playwright test --retries=0`):** `568 passed (25.6m)` (0 failed). Log: `/tmp/t160-logs/default.log` (`SHA=bcc68ae`).
- **`shared` (`npx playwright test -c e2e/shared-server.config.mjs --retries=0`):** `36 passed (7.9m)` (0 failed). Log: `/tmp/t160-logs/shared.log` (`SHA=bcc68ae`).
- **`offline` (`npx playwright test -c playwright.offline.config.mjs --retries=0`):** `4 passed (13.8s)` (0 failed). Log: `/tmp/t160-logs/offline.log` (`SHA=bcc68ae`).

## Phone Screenshots (`390 × 844`)

Captured on `friday` (saved locally under `/tmp/t160-shots/`):

- **Before (`9253867`):** `/tmp/t160-shots/before/export-dialog-phone.png`
- **After (`bcc68ae`):** `/tmp/t160-shots/after/export-dialog-phone.png`

## Real-Device Limitation

The **iPhone over plain http is not verified until the owner retries it**; all plain-HTTP and phone tests were run in headless Chromium with `addInitScript` (`crypto.randomUUID` removed) and `390 × 844` touch emulation.
