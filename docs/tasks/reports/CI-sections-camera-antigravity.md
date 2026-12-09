# CI Fix Report: `sections.test.ts:108` (`frame(..., true)` timeout)

Base: `5c3d89e`. Branch: `task/ci-sections`.

## Root Cause

When focusing a section or item from the Board outline (`packages/react/src/board-sections.tsx`), `SectionsOverlay` renders the floating `"Back to outline"` chip via `useClearChipPlacement` (`packages/react/src/floating-placement.ts`) and reframes the camera via `frameWorkspace` whenever `focused` or `focusedStyle` changes, capped at `reframes.current < 4`.

Because `placeClearChip` places the chip adjacent to the focused target and `workspace(..., true)` (`navigationWorkspace`) excludes from the chip to the nearest viewport edge, a target in the middle of the board can trigger a 2-cycle oscillation:

1. `frameWorkspace` centers the target in the current workspace.
2. `useClearChipPlacement`'s `subscribeView` (`settleTimer`, 80 ms) moves the chip to the opposite half of the target.
3. `frameWorkspace` reframes for the new `focusedStyle` until `reframes.current` reaches `4`.
4. After the 4th reframe, `subscribeView` scheduled one more `measure()` that moved the chip a 5th time, while `board-sections.tsx` skipped the 5th reframe (`reframes.current >= 4`), leaving the camera (`centerY = 265`) and `navigationWorkspace` (`centerY = 499`) permanently out of sync.

## Fix

- **`packages/react/src/floating-placement.ts`**: Added an optional `canReposition?: () => boolean` guard to `useClearChipPlacement` so `observePlacement`, `session.subscribe`, and `subscribeView` stop repositioning the chip once the caller's reframe budget is exhausted.
- **`packages/react/src/board-sections.tsx`**: Passed `() => reframes.current < 4` to `useClearChipPlacement` so the chip never moves without a corresponding `frameWorkspace` reframe.
- **`packages/react/src/floating-placement.test.ts`**: Added a unit test verifying `useClearChipPlacement` ignores camera updates once `canReposition` returns `false`.

## Verification

- **Before fix (`5c3d89e`)**:
  - `e2e/sections.test.ts` (`--repeat-each=10 --workers=2`, `taskset -c 0,1`): `30 passed (1.8m)` (4× CDP CPU throttling: `30 passed (1.9m)`; 8× CDP CPU throttling: `28 passed, 2 failed` due to `axe` 30s timeout).
  - `sections-diag` (same test with `POLL` logging inside `frame()`): reproduced the exact CI failure (`area.centerY: 499` vs `camera` framed at `265`, `1 failed` out of `1`).
- **After fix (`1ae8581`)**:
  - `e2e/sections.test.ts` (`--repeat-each=10 --workers=2`, `taskset -c 0,1`): `30 passed (1.8m)` (`10/10` runs of `sections.test.ts:108`, `0` failures).
  - `sections-diag` (`--repeat-each=5 --workers=2`): `15 passed (37.3s)` (`0` failures).
