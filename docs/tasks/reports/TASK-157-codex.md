# TASK-157 — Camera rendering

On 2026-12-14, the 200-sticky board on friday reached **16.7 ms p90 for hand pan and wheel pan**. The sustained-load base measured 116.7 ms and 100.0 ms respectively. In the final isolated run, **Ctrl+wheel zoom passed at 83.3 ms p90**, down from 99.9 ms on the lightly loaded base. Under sustained load, zoom missed its 95 ms budget. It measured 150.1 ms with the change and 166.7 ms on the base under comparable load. Full-resolution sticky shadows remain expensive in the headless renderer.

## Camera behavior

- Each stage owns a map of painted nodes and edges. On camera movement it preserves groups in paint order, removes groups outside the existing culling margin, and creates groups that enter the viewport or change detail. A frame title keeps its screen-space gap, width limit and type size across zoom. The grid, presence, selection rings, handles and previews continue to use their own draw paths.
- Scene revisions, painter registration, font changes, asset decoding and hatch tile readiness invalidate paint. A failed painter gets another attempt on a later draw. Other objects retain their successful paint, and the host receives the problem once.
- For a same-scale pan with at least 32 painted groups, the stage can reuse a padded raster. It copies at integer device-pixel offsets. A fractional shift falls back to vector drawing. Changing zoom, visible content, viewport or paint state invalidates the raster. The extra surface is capped at 16 million device pixels and released on disposal.
- The demo writes the most recent user-chosen camera after 150 ms without another camera change. Page hide, document hide and unmount flush a pending write. The initial automatic Fit remains a fallback. The browser test checks one write for six wheel events and reloads after another move.

## Measurements

Linux friday, Chromium via Playwright, 1440 × 900. Each fixture has 1, 32, 128 or 200 labelled, shadowed stickies at 100% zoom. The 200 notes overlap and are all inside the culling margin. Each gesture starts at the same camera and uses 48 real mouse moves or wheel events. Frame intervals come from consecutive requestAnimationFrame timestamps. Long tasks come from PerformanceObserver. These measurements describe the test browser's frame delivery.

Each frame column gives median / p90 / max in milliseconds. Each long-task column gives count / longest duration in milliseconds. The base column is `9253867` (`base-a.log`), the implementation column is `58eb85c` (`raster-perf.log`).

| Stickies | Gesture | Base frames          | Base long tasks | Implementation frames | Implementation long tasks |
| -------: | ------- | -------------------- | --------------- | --------------------- | ------------------------- |
|        1 | hand    | 16.7 / 16.7 / 50.0   | 1 / 71          | 16.7 / 16.7 / 50.0    | 1 / 71                    |
|        1 | wheel   | 16.7 / 16.7 / 16.8   | 0 / 0           | 16.7 / 16.7 / 33.3    | 0 / 0                     |
|        1 | zoom    | 16.7 / 50.0 / 83.3   | 31 / 85         | 16.7 / 50.0 / 66.7    | 32 / 81                   |
|       32 | hand    | 16.7 / 33.3 / 33.4   | 0 / 0           | 16.7 / 16.8 / 50.1    | 1 / 83                    |
|       32 | wheel   | 16.7 / 16.8 / 50.0   | 0 / 0           | 16.7 / 16.7 / 33.4    | 0 / 0                     |
|       32 | zoom    | 16.7 / 83.3 / 116.6  | 45 / 125        | 16.7 / 83.3 / 100.0   | 44 / 107                  |
|      128 | hand    | 16.8 / 83.4 / 116.6  | 44 / 117        | 16.7 / 16.7 / 66.6    | 2 / 86                    |
|      128 | wheel   | 16.7 / 83.3 / 116.6  | 44 / 124        | 16.7 / 16.7 / 50.0    | 2 / 56                    |
|      128 | zoom    | 16.7 / 150.0 / 216.7 | 48 / 221        | 16.7 / 133.3 / 166.7  | 49 / 174                  |
|      200 | hand    | 33.4 / 116.7 / 166.7 | 48 / 182        | 16.7 / 16.7 / 133.3   | 2 / 120                   |
|      200 | wheel   | 16.7 / 100.0 / 166.7 | 49 / 168        | 16.7 / 16.7 / 66.7    | 2 / 66                    |
|      200 | zoom    | 16.7 / 166.7 / 266.7 | 49 / 272        | 16.7 / 150.1 / 233.3  | 49 / 245                  |

The first, lightly loaded base run (`base-perf.log`) measured p90 of 66.7 / 50.0 / 99.9 ms at 200 for hand / wheel / zoom. The final test requires both pan gestures below 34 ms p90 and zoom below 95 ms. A 60 ms pan limit let a 50 ms rebuild regression pass on an idle host. The tighter two-frame limit catches it. The final test on the exact base failed both pan assertions at 66.7 and 50.1 ms p90 (`final-base.log`). Later interleaved base runs (`base-a.log`, `base-b.log`) measured 116.7 / 100.0 / 166.7 and 116.6 / 116.7 / 166.6 ms. Before the dense pan raster, the corresponding branch runs measured 100.0 / 100.0 / 150.0 and 100.1 / 100.0 / 166.6 ms. The pan raster removes most redraw work for that workload.

