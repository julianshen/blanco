# TASK-39: local performance baselines (A-09, local half)

Measured 2026-11-29 with `npx playwright test -c tools/perf/playwright.config.ts`. The command starts
the demo on `http://127.0.0.1:4273` in `e2e` mode and drives it from outside; no demo file was
changed.

## Environment

| Item            | Value                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------- |
| CPU             | Apple M4 Pro, 14 logical CPUs                                                               |
| Memory          | 24 GB                                                                                       |
| OS              | macOS 27.2.1 (build 26B131)                                                                 |
| Browser         | Chromium 159.0.8154.6, bundled with Playwright 1.65.1, headless                             |
| Display         | Google TV 3840 × 2160, UI 1920 × 1080 @ 30.00 Hz, main display                              |
| Load at finish  | 7.11 (1 min), 13.72 (5 min), 36.39 (15 min); other agents and applications share this host  |
| Demo server     | Vite from `apps/demo` on port 4273, `--mode e2e`, one worker                                |
| Fixture board   | 8,000 nodes + 2,000 connector edges, 100 × 100 grid; 300 objects in the 1440 × 900 viewport |
| Fixture open    | 200 `core.text` nodes, 10,000-character bodies, 1.94 MB archived                            |
| Same-seed bytes | `board-39.blanco` SHA-256 `e854c7b4…e1e`; `open-39.blanco` SHA-256 `dcebd9d7…8c5`           |

The only display runs at 30 Hz. Frame intervals are therefore quantised to 33.3 ms whenever the
compositor targets the display, and the 20 ms desktop target cannot be judged against a 30 Hz
panel. The p50 of 16.7 ms in the pan run shows the browser sometimes schedules above the panel
rate; the p95 values below are still an upper bound for this host.

## Results

All times are milliseconds except Open, which is seconds. Runs are separate measurements, not
iterations inside one sample.

| Metric                     | Conditions                                         | Runs / clicks | Median | p95   | Target | Result                       |
| -------------------------- | -------------------------------------------------- | ------------- | ------ | ----- | ------ | ---------------------------- |
| Pan, desktop               | 10,000 objects, 300 visible, 30 s, 1440 × 900      | 5             | 16.7   | 33.4  | ≤ 20   | Not met; 30 Hz display floor |
| Pan, phone proxy           | Same board, 390 × 844, 4× CPU throttle, 77 visible | 5             | 66.7   | 100.0 | ≤ 33   | Not met; proxy, 4× CPU       |
| Open, cold                 | New context, 2 MB, 200 objects, 20 Mbps, 80 ms RTT | 5             | 4.040  | 4.046 | —      | Reported separately          |
| Open, warm                 | Second open in the same context, same throttle     | 5             | 0.185  | 0.188 | ≤ 3    | Met                          |
| Input, 2 MB board          | 24 clicks, selection, 20 Mbps, 80 ms RTT           | 24            | 75.0   | 81.0  | ≤ 100  | Met                          |
| Input, 10,000-object board | 40 clicks, selection, 1440 × 900                   | 40            | 53.6   | 67.4  | ≤ 100  | Met; extra stress            |
| Collaboration, 20 members  | Needs the shared backend                           | —             | —      | —     | ≤ 500  | Not measured                 |
| Asset recovery             | Needs the shared backend                           | —             | —      | —     | —      | Not measured                 |

Per-run pan p95: desktop 33.4 / 33.4 / 33.4 / 33.4 / 33.4; phone 100.0 / 100.0 / 100.1 / 100.0 /
100.0. Warm open runs: 125, 185, 181, 185, 188 ms. Cold open runs: 3916, 4046, 4040, 4045, 4022 ms.

### Variance on a shared host

One earlier repeat, taken while the 1-minute load average was 15 and the 5-minute average 86,
measured pan p95 66.6 ms desktop and 166.7 ms phone, input p95 119.9 ms on the 2 MB board and
92.9 ms on the 10,000-object board. The direction of the difference (worse under host load) and
the exact 33.3 / 66.7 ms steps point at scheduling and display refresh rather than the board. The
table uses the final exact-entry run at load 7.11.

## Files

- `tools/perf/generate-board.mjs`: seeded `.blanco` generator (board and open presets).
- `tools/perf/helpers.ts`: Playwright timing helpers, statistics and fixture/result paths.
- `tools/perf/pan.perf.ts`: five 30 s pan runs for desktop and the phone proxy.
- `tools/perf/open.perf.ts`: five cold and five warm opens at 20 Mbps and 80 ms RTT.
- `tools/perf/input.perf.ts`: click-to-visible selection on the 2 MB board and the 10k board.
- `tools/perf/playwright.config.ts`: port 4273 web server and `*.perf.ts` test matching.
- `tools/perf/tsconfig.json`: type-checking scope for the perf files.
- `tools/perf/.gitignore`: ignores generated `fixtures/*.blanco` and `results/*.json`.
- `docs/tasks/reports/TASK-39-opencode.md`: this report.

## Exports

- `generate-board.mjs`: `generate(preset, seed)` returns the scene for a preset; `encode(scene)`
  returns deterministic ZIP bytes. They serve the same-seed-same-bytes fixture invariant.
