# CI colour flake: `polish-colour.test.ts:159` (`R-29: custom recent belongs to its board after reopening`)

## Root cause & reproduction (`a040aa7`)

- **Reproduced on `origin/main` (`a040aa7`):** Running `apps/demo/e2e/polish-colour.test.ts` with
  `--repeat-each=50 --workers=8 --retries=0` on `friday` (ports `4293`/`4294`) produced **8 failures
  out of 50** on `R-29: custom recent belongs to its board after reopening` (`292 passed, 8 failed`),
  matching CI run `47755188915`:
  - 7 runs timed out at `openPalette` (`fill(page).click()`) because `Selection style` never appeared.
  - 1 run (`repeat35`) resolved `Fill` and then failed with `element was detached from the DOM`.
- **Cause:** After `page.goto(first)`, `Saved locally` becomes visible before `BoardCamera.initialize()`
  (`apps/demo/src/board-camera.tsx`, scheduled via `requestAnimationFrame` / `ResizeObserver`) and
  `createStage` (`renderCache.index` and initial `shapes` canvas paint) finish settling. Clicking
  hardcoded coordinates `(150, 242)` immediately after `Saved locally` raced camera restore and
  initial stage render. The phone path in `openPalette` (`apps/demo/e2e/polish-colour.test.ts:51`)
  used the same hardcoded `(150, 242)` tap.

## Fix (`apps/demo/e2e/polish-colour.test.ts`)

- Added `stickyCenter(page)` and `settledStickyCenter(page)` to poll until the sticky is painted on
  the Konva `shapes` canvas at its camera-projected center (`alpha > 200`) and that projected
  position is equal on two consecutive reads one animation frame apart (confirming `BoardCamera` and
  `createStage` have settled).
- Replaced both hardcoded `(150, 242)` calls (`openPalette` phone tap and the reopen click in
  `R-29: custom recent belongs to its board after reopening`) with `Whiteboard` locator `.tap()` /
  `.click()` at `{ position: pt }`.

## Verification (on `friday`, ports `4293`/`4294`, no `--retries`)

- **Before fix (`a040aa7`):** `polish-colour.test.ts --repeat-each=50 --workers=8 --retries=0` → `292 passed, 8 failed` (all 8 in `R-29: custom recent belongs to its board after reopening`).
- **After fix:** `polish-colour.test.ts --repeat-each=50 --workers=8 --retries=0` → `300 passed (3.4m)` (`50/50` on every test).
- **`npm run format:check`, `npm run lint`, `npm run typecheck -w apps/demo`:** Passed (`0` warnings).
