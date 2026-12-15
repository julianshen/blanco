# TASK-163 · Phone quick-add placement

Phone quick-add now searches only the part of the visible workspace on the button's named side. The entire target clears the object's edge and its centre stays along that edge. The existing placement search can slide the target past a corner handle, link or another button. If it cannot fit, that direction is hidden. The workspace retains its usual outer inset. A target can sit flush with the object when space is tight.

Product code changed only in `packages/react/src/quick-add.tsx`. Desktop still uses its three-quarter edge position. The browser coverage lives in `apps/demo/e2e/direct-touch-task162.test.ts`, alongside the phone drag, resize and clearance cases it extends.

## Reproduction

Chromium touch input moved a sticky, then resized its southeast corner to (332, 518). On base `42de27f`, the 390 × 844 test measured a side dot's centre at y = 570, below the sticky's bottom edge at 518. At the original 393 × 659 review size, a dot crossed its named edge by 74 CSS pixels. Both edge cases failed. The four centred tap cases passed on base and establish the creation behaviour to preserve.

On the fix, the 44 × 44 right target fits at x = 332. Widening the same sticky to x = 363 leaves only 27 pixels on the 390-pixel screen, so the right target disappears. In the centre, all four buttons retain their target size and tapping each places a second sticky beyond the corresponding edge. Previous viewport and toolbar clearance assertions still cover each visible target. Their old four-button counts at obstructed edges now reflect the available sides.

Real-phone touch is **not verified**. The browser runs used emulated touch on Linux Chromium.

## Verification

Evidence is in `/tmp/blanco-task163-evidence/` on the Mac and on friday. Compare `before-844.png` and `after-844.png` for the requested 390 × 844 capture. The 393 × 659 pair is `before-659.png` and `after-659.png`. The screenshots show the same selected sticky at (115, 283)–(332, 518). On the shorter screen the lower dot disappears because the selection bar occupies its side.

The isolated mutations ran on `179798ae06d67a74a16b47eaa9ae62c862da7336`. Passing the whole workspace to the placement search made both edge cases fail (`mutation.log`). Reversing the direction passed to the creation command made all four tap cases fail on the new sticky's position (`mutation-tap.log`). The focused run passed all nine cases (`focused.log`).

On 2026-12-16 the full gate passed at `179798a`. `npm run check` passed 1,792 tests across 196 files. With `--retries=0`, Playwright passed all 606 default, 37 shared and 4 offline cases. The seed-39 fixture was generated before the suites, and its 10,000-object test passed. Each gate log starts with the full code SHA.
