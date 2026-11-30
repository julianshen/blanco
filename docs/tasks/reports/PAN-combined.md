# Pan p95 with TASK-41 and TASK-43 together

Measured by the coordinator on main at c85ebba (TASK-41 index reuse plus the TASK-43 merge
bb78483), from a clean worktree, with `npx playwright test -c tools/perf/playwright.config.ts
pan.perf.ts`, three runs of 30 s each. Same machine as TASK-39, with load average 7 to 18 from
other agents during runs 2 and 3.

| Viewport              | CPU throttle | Visible objects | p50     | p95     | Max      | Before (TASK-39) | After TASK-41 alone |
| --------------------- | ------------ | --------------- | ------- | ------- | -------- | ---------------- | ------------------- |
| Desktop 1440 × 900    | 1×           | 300             | 16.7 ms | 16.8 ms | 83.3 ms  | 33 ms            | 17 ms               |
| Phone proxy 390 × 844 | 4×           | 77              | 16.7 ms | 16.8 ms | 116.6 ms | 133 ms           | 50 ms               |

Runs 1 and 3 gave the same p95 values. The p95 is one frame at 60 Hz, so the third diagnosis
candidate (Konva teardown and rebuild) is not needed for the target. Single-frame spikes up to
117 ms remain at the maximum and are not explained by this run. The phone row is a throttled
desktop browser, not a phone: physical devices are not verified.
