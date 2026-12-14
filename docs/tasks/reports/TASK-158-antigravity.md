# TASK-158 Report: Link and Size on the Phone Selection Bar (R4-B)

- **Branch:** `task/158` (base `main` `9253867` + brief commit)
- **Tested Code SHA:** `35bf088` (includes `6127e99`, `40ffa91`, `df38771`, `35bf088`)

## Summary of Changes

1. **`packages/react/src/phone-toolbar.tsx`**
   - Added `Size` and `Link` buttons to the primary phone selection bar (`.blanco-phone-selection`) using text content (`Size` and `Link`, short forms of the desktop `Position and size…` and `Link…` labels, not `aria-label`). `Link` renders when `selected?.v === 1 && isLinkableType(selected.type) && !writeReason`.
   - Tapping `Size` opens a `<Dialog>` containing `PoseEditor` directly for the selected node.
   - Kept both `Link…` and `Position and size…` inside the `Actions` sheet (`PhoneMenuSheet` `case "selection"`).
   - Made `Move to frame` conditional on `selected && hasFrames` (`frameTargets(scene.nodes, selected).length > 0`) on both the primary bar (icon button with `aria-label="Move to frame"` and visible `title="Move to frame"` tooltip) and inside the `Actions` sheet. When no frame is available to move to, `Move to frame` is hidden.
2. **`packages/react/src/phone-styles.ts`**
   - Replaced literal `gap: 4px; padding: 4px;` at lines 117–118 with `${String(size.space["1"])}px`.
   - Added `.blanco-phone .blanco-pose-dialog` styling using `@blanco/theme` tokens (`size["target.min"]`, `size.space`, `size["inspector.width"]`, `color["surface.panel"]`, `size.radius.xl`, `shadow.overlay`).
3. **`packages/react/src/phone.test.tsx`**
   - Added unit test `B10 TASK-158: Link and Size are on the phone selection bar and Move to frame hides without frames`:
     - Verifies `Size` and `Link` are on the bar and `Move to frame` is absent when no frames exist.
     - Verifies `Size` opens `Position and size` directly.
     - **Scope note:** This unit test does **not** cover `Move to frame` when a frame is present on the board; the with-frame case is covered by `apps/demo/e2e/phone-selection-bar-task158.test.ts` and existing phone E2E tests.
4. **`apps/demo/e2e/phone-selection-bar-task158.test.ts`**
   - Added `390 × 844` touch Playwright test verifying sticky (no frames: `Link` + `Size` visible, `Move to frame` hidden), `Link` URL save, `Size` width edit (`240`), shape + frame (`Move to frame` visible with `title="Move to frame"`), line/connector, every button `>= 44 × 44`, right edge inside bar, disjoint from `Fit` button, `>= 4 px` gaps, total bar width `<= 390 px`, and screenshots.
5. **`apps/demo/e2e/shapes-links-task152.test.ts:347`**
   - **Why updated:** The existing phone link test created a single sticky on a blank board (no frames) and previously asserted `Move to frame` was visible (disabled) on the bar. Per TASK-158 requirement 2, `Move to frame` is now hidden when the board has no frame to move to; updated line 347 to assert `Link` is visible and `Move to frame` has count `0`.

## Verification & Mutation Testing

### Unit Mutation Test (`packages/react/src/phone.test.tsx`)

- Temporarily removed `hasFrames` from `{selected && hasFrames && (` in `PhoneDock`: `npx vitest run packages/react/src/phone.test.tsx` failed on `B10 TASK-158` (`expected <button ...> to be null`, exit `1`). Restored `phone-toolbar.tsx` and re-ran: `7 passed (7)`.

### E2E Mutation Tests on `friday` (`35bf088`, `e2e/phone-selection-bar-task158.test.ts --retries=0`)

1. **Mutation 1 — Drop `hasFrames` on the bar (`{selected && hasFrames && (` -> `{selected && (`):**
   - Log: `/tmp/t158-logs/mut1.log` (`SHA=35bf088 (mut1: drop hasFrames)`)
   - Failing output:
     ```text
     - Expect "toHaveCount" getByRole('toolbar', { name: 'Object actions' }).getByRole('button', { name: 'Move to frame' }) with timeout 5000ms
     - waiting for getByRole('toolbar', { name: 'Object actions' }).getByRole('button', { name: 'Move to frame' })
       14 × locator resolved to 1 element
          - unexpected value "1"
     at /home/julianshen/prj/t158a/apps/demo/e2e/phone-selection-bar-task158.test.ts:69:68
     ```
2. **Mutation 2 — Make `Size` open `Details` sheet (`setPoseOpen(true);` -> `phone.details(selected.id);`):**
   - Log: `/tmp/t158-logs/mut2.log` (`SHA=35bf088 (mut2: Size opens Details)`)
   - Failing output:
     ```text
     - Expect "toBeVisible" getByRole('heading', { name: 'Position and size' }) with timeout 5000ms
     - waiting for getByRole('heading', { name: 'Position and size' })
     at /home/julianshen/prj/t158a/apps/demo/e2e/phone-selection-bar-task158.test.ts:90:74
     ```
3. **Mutation 3 — Set bar gap to `0px` (`gap: ${String(size.space["1"])}px;` -> `gap: 0px;`):**
   - Log: `/tmp/t158-logs/mut3.log` (`SHA=35bf088 (mut3: bar gap 0px)`)
   - Failing output:
     ```text
     Error: expect(received).toBeGreaterThanOrEqual(expected)
     Expected: >= 82.75
     Received:    78.75
     at assertBarFitsAndTargets (/home/julianshen/prj/t158a/apps/demo/e2e/phone-selection-bar-task158.test.ts:42:25)
     ```

### Full Gate on `friday` (`35bf088` in `~/prj/t158a`, cleaned up afterward)

- Generated `tools/perf/fixtures/board-39.blanco` (`2150989 bytes 8000 nodes 2000 edges`) via `node tools/perf/generate-board.mjs --preset board --seed 39 --out tools/perf/fixtures/board-39.blanco`.
- **`npm run check`** (`NODE_OPTIONS="--max-old-space-size=8192" VITEST_MAX_WORKERS=3`): `Test Files  194 passed (194)`, `Tests  1773 passed (1773)`. Log: `/tmp/t158-logs/check.log` (`SHA=35bf088`).
- **`default` (`npx playwright test --retries=0`):** `566 passed (26.3m)` (0 failed). Log: `/tmp/t158-logs/default.log` (`SHA=35bf088`).
- **`shared` (`npx playwright test -c e2e/shared-server.config.mjs --retries=0`):** `36 passed (8.2m)` (0 failed). Log: `/tmp/t158-logs/shared.log` (`SHA=35bf088`).
- **`offline` (`npx playwright test -c playwright.offline.config.mjs --retries=0`):** `4 passed (12.7s)` (0 failed). Log: `/tmp/t158-logs/offline.log` (`SHA=35bf088`).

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
