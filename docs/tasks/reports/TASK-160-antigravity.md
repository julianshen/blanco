# TASK-160 Report: Phone Target Sizes, Pen Tap Dot, and Plain HTTP (R4-D)

- **Branch:** `task/160` (base `main` `9253867` + brief commit, merged with `origin/main` `bd72db5` at `3579b37`)
- **Tested Code SHA:** `0222033`

## Summary of Changes

1. **Phone Export dialog target sizes (`apps/demo/src/export-dialog.tsx`)**
   - Added `style={{ minWidth: size["target.min"], minHeight: size["target.min"] }}` to segmented buttons in `Segments` (including `0.5×`, `1×`, `2×`) and `Choose section` buttons so every button in the Export dialog is at least `44 × 44` at `390 × 844`.
   - Desktop Export dialog (`1440 × 900`) remains clean with no layout wrapping or overflow (before/after screenshots inspected).
2. **Dismissing desktop Pen popover leaves no dot (`packages/react/src/board.tsx`)**
   - Limited the `pointerdown` capture guard to desktop (`!phoneLayout`) so phone `Pen style` never swallows canvas drawing or two-finger pinch/pan.
   - Replaced English `aria-label` matching with structural detection (`board?.querySelector(".blanco-dock .blanco-pen-panel")`), compatible with both `main` and TASK-159.
   - `window` capture `detectPenPopover` runs before `PenPanel`'s `document` capture outside-click handler, and stage `element` capture `stopForPenPopover` (registered before `createStage`) calls `event.stopImmediatePropagation()` when dismissing the popover.
   - Did not touch `pen-panel.tsx` or `phone-toolbar.tsx`.
3. **Plain HTTP UUID v4 fallback (`packages/model/src/id.ts` + call sites)**
   - Added `newId()` in `packages/model/src/id.ts` (exported from `@blanco/model`), using `crypto.randomUUID()` when available and falling back to `crypto.getRandomValues()` with RFC 4122 version 4 (`0x40`) and variant (`0x80`) bits. Removed the `Math.random` fallback; throws an `Error` if neither `randomUUID` nor `getRandomValues` is available.
   - Replaced all browser `crypto.randomUUID()` calls with `newId()` in: `packages/react/src/board-provider.tsx` (and updated `packages/react/src/contracts.ts` doc comment), `apps/demo/src/index.tsx` (3 sites), `apps/demo/src/board-catalog.ts`, `apps/demo/src/shared-comments.tsx`, `apps/demo/src/shared-versions.tsx` (2 sites), `apps/demo/src/shared-board.tsx`, `apps/demo/src/shared-share.tsx` (3 sites), `apps/demo/src/shared-identity.tsx`, and `apps/demo/src/shared-server-api.ts`.
   - Updated `apps/demo/src/start-page.tsx:234` and `apps/demo/src/index.tsx:493, 556, 693` so raw `error.message` never reaches the user; plain-language messages are shown instead.

## Verification & Mutation Testing

### Unit Tests (`packages/model/src/id.test.ts`)

- Verifies `newId()` produces valid RFC 4122 v4 UUIDs when `crypto.randomUUID` is missing, produces `10,000` unique UUIDs without duplicates, delegates to `crypto.randomUUID` when present, and throws when neither `randomUUID` nor `getRandomValues` is available (`4 passed`).

### Browser Tests (`apps/demo/e2e/small-fixes-task160.test.ts`)

- **On `0222033` (`friday`, `--retries=0`, `/tmp/t160-logs/targeted2.log`):** `5 passed (13.6s)`:
  1. `B21` phone export targets (`390 × 844`, including `Choose section` with 2 sections): all buttons `>= 44 × 44`.
  2. `B16` phone `Pen style` open (`390 × 844`, touch): canvas tap draws 1 `core.freehand` dot and two-finger pinch zooms `1.5×`.
  3. `B16` desktop Pen popover dismiss (structural `.blanco-dock .blanco-pen-panel` selector): leaves `0` nodes.
  4. `B16` desktop deliberate tap with Pen popover closed: draws 1 `core.freehand` dot.
  5. `P0` plain HTTP (`crypto.randomUUID` removed via `addInitScript`): `Blank board` creates a board with `Saved locally` and `0` alerts.
