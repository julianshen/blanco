# TASK-81: asset recovery and durability measurement (A-09)

The last part of A-09 after TASK-78. Shared-board images now work (TASK-76, `abd1ffa`).

Write directories: `tools/perf/` only. Do not edit `apps/`, `packages/` or `plugins/`; report a
defect with numbers and frames. Codex is editing `apps/demo/src` and `packages/shared-client` for
TASK-80. Never check out, restore or stash any file.

Read: `docs/specs/product.md` "Performance" table, the Durability row (restart right after ack;
twenty 1 MB images; ten minutes offline on a phone; zero acknowledged transactions or assets lost;
no duplicates from retries) and A-09; `tools/perf/collaboration.perf.ts` (TASK-78, how the real
server and demo are started and results recorded); `apps/server/src/crash.test.ts` (TASK-77, how a
server process is killed and restarted on the same database and asset directory);
`docs/tasks/reports/TASK-76-codex.md` (the shared asset port and its retry path).

## Behaviour

A `tools/perf/asset-recovery.perf.ts` run against the real server and demo:

1. A browser member inserts twenty 1 MB images through the UI while another member edits; the
   server is killed with `SIGKILL` right after an `ack` mid-way and restarted on the same database
   and asset directory. Record time to recover (reconnect to "Synced"), and check that every
   acknowledged transaction and every ready asset survives, that pending uploads complete by
   retry, and that no asset or transaction is duplicated.
2. An offline period: one member goes offline (`context.setOffline`) and keeps editing for a
   configurable time (ten minutes is the target; a shorter default for smoke runs), then
   reconnects. Record time to "Synced", lost work (target 0) and duplicates (target 0).

Write `tools/perf/results/asset-recovery.json` with environment, sizes, counts, durations and the
numbers. Not part of `npm run check`.

## Report

`docs/tasks/reports/TASK-81-opencode.md`, Prettier-formatted: results against the Durability
targets, what was reduced and why, `npm run check` output. State that a physical phone was not
used.