- `helpers.ts`: `fixture`, `statistics`, `writeResult`, `importBoard`, `waitForCanvas`, `openBoard`,
  `waitForEditable`, `returnToStart`, `openBoardWarm`, `throttleNetwork`, `throttleCpu`,
  `countVisibleObjects`, `runPan`, `resetCamera`, `chooseClickTargets`, `installClickProbe`,
  `readClickProbe`, plus the `Sample`, `PanPayload`, `ClickTarget` types and path/URL constants.
  Each helper serves the measurement it is named for: fixture generation, import and readiness,
  the editable probe, CDP throttling, visible-object counting, pan sampling, camera reset, and the
  click probe.
- `playwright.config.ts`: exports the binding `config` as `default`, the shape Playwright loads.
- `pan.perf.ts`, `open.perf.ts`, `input.perf.ts`: no exports.

## Commands

- `npx playwright test -c tools/perf/playwright.config.ts`
  - `4 passed (5.6m)`.
- `npx tsc --noEmit -p tools/perf/tsconfig.json`
  - no output, exit 0.
- `npx eslint tools/perf --max-warnings 0`
  - no output, exit 0.
- `npx prettier --check tools/perf/playwright.config.ts tools/perf/helpers.ts tools/perf/input.perf.ts tools/perf/open.perf.ts tools/perf/pan.perf.ts tools/perf/generate-board.mjs tools/perf/tsconfig.json`
  - `All matched files use Prettier code style!`
  - The generated `results/*.json` files are deliberately not in that list; they are large
    machine output and are ignored by `tools/perf/.gitignore`.
- `node tools/perf/generate-board.mjs --preset board --seed 39 --out /tmp/board-a.blanco` twice, then
  `shasum -a 256` on both: identical `e854c7b4…e1e`.

## Guesses

- **10,000 objects** means 8,000 nodes plus 2,000 `core.connector` edges. The fixture grid is
  100 × 100; the start camera is the editor default (`zoom: 1`, `offsetX: 0`, `offsetY: 0`), so
  exactly the 25 × 12 first cells are in the 1440 × 900 viewport: 300 objects.
- **Editable** means the first click on the Sticky note toolbar button that increases the node
  count. That is a click that creates an object, and it does so through the real command path.
- **Visible response** means pointerdown to the second animation frame after
  `__blancoTest.selection()` contains the clicked node. The second frame is used because a
  selection painted in the first frame becomes observable only after that frame.
- **Warm open** is hash navigation from the board gallery inside the same page and context, not a
  full reload. It measures IndexedDB board load as the product's warm-cache condition intends,
  not a re-download of the app. **Cold open** includes the start page, the import control and the
  import itself, so it is reported separately and never compared to the warm target.
- **Open fixture** uses large text (200 × 10,000 characters), one of the two options the brief
  allows, rather than an embedded asset. It makes selection on that board heavier than a typical
  2 MB asset board; the extra 10k-board input run shows selection without that cost.
- **Input on two fixtures.** The product table says "Same" for Input, which I read as the 2 MB
  open conditions. The brief does not pin a fixture, so the 10,000-object run is included as an
  extra stress measurement and labelled as such.
- **Pan input** is a synthetic wheel event dispatched once per animation frame, not a pointer
  drag. The demo's default tool is `demo.drag`, which moves an object; wheel panning goes through
  the same `core.view.pan` path as a trackpad and keeps the board unchanged.
- **Statistics.** p95 is the nearest-rank value over the pooled frame intervals of all five runs
  after discarding the first two intervals of each run. Median is named median in the table and
  is the pooled 50th percentile, not the median of per-run p95 values.
- **Phone proxy** uses a 390 × 844 viewport and `Emulation.setCPUThrottlingRate` at 4, in desktop
  Chromium. It shows 77 objects, not 300, because the viewport is smaller; the run is a proxy for
  a phone, not a phone.

## Contract problems

None. No declaration, schema or existing file was changed. The generator writes the ZIP itself
with the already-present `fflate` package because `@blanco/export` is TypeScript source and not
importable from an `.mjs` script without a build. No package.json dependency was added.

## Not verified

- Collaboration with 20 members and the five-minute load: needs the shared backend. **Not
  measured.**
- Asset recovery and durability: needs the shared backend and restart points. **Not measured.**
- Physical phones, IME, touch, safe areas, backgrounding: **not verified**. The 390 × 844 run
  with 4× CPU throttling is a desktop-Chromium proxy and is labelled as such.
- Display refresh: the host's only display is 30 Hz, so the pan result cannot establish whether
  the 20 ms desktop target or the 33 ms phone target is met on a normal 60 Hz panel. A repeat on an
  idle 60 Hz machine is needed.
- Only Chromium 159 was measured. No Edge, Safari or Firefox.
- No GPU, memory, long-task or layout metrics were captured. The only metrics are the ones the
  brief names: rAF intervals, open-to-editable time and click-to-visible time.
- Warm open is not a full page reload; a "warm reload" number is not provided.
- The host was shared with other agents and applications (load 7 to 86 during the session); the
  variance section records one repeat, but no controlled idle-host baseline exists.
