# TASK-81 coordinator verification

Clean copy of `40d6042` plus the three TASK-81 files (brief, OpenCode report,
`tools/perf/asset-recovery.perf.ts`).

## Review findings, fixed by OpenCode before commit

1. The first version had no assertions, so a run that lost work still passed. The run now writes
   `asset-recovery.json` first and then asserts zero lost work, duplicates, missing ack receipts,
   duplicate assets, commits and receipts, twenty ready assets, and every offline click landing.
2. An empty `catch` around the offline Sticky note click shrank the denominator on a miss. It was
   removed; a missed offline click now fails the run.

## Runs

- `npm run check`: 106 files, 1274 tests passed.
- Mutation, lost work forced to one (`offlineClicks + 1 - offlineTxnIds.size`): the run failed on
  `offline lost work`, exit 1. Restored afterwards.
- Unmutated `ASSET_OFFLINE_MS=20000` run: 1 passed (2.2m). Image recovery 16.1 s with 4 retries
  clicked; offline reconnect to Synced 14.9 s; 215 acknowledged transactions, 215 receipts, 20
  ready assets, 0 missing, 0 duplicates.

Recovery times vary widely between runs (image recovery 16 to 43 s, offline reconnect 3 to 26 s
across four runs) with machine load. There is no source target for them, only for zero loss and
zero duplicates, which held in every run. The ten-minute offline period and a physical phone were
not run.
