# TASK-118: repair the perf harness after the layout changes (P-01 to P-05 budgets, R-28)

TASK-117's report found two benchmarks in `tools/perf` that no longer run, on `8bd91cc` as well
as after the grid: the layout changes moved their targets.

1. 10,000-object input: the probe clicks objects at fixed points, and the floating inspector card
   (TASK-110, TASK-113) now covers some of them (first blocked: node-00319 at 1111, 262), so the
   case times out at 30 s. Pick probe targets whose centre is not covered by chrome (use
   `document.elementFromPoint` against the stage, or close the inspector first), keep the same
   number of probes and the same budget, and fail loudly if too few unobstructed targets exist
   rather than silently measuring fewer.
2. Collaboration: setup waits for a dialog named exactly "More"; the phone sheet is now
   "More tools" (TASK-115). Update the selector, then run the full 20-member benchmark.
3. Look for any other selector in `tools/perf` that names a control moved by TASK-109, 113, 115
   or 116 and fix it the same way.

Do not change any budget or threshold. If a case now misses its budget, report the numbers and
stop; do not tune the benchmark to pass.

Write: `tools/perf` only. Never check out, restore or stash any file.

## Report

`docs/tasks/reports/TASK-118-codex.md`, Prettier-formatted: every perf case with p50, p95, max
and its budget, the host load average at start, and `VITEST_MAX_WORKERS=3 npm run check`.
