# TASK-39: local performance baselines (A-09, local half)

Write directories, new files only: `tools/perf/` and `docs/tasks/reports/`. Do not edit any existing
file in the repository. Other agents have uncommitted work in `plugins/`, `packages/react`,
`plugins/kanban` and `apps/demo/e2e/`; leave it alone, and never check out, restore or stash.

Read: `docs/specs/product.md` lines 260 to 290 (the target table and A-09);
`docs/specs/acceptance.md` A-09 and the "10,000-object board" fixture row; `docs/specs/architecture.md`
"Measurement" (around line 150); `apps/demo/playwright.config.*` and `apps/demo/e2e/` for how the
demo is served and driven. Do not change the demo; drive it from outside.

## What to build

- `tools/perf/generate-board.mjs`: a seeded generator for a `.blanco` file (or the demo's import
  format, whichever the demo accepts) with 10,000 mixed core objects (stickies, shapes, text,
  connectors) laid out so 300 are visible at the start camera. Same seed, same bytes.
- A second generated file: 200 objects, about 2 MB (large text or embedded asset), for "Open".
- `tools/perf/playwright.config.ts` with its own web server on a port other than 4173 (use 4273), and
  `tools/perf/*.perf.ts` that measure in Chromium:
  - **Pan:** 30 s of scripted pan over the 10,000-object board, five runs; p95 frame interval from
    `requestAnimationFrame` timestamps. Target ≤ 20 ms desktop. Also run at 390 × 844 with
    4× CPU throttling (CDP) as the phone proxy, target ≤ 33 ms.
  - **Open:** cold (new context) and warm (second open in the same context) time from navigation
    to editable (first moment a click creates an object), with 20 Mbps and 80 ms RTT throttling
    via CDP. Target p95 ≤ 3 s warm; cold reported separately.
  - **Input:** p95 click-to-visible-response for selecting an object, ≤ 100 ms.
- An npm-free entry: `npx playwright test -c tools/perf/playwright.config.ts`. Do not add it to
  `npm run check` (too slow); do not add dependencies to any package.json. If you need one, stop and
  report.

Results are measurements, not pass or fail tests: write them to a JSON file under `tools/perf/results/`
(gitignored is not required; just do not commit large outputs) and fail a run only on a script error.

## Out of scope

Collaboration (20 members) and asset recovery need the shared backend: say "not measured". Physical
phones: "not verified"; the throttled desktop run is a proxy and must be labelled so.

## Report

`docs/tasks/reports/TASK-39-opencode.md`, Prettier-formatted: a table of p95, median, runs and target
per metric; the machine (CPU, OS, browser version); and what was not measured. Run
`npx prettier --write` and `npx eslint --max-warnings 0` on your own files only.
