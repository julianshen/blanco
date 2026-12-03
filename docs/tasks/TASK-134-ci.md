# TASK-134: continuous integration (production readiness: release engineering)

The production-readiness review scored release engineering 2/10: the repo has no CI, and every
commit so far passed only because the coordinator ran the gate by hand on a clean copy. Add CI
that runs the same gate on every push and pull request.

The gate (run from the repo root; Node version from `.nvmrc`, currently 26):

1. `npm ci`
2. `npm run check` (format, lint, typecheck, unit tests; `VITEST_MAX_WORKERS` may be raised in CI)
3. `npx playwright install --with-deps chromium`
4. `npm run e2e -w apps/demo`
5. `npm run e2e:shared -w apps/demo`
6. `npm run e2e:offline -w apps/demo`

Some default-suite cases need the generated perf fixture `tools/perf/fixtures/board-39.blanco`
(it is ignored by git). Find how it is generated (`tools/perf/generate-board.mjs` or similar) and
generate it in CI before the browser suites; do not commit generated fixtures.

## Work

1. `.github/workflows/ci.yml`: triggers on push to `main`, pull requests, and manual dispatch;
   `concurrency` that cancels superseded runs on the same ref; least-privilege `permissions`
   (`contents: read`). Pin every third-party action to a full commit SHA with a version comment.
   Cache npm with `actions/setup-node` and the Playwright browser download.
2. Two jobs: `check` (steps 1–2) and `browser` (steps 1, 3–6, needs `check`). On failure, upload
   the Playwright `test-results` and HTML reports as artifacts (retention 7 days).
3. Do not run the perf configuration in CI (too slow and noisy on shared runners); say so in a
   comment and in the report. Do not add secrets.
4. Add a short "Continuous integration" section to `CLAUDE.md`'s Commands area naming the
   workflow and stating that CI runs the same gate as `npm run check` plus the three browser
   suites. Keep the existing text.

Write: `.github/workflows/ci.yml`, `CLAUDE.md` (that section only), and a script under `tools/`
only if fixture generation needs one. Do not touch package code. Never check out, restore or
stash any file, never commit, never push.

## Verification

- `actionlint` (installed at `/opt/homebrew/bin/actionlint`) passes on the workflow.
- Prove locally that the exact step commands work from a fresh clone: clone the repo at HEAD
  into a temporary directory, run the steps in order (use other ports for the default and
  offline suites if 4173 and 4174 are busy, and say so; CI itself uses the configured ports),
  including the fixture generation, and record the result of each.
- State plainly that the workflow itself cannot be run until the owner pushes it.

## Report

`docs/tasks/reports/TASK-134-antigravity.md` with the actionlint output and each step's local
result, and a patch of exactly your changes against HEAD at
`/tmp/blanco-task134-evidence/task134.patch`.
