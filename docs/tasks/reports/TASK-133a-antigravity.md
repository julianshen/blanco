# TASK-133a: motion tokens, reduced motion, and presence polish (§6, §3.6, §9.1)

Rebased onto **TASK-132 + CI flake fix** (`fecbe18`), preserving all TASK-132 tooltip, menu, and
form-control rules alongside the §6 motion and `@media (prefers-reduced-motion: reduce)` rules.

## Baseline reproduction (`1d5e412`)

Added real-input browser tests in `apps/demo/e2e/motion-presence-task133a.test.ts` and ran them on
`1d5e412` on Linux (`friday`, ports `4293`/`4294`, no `--retries`):

- **Motion & reduced motion (§6, Q-06):** Computed `transitionDuration` on `.blanco-ui-button`
  was `"0s"` instead of `"0.12s"` (`motion.fast`), and camera jumps snapped without the `280 ms`
  (`motion.camera`) glide.
- **Presence palette & clamping (§9.1, §3.6):** Remote member `Alice` in `Bob view` used
  `rgb(102, 80, 199)` (`presence.1`) instead of `rgb(22, 116, 101)` (`presence.2`).

## Changes

1. **Motion tokens & reduced motion (`packages/react/src/ui/styles.ts`, `packages/konva/src/stage.ts`):**
   - Applied `motion.fast` (`120 ms`) / `motion["easing.standard"]` to `.blanco-ui-button`
     (`background-color`, `color`, `box-shadow`), `motion.fast` / `motion["easing.enter"]` (and
     `80 ms` / `motion["easing.exit"]` on `[data-state="closed"]`) to `.blanco-ui-tooltip` and
     `.blanco-ui-menu`, and `motion.standard` (`200 ms`) / `motion["easing.standard"]` to
     `.blanco-ui-dialog`.
   - Added `@media (prefers-reduced-motion: reduce)` in `ui/styles.ts` setting `transition-duration`
     and `animation-duration` to `0ms` across `[data-blanco-board]`, while JS toast hold timers
     (`motion.toastHold`, `motion.toastHoldAction`) and presence idle timers keep their durations.
   - Added a `motion.camera` (`280 ms`) `cubic-bezier(0.2, 0, 0, 1)` camera-jump glide in
     `packages/konva/src/stage.ts` for programmatic camera changes (`Fit`, `Zoom in/out`, section/search
     jumps, `Follow`), keeping interactive wheel zoom/pan, pointer drag, initial render, and
     `prefers-reduced-motion: reduce` at `0 ms`. Selection outlines, handles, and hover remain
     unanimated.
2. **Presence palette, clamping & stacking (`packages/react/src/presence.ts`, `packages/react/src/presence-ui.tsx`, `packages/konva/src/presence-overlay.ts`):**
   - Updated `palette` in `packages/react/src/presence.ts` to start remote members at
     `presence.2` (`presence.2..presence.6`, reserving `presence.1` for the 6th+ member, §9.1).
   - Updated `packages/react/src/presence-ui.tsx` avatar text token to `color["text.onPrimary"]`
     and styled the `+N` overflow count (`data-blanco-presence-overflow`).
   - Updated `drawPresence` in `packages/konva/src/presence-overlay.ts` (and passed `viewport` from
     `stage.ts`) to draw 18 px cursors with `1.5` px white edge, `1` px `selection.halo` + `1.5` px
     `presence.n` remote selection outlines, clamp cursor/selection chips `8` px (`size.space["2"]`)
     inside viewport edges, stack colliding chips in roster order, and collapse overflow past 3
     colliding chips (or viewport height) into a `+N` count chip.
   - Added unit tests in `packages/konva/src/presence-overlay.test.ts` and updated
     `packages/konva/src/stage-cache.test.ts` for the two-rect halo+stroke remote selection outline.

## Mutation testing

All 5 targeted mutations were killed by `apps/demo/e2e/motion-presence-task133a.test.ts` on `friday`:

- **Reduced motion CSS (`packages/react/src/ui/styles.ts`):** Disabling `@media (prefers-reduced-motion: reduce)` → killed (`MUT_EXIT=1`).
- **Toast hold under reduced motion (`packages/react/src/notify.tsx`):** Shortening `motion.toastHold` to `400` ms when `prefers-reduced-motion: reduce` matches → killed by `page.clock.runFor(motion.toastHold - 1)` assertion (`MUT_EXIT=1`).
- **Camera jump glide (`packages/konva/src/stage.ts`):** Changing `duration: motion.camera` to `duration: 0` → killed (`MUT_EXIT=1`).
- **Presence palette order (`packages/react/src/presence.ts`):** Starting `palette` at `"presence.1"` → killed (`MUT_EXIT=1`).
- **Presence chip clamping (`packages/konva/src/presence-overlay.ts`):** Making `clampCoord` return `value` unclamped → killed (`MUT_EXIT=1`).

## Verification (on `fecbe18` / `b78f7fc`, on Linux `friday` in `~/prj/blanco-t143`, ports `4293`/`4294`, no `--retries`)

Browser runs and the full gate were executed on Linux (`friday`) because macOS Chromium could not
launch (`MachPortRendezvousServer` error 141).

| Check                                                                   | Result                                                                                                                                                                         |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npx playwright test ... motion-presence-task133a.test.ts` on `1d5e412` | `2 failed` (baseline red)                                                                                                                                                      |
| `npx playwright test ... motion-presence-task133a.test.ts` (`fecbe18`)  | `2 passed (6.1s)` (with `page.clock` `motion.toastHold` check)                                                                                                                 |
| `npm run format:check` & `npm run lint` (`fecbe18`)                     | Passed (`0` warnings)                                                                                                                                                          |
| 5 mutation checks (`t133a-mutations.log`, `t133a-clock-mut.log`)        | All 5 killed (`exit 1`)                                                                                                                                                        |
| `VITEST_MAX_WORKERS=2 npm run check` (on `b78f7fc`)                     | Passed (`format:check`, `lint` 0 warnings, `typecheck`, `158` files / `1525` tests; 3-worker run hit PGlite 10s hook timeout on `B-01`/`OC-04`, passed 1525/1525 at 2 workers) |
| `npm run e2e -w apps/demo` (on `b78f7fc`)                               | `383 passed (15.5m)`                                                                                                                                                           |
| `npm run e2e:shared -w apps/demo` (on `b78f7fc`)                        | `31 passed (6.0m)`                                                                                                                                                             |
| `npm run e2e:offline -w apps/demo` (on `b78f7fc`)                       | `4 passed (12.2s)`                                                                                                                                                             |

Evidence, screenshots (`before-presence-{1440,390}.png`, `after-presence-{1440,390}.png`), and logs
are in `/tmp/blanco-task133a-evidence/`.
Patch against `fecbe18`: `/tmp/blanco-task133a-evidence/task133a.patch`.
