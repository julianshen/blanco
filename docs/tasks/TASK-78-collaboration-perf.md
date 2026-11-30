# TASK-78: five-minute collaboration measurement on the reference server (A-09)

Found by the TASK-72 audit (gap 5): open, pan and input are measured in `tools/perf`, but the
collaboration row is not. Asset recovery is measured later, once TASK-76 (shared-client assets) is
committed.

Write directories: `tools/perf/` only. Do not edit `apps/`, `packages/` or `plugins/`; if the
measurement exposes a defect, report it with numbers and frames. Never check out, restore or stash
any file. Codex is editing `packages/shared-client`, `packages/model`, `contracts-draft`,
`apps/demo` and some `apps/server` files for TASK-76.

Read: `docs/specs/product.md` "Performance" table (Collaboration: 20 members, one transaction group
per second each, five minutes; p95 remote visibility ≤ 500 ms; convergence within 5 s of writes
stopping) and A-09; `docs/specs/acceptance.md` A-09 (R-22: the 20-member load run is not required of
the demo backend); `tools/perf/*.perf.ts`, `helpers.ts` and `results/` (how runs and environment are
recorded); `apps/demo/e2e/shared-server.config.mjs` and the shared-server fixture (how the real
server and demo are started).

## Behaviour

- A `tools/perf/collaboration.perf.ts` run against the real server and demo: at least two real
  browser members, plus headless WebSocket members up to as many as the machine sustains (state the
  count; 20 is the target but not required, R-22), each submitting one transaction group per second
  for five minutes (a configurable shorter duration for smoke runs).
- Measure remote visibility per transaction (submit to the moment another member's scene shows it,
  in the browser for browser members), p50 and p95, failures (rejects, timeouts, disconnects), and
  convergence: after writes stop, the time until every member's scene digest is equal, against 5 s.
- Write `tools/perf/results/collaboration.json` with environment, member counts, duration and the
  numbers, the same way the other runs record theirs. Do not run it in `npm run check`.

## Report

`docs/tasks/reports/TASK-78-opencode.md`, Prettier-formatted: the results against the targets, the
environment, what was reduced and why, and `npm run check` output.
