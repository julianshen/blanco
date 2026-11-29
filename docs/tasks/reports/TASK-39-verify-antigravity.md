# TASK-39 Local Performance Baselines Verification

## Verdict

**Pass.** The deterministic `.blanco` generator, CDP throttling, editable/selection probes, statistical calculations in `tools/perf/helpers.ts`, and reported measurements in `docs/tasks/reports/TASK-39-opencode.md` are all verified. All four Playwright perf tests ran and passed on port `4273`, and typecheck, ESLint, and Prettier checks on `tools/perf/` exited 0 without mutating repository files.

## Done-check output

| Command                                                               | Observed output                                                                                                                                           |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `node tools/perf/generate-board.mjs --preset board --seed 39` (twice) | Identical SHA-256 `e854c7b4276ee7b83934f24d3aff30faccb6e4ad2570822051be389b363cee1e`, `2,112,031` bytes, `8,000` nodes + `2,000` edges (`10,000` objects) |
| `node tools/perf/generate-board.mjs --preset open --seed 39`          | SHA-256 `dcebd9d7a1c21c6bb2bdc9f3523296274677a645b458fa0a09492ef68bdb98c5`, `2,036,708` bytes (`~1.94 MiB`), `200` `core.text` nodes                      |
| `npx tsc --noEmit -p tools/perf/tsconfig.json`                        | Exit 0                                                                                                                                                    |
| `npx eslint tools/perf --max-warnings 0`                              | Exit 0, zero warnings                                                                                                                                     |
| `npx prettier --check tools/perf/...`                                 | `All matched files use Prettier code style!`                                                                                                              |
| `npx playwright test -c tools/perf/playwright.config.ts`              | `4 passed (5.6m)` on port `4273` (`127.0.0.1:4273`)                                                                                                       |

## Invariant coverage

| Invariant                                                                                                                | Verification                                                                                                                                                                                                                                                                                                                                                                                          | Outcome      |
| ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| Deterministic generator (`same seed, same bytes`), 10k objects / 300 visible at start camera, ~2 MB 200-object open file | Inspected `generate-board.mjs` (`seededRandom` Mulberry32 + `zipSync` with fixed `mtime` `1980-01-01`), hashed two `board` outputs (`e854c7b4...`, `8,000` nodes + `2,000` edges), checked `open` (`2,036,708` bytes, `200` nodes), and confirmed `pan-desktop.json` recorded `visibleObjects: 300`.                                                                                                  | **Verified** |
| Frame intervals, `p95`, and time-to-editable math (`helpers.ts`)                                                         | Inspected `statistics` (ascending sort, nearest-rank `Math.ceil(fraction * length) - 1`), `runPan` (`requestAnimationFrame` timestamp deltas with first 2 warmup frames discarded via `intervals.slice(2)`), `openBoardWarm` (`ended - started` from `link.click()` to `waitForEditable`), and cold `waitForEditable` (`performance.now()` from navigation origin).                                   | **Verified** |
| CDP throttling applied                                                                                                   | Inspected `throttleNetwork` (`Network.enable` + `Network.emulateNetworkConditions` at `80 ms` RTT and `20 Mbps` down/up) and `throttleCpu` (`Emulation.setCPUThrottlingRate` at `4`).                                                                                                                                                                                                                 | **Verified** |
| `"Editable"` requires a click to create an object                                                                        | Inspected `waitForEditable` (`helpers.ts:120-155`): polls until `button[aria-label="Sticky note"]` is enabled, clicks it, and resolves only when `hook.snapshot().nodes.length > before`.                                                                                                                                                                                                             | **Verified** |
| Results reflect real measured outputs                                                                                    | Independent run on port `4273` produced: `pan-desktop` (`p50: 16.7 ms`, `p95: 33.4 ms`, `300` visible), `pan-phone` (`p50: 66.7 ms`, `p95: 99.9 ms`, `77` visible, `4×` CPU), `open` cold (`p50: 4036 ms`, `p95: 4117.2 ms`), `open` warm (`p50: 55.7 ms`, `p95: 136.3 ms`), `input-open` (`24` clicks, `p50: 72.3 ms`, `p95: 82.2 ms`), `input-board` (`40` clicks, `p50: 52.8 ms`, `p95: 60.7 ms`). | **Verified** |

## Mutants

Verification relied on direct code inspection of `tools/perf/generate-board.mjs`, `tools/perf/helpers.ts`, `tools/perf/*.perf.ts`, and `tools/perf/playwright.config.ts`, independent CLI generator hashing in `/tmp`, and executing the full 5.6-minute Playwright suite on port `4273`.

## Defects

- None.

## Rule violations

- None. No existing repository files or `package.json` dependencies were modified; only `docs/tasks/reports/TASK-39-verify-antigravity.md` was written.

## Not checked

- Shared-backend 20-member collaboration and asset recovery (out of scope per brief), and physical phone devices (desktop 390 × 844 with 4× CDP CPU throttling is a proxy).
