# TASK-135: make the first CI run green (TASK-134 follow-up)

The first run of `.github/workflows/ci.yml` (run 47140639319, commit `cd8174e`, ubuntu-latest)
passed the check job and failed the browser job: 254 passed, 3 failed. All three pass on the
coordinator's macOS machine. Failed log: `/tmp/blanco-task135-evidence/ci-run-47140639319-failed.log`.

1. `e2e/org.test.ts:273` "RV35-02: Org paints the hierarchy and its reporting lines": expected
   labels such as "Product director" and "Engineering director", received split words
   ("Product", "management", …). Likely cause: canvas text uses `system-ui, sans-serif`, which
   resolves to a different, wider font on Linux, so labels wrap differently.
2. `e2e/phone-layout-guide.test.ts:81` "R-28 G-31: Pen exits More tools and Done restores Select":
   `toHaveAttribute(..., "true")` element not found.
3. `e2e/start.test.ts:79` "D-04: clear respects an active board's writer lease": expected count 0,
   received 1.

## Work

1. Reproduce on Linux before changing anything: OrbStack (Docker) runs on this machine. Use the
   official Playwright image matching the repo's `@playwright/test` version
   (`mcr.microsoft.com/playwright:v<version>-noble` or the closest published tag), mount a fresh
   clone of HEAD, and run the same steps as CI. Record which of the three fail there.
2. Fix the root cause of each, in the product or the test, never by loosening an assertion or
   adding retries or sleeps:
   - Fonts: canvas text must not depend on the machine's fonts. Prefer drawing canvas text in the
     self-hosted UI font (`font.ui`, Inter plus Noto Sans TC, already bundled in the demo) with
     export using the same family, or make the test assert structure (labels by object) rather
     than wrapped lines. Decide which matches the spec and the guideline (R-29, guideline-v2
     typography) and say why. If the font changes, canvas and SVG/PNG export must still match
     (TASK-128's parity test).
   - Timing: find the real race (missing wait for a state, a lease heartbeat) and wait on the
     observable condition.
3. Run the three tests in the Linux container 5 times in a row and in the full suite once there,
   plus the normal gate on macOS.

Write: only what the fixes need; name every file in the report. Never commit, push, check out,
restore or stash files.

## Report

`docs/tasks/reports/TASK-135-antigravity.md` with the Linux reproduction, the cause of each failure,
the fix, and the runs; and a patch of exactly your changes against HEAD at
`/tmp/blanco-task135-evidence/task135.patch`.