- **On base `9253867` (`friday`, `--retries=0`, `/tmp/t160-logs/base.log`):** `B21`, `B16` dismiss, and `P0` failed (`3 failed`).
- **E2E Mutation Tests on `friday` (`--retries=0`):**
  1. Remove `minWidth`/`minHeight` from `export-dialog.tsx`: `0222033` (`/tmp/t160-logs/mut1_0222033.log`): `1 failed` (`small-fixes-task160.test.ts:43`); round 1 `bcc68ae` (`/tmp/t160-logs/mut1.log`): `1 failed` (`small-fixes-task160.test.ts:27`).
  2. Remove `event.stopImmediatePropagation()` from `board.tsx`: `0222033` (`/tmp/t160-logs/mut2_0222033.log`): `1 failed` (`small-fixes-task160.test.ts:132`); round 1 `bcc68ae` (`/tmp/t160-logs/mut2.log`): `1 failed` (`small-fixes-task160.test.ts:57`).
  3. Guard always swallows (`if (!dismissingPenPopover) return;` removed, `0222033`, `/tmp/t160-logs/mut_swallow.log`): `1 failed` on `deliberate tap with Pen popover closed draws a dot` (`small-fixes-task160.test.ts:156`).
  4. Remove `!phoneLayout` gate from `board.tsx` (`0222033`, `/tmp/t160-logs/mut_phone_gate_0222033.log`): `1 passed (5.0s)` on `At 390x844 opening Pen style...` (because `.blanco-dock .blanco-pen-panel` does not match `.blanco-phone-bar .blanco-pen-panel`).
  5. Restore `crypto.randomUUID()` in `apps/demo/src/index.tsx` (round 1 `bcc68ae`, `/tmp/t160-logs/mut3.log`): `1 failed` (`small-fixes-task160.test.ts:80`).

### Full Gate on `friday` (`0222033`, merged with `origin/main` `bd72db5`, in `~/prj/t160a`, cleaned up afterward)

- Generated `tools/perf/fixtures/board-39.blanco` (`2150989 bytes 8000 nodes 2000 edges`) via `node tools/perf/generate-board.mjs --preset board --seed 39 --out tools/perf/fixtures/board-39.blanco`.
- **`npm run check`** (`NODE_OPTIONS="--max-old-space-size=8192" VITEST_MAX_WORKERS=3`): `Test Files  196 passed (196)`, `Tests  1782 passed (1782)`. Log: `/tmp/t160-logs/check2.log` (`SHA=0222033`).
- **`default` (`npx playwright test --retries=0`):** `574 passed (28.0m)` (0 failed). Log: `/tmp/t160-logs/default2.log` (`SHA=0222033`).
- **`shared` (`npx playwright test -c e2e/shared-server.config.mjs --retries=0`):** `36 passed (8.3m)` (0 failed). Log: `/tmp/t160-logs/shared2.log` (`SHA=0222033`).
- **`offline` (`npx playwright test -c playwright.offline.config.mjs --retries=0`):** `4 passed (14.0s)` (0 failed). Log: `/tmp/t160-logs/offline2.log` (`SHA=0222033`).

## Screenshots (`/tmp/t160-shots/`)

- **Phone (`390 × 844`):** `before/export-dialog-phone.png` (`9253867`), `after/export-dialog-phone.png` (`bcc68ae`).
- **Desktop (`1440 × 900`):** `before/export-dialog-desktop.png` (`9253867`), `after/export-dialog-desktop.png` (`0222033`).

## Real-Device Limitation

The **iPhone over plain http is not verified until the owner retries it**; all plain-HTTP and phone tests were run in headless Chromium with `addInitScript` (`crypto.randomUUID` removed) and `390 × 844` touch emulation.