A diagnostic on the branch used identical zoom input and suppressed one visual at a time. Zoom p90 was 133.4 ms with all visuals, 150.0 ms with the grid hidden, 66.6 ms with sticky shadows disabled, and 50.0 ms with both hidden. This implicates shadow rasterization in the remaining cost. The shipped renderer keeps the shadows and repaints at the requested zoom.

### Isolated release run

Each row compares the lightly loaded base (`base-perf.log`) with the final performance test at `88d1070` (`release-perf.log`), using the same units as above.

| Stickies | Gesture | Base frames         | Base long tasks | Release frames     | Release long tasks |
| -------: | ------- | ------------------- | --------------- | ------------------ | ------------------ |
|        1 | hand    | 16.7 / 16.7 / 16.8  | 0 / 0           | 16.7 / 16.7 / 16.8 | 0 / 0              |
|        1 | wheel   | 16.7 / 16.7 / 16.8  | 0 / 0           | 16.7 / 16.7 / 16.8 | 0 / 0              |
|        1 | zoom    | 16.7 / 33.4 / 66.7  | 5 / 69          | 16.7 / 33.4 / 50.1 | 8 / 54             |
|       32 | hand    | 16.7 / 16.7 / 16.8  | 0 / 0           | 16.7 / 16.7 / 16.8 | 0 / 0              |
|       32 | wheel   | 16.7 / 16.7 / 16.8  | 0 / 0           | 16.7 / 16.7 / 33.3 | 0 / 0              |
|       32 | zoom    | 16.7 / 50.0 / 66.6  | 24 / 71         | 16.7 / 50.0 / 50.1 | 23 / 60            |
|      128 | hand    | 16.8 / 50.0 / 50.1  | 4 / 56          | 16.7 / 16.7 / 50.0 | 1 / 58             |
|      128 | wheel   | 16.7 / 33.4 / 66.7  | 7 / 74          | 16.7 / 16.7 / 33.4 | 0 / 0              |
|      128 | zoom    | 16.7 / 83.2 / 116.7 | 48 / 130        | 16.7 / 66.7 / 83.4 | 48 / 88            |
|      200 | hand    | 33.3 / 66.7 / 66.7  | 48 / 69         | 16.7 / 16.7 / 66.7 | 1 / 56             |
|      200 | wheel   | 16.7 / 50.0 / 66.7  | 49 / 81         | 16.7 / 16.7 / 50.0 | 3 / 57             |
|      200 | zoom    | 16.7 / 99.9 / 150.1 | 49 / 158        | 16.7 / 83.3 / 99.9 | 49 / 106           |

## Verification

- The camera-only identity test failed with the original stage. It retains both original groups across a pan and a same-detail zoom on the branch. The paint-port tests still cover malformed paint, partial paint and a throwing diagnostic callback. They require a healthy painter to run again after a scene revision and check that a pan retries only the failed painter.
- Restoring unconditional destruction on a camera change killed the group-identity assertion. The final mutant took 50.1 ms p90 for hand pan and 50.0 ms for wheel pan. Both failed the 34 ms budget (`release-mutation.log`).
- The fresh-load browser test compares the complete shapes canvas after panning and zooming. A separate dense-pan case checks the same equality after the cache has had to draw newly exposed content. The before/after full-page screenshots (`base.png`, `after.png`) are byte-identical at 1440 × 900. SHA-256 is `e49c5a58c68175be7c15224da1dc8f956cb2e429addd11e44725c78d7e788321`.

## Verification commands and evidence

The logs and the two screenshots are in `/tmp/blanco-task157-evidence/`. Every gate log begins with the checked-out SHA. The 1440 × 900 screenshots came from the same scripted pan and zoom on the base and implementation. The benchmark emitted one JSON record per object count and gesture.

| Command on friday                                                                      | Result                                                                                                                                                   |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 NODE_OPTIONS=--max-old-space-size=8192 npm run check`            | Formatting, lint and typecheck passed. All 1,773 tests passed across 194 files. The initial default-heap invocation exhausted Node's heap during ESLint. |
| `npm run e2e -w apps/demo -- camera-retention`                                         | 3 passed.                                                                                                                                                |
| `npm run e2e -w apps/demo`                                                             | 568 passed.                                                                                                                                              |
| `npm run e2e:shared -w apps/demo`                                                      | 36 passed.                                                                                                                                               |
| `npm run e2e:offline -w apps/demo`                                                     | 4 passed.                                                                                                                                                |
| `node_modules/.bin/playwright test -c tools/perf/playwright.config.ts camera-pan-zoom` | All four release cases passed. Dense hand / wheel / zoom p90 was 16.7 / 16.7 / 83.3 ms.                                                                  |

The default browser run started at `58eb85c`. The following commit, `56f8ade`, added a same-detail zoom assertion to Vitest and reformatted one browser fixture call. Its production tree is identical. The first complete check, shared and offline logs start at `56f8ade`. The final performance test and check logs start at `88d1070`, which changed only benchmark assertions. All browser suites used their configured single worker and zero retries.

## Performance limit under contention

Ctrl+wheel zoom on the dense overlap fixture retains the groups and rasterizes them at the exact new scale. Its p90 misses the original budget on the sustained run. The benchmark keeps this failure visible.
