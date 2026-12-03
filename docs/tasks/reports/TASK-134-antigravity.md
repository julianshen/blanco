# TASK-134: continuous integration

## Summary

Added [`.github/workflows/ci.yml`](../../../.github/workflows/ci.yml) and documented it in the
Commands area of [`CLAUDE.md`](../../../CLAUDE.md). No package code or `tools/` scripts were
modified.

- **Triggers, concurrency & permissions:** runs on `push` to `main`, `pull_request`, and
  `workflow_dispatch`, cancels superseded runs on the same ref, and uses `permissions: contents: read`
  with no secrets.
- **Pinned actions:** `actions/checkout` (`v7.0.1`), `actions/setup-node` (`v7.2.0`),
  `actions/cache` (`v6.1.0`), and `actions/upload-artifact` (`v7.0.2`), all pinned to full commit
  SHAs with version comments (`node24` runtime; `action.yml` inputs verified unchanged for
  `node-version-file`, `cache`, `path`, `key`, `retention-days`, and `if-no-files-found`).
- **Jobs:**
  - `check`: uses Node from `.nvmrc`, caches npm, runs `npm ci`, then `npm run check` with
    `VITEST_MAX_WORKERS=4`.
  - `browser` (`needs: check`): uses Node from `.nvmrc`, caches npm and `~/.cache/ms-playwright`,
    runs `npm ci`, `npx playwright install --with-deps chromium`, generates
    `tools/perf/fixtures/board-39.blanco` via `tools/perf/generate-board.mjs`, and runs
    `npm run e2e -w apps/demo`, `npm run e2e:shared -w apps/demo`, and
    `npm run e2e:offline -w apps/demo`. Uploads `apps/demo/test-results` and
    `apps/demo/playwright-report` on failure with 7-day retention.
- **Perf suite exclusion:** `tools/perf` is intentionally omitted from CI because it is too slow
  and noisy on shared runners (noted in `.github/workflows/ci.yml`).

## Verification

- `/opt/homebrew/bin/actionlint .github/workflows/ci.yml`: exited 0 with no warnings or errors.
- `npx prettier --check .github/workflows/ci.yml CLAUDE.md`: all matched files use Prettier code
  style.
- Local fresh-clone verification at `HEAD` in `/tmp/blanco-t134-ci` (ports `4173` and `4174` were
  busy locally, so `playwright.config.mjs` used `4179` and `playwright.offline.config.mjs` used
  `4180`; CI itself uses the configured `4173` and `4174`):

| Step | Command                                                                                                 | Result                                                                               |
| ---- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 1    | `npm ci --offline`                                                                                      | Added 593 packages in 3s                                                             |
| 2    | `VITEST_MAX_WORKERS=3 npm run check`                                                                    | `format:check`, `lint`, `typecheck`, and `vitest run` passed (151 files, 1481 tests) |
| 3    | `node tools/perf/generate-board.mjs --preset board --seed 39 --out tools/perf/fixtures/board-39.blanco` | Generated `2112031` bytes (`8000` nodes, `2000` edges)                               |
| 4    | `npm run e2e:offline -w apps/demo` (port `4180`)                                                        | 4 passed (5.4s)                                                                      |
| 5    | `npm run e2e:shared -w apps/demo`                                                                       | 31 passed (2.3m)                                                                     |
| 6    | `npm run e2e -w apps/demo` (port `4179`)                                                                | 257 passed (4.7m)                                                                    |

Note: `npx playwright install --with-deps chromium` was not re-run locally because Chromium is
already installed on this host, and the GitHub Actions workflow itself cannot be run on GitHub
until the owner pushes it.

Patch against `HEAD`: `/tmp/blanco-task134-evidence/task134-v2.patch`.
