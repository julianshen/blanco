# TASK-118 performance harness repair

The 10,000-object input probe keeps the existing centre-point rule and viewport margins. It hit-tests each candidate immediately before clicking because the inspector and selection bar can move after each selection. It continues through the candidate list until it collects 40 samples. An exhausted list reports the actual count as an error. The smaller fixture keeps its original sample-count rule. The timing still runs from pointerdown to the second animation frame after the selection changes.

Collaboration opens the phone dialog named “More tools” through the “More” button, then opens Object list. TASK-78 introduced the headless probe with protocol 1 in `812ef22`. The server began requiring protocol 2 in `b8f43ee` on 2026-12-01 (TASK-87 and TASK-88). With the selector repaired and protocol 1 still in place, a three-member scratch run failed with `headless-0 did not become ready`. TASK-118 switches the headless handshake to protocol 2 and uses the current submit-frame types. I audited the other selectors and found no additional renamed or moved controls used by the harness. The repairs preserve the performance budgets.

## Verification

The diagnostic copy used `83f71fb` and port 4406. The committed base reproduced both timeouts with a 25-second diagnostic limit. The collaboration snapshot showed “More tools” open, and the input snapshot showed the floating inspector. In a separate scratch probe, limiting the large-board candidate list to 39 produced `Expected 40 unobstructed click targets, found 36 among 39 candidates` and exit 1.

The full run used `42ad58b`, including committed TASK-116, plus the three harness files below. `node_modules/.bin/playwright test -c tools/perf/playwright.config.ts` passed all six cases in 14.3 minutes in the disposable copy on port 4408. At startup, the host's 1-, 5- and 15-minute load averages were **5.33, 9.86 and 11.46**.

On the same snapshot, `VITEST_MAX_WORKERS=3 npm run check` passed formatting, lint, typechecking and 1,419 tests across 133 files. `node_modules/.bin/tsc --noEmit -p tools/perf/tsconfig.json` also passed.

## Measurements

Headless Chromium 159.0.8154.6 on Darwin 27.2.0, Node 26.13.1 and 14 logical CPUs.

| Case                                    |         p50 |         p95 |         Max | Budget and result                                                                                                                  |
| --------------------------------------- | ----------: | ----------: | ----------: | ---------------------------------------------------------------------------------------------------------------------------------- |
| Asset recovery after restart            |     35.67 s |     35.67 s |     35.67 s | One timing. Zero loss or duplicates, passed the recovery integrity gate.                                                           |
| Asset recovery, reconnect after offline |      5.55 s |      5.55 s |      5.55 s | One timing. Zero loss or duplicates, passed at the configured 60 s offline duration. The ten-minute workload was outside this run. |
| Collaboration, remote visibility        |       53 ms |       86 ms |      186 ms | p95 ≤ 500 ms, pass.                                                                                                                |
| Collaboration, remote delivery          |       34 ms |       55 ms |      182 ms | Diagnostic metric. The latency budget applies to remote visibility.                                                                |
| Collaboration, convergence              |      187 ms |      187 ms |      187 ms | One timing. ≤ 5 s, pass.                                                                                                           |
| Input, 2 MB and 200 objects             |    77.50 ms |    86.20 ms |      144 ms | p95 ≤ 100 ms, pass (24 samples).                                                                                                   |
| Input, 10,000 objects                   |    47.40 ms |    59.10 ms |      123 ms | p95 ≤ 100 ms, pass (40 samples).                                                                                                   |
| Open, cold cache                        | 8,358.10 ms | 8,393.40 ms | 8,393.40 ms | Five runs. Cold open is recorded separately and has no budget.                                                                     |
| Open, warm cache                        |   132.40 ms |   134.90 ms |   134.90 ms | Five runs. p95 ≤ 3 s, pass.                                                                                                        |
| Pan, desktop 1440 × 900                 |    16.70 ms |    16.80 ms |    83.40 ms | Five 30 s runs. p95 ≤ 20 ms, pass.                                                                                                 |
| Pan, phone proxy 390 × 844              |    16.70 ms |    16.80 ms |    66.70 ms | Five 30 s runs at 4× CPU throttling. p95 ≤ 33 ms, pass.                                                                            |

All 20 images were ready. The harness recovered all 60 offline edits and found zero missing receipts or duplicates among 269 acknowledged transactions.

Collaboration ran with two browser and 18 headless members at one submission per member per second for 300 ticks. All 6,000 transactions were accepted and observed. The harness recorded zero rejects, visibility timeouts, disconnects, missing commits and option-count mismatches.

Both pan measurements used the 10,000-object fixture, with 300 initially visible on desktop and 77 on the phone proxy. The input and open measurements on the smaller fixture used 20 Mbps throughput and 80 ms RTT.

Raw measurements and the full Playwright log are in `/private/tmp/blanco-task118-evidence/`.

## Files

- `tools/perf/collaboration.perf.ts`
- `tools/perf/helpers.ts`
- `tools/perf/input.perf.ts`
- `docs/tasks/reports/TASK-118-codex.md`
