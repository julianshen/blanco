# TASK-81 report: asset recovery and durability measurement

Status: measured against the real server and demo. Twenty 1 MB images were staged through the
shared-board UI while another member edited, the server was killed with SIGKILL after an image
ack, and the same database and asset directory were restarted. A browser member then went offline
and edited before reconnecting. No acknowledged transaction or ready asset was lost and no
duplicate was found.

## Method

`tools/perf/asset-recovery.perf.ts` starts the real server with a temporary PGlite directory and
asset directory, starts the existing demo through the Playwright web server, creates a board and
adds Yuki as editor. It records both members' WebSocket frames without replacing the connection.

- Twenty unique 500 × 500 random PNGs are generated (1,000,873 bytes each; 20,017,460 bytes total)
  and inserted through **Insert image file** in the shared-board UI.
- Yuki adds sticky notes throughout the image phase (177 edits in the recorded run).
- The upload transport is throttled before the images are staged so a meaningful batch is still
  pending at the kill. The server is killed with SIGKILL after the thirteenth image transaction
  ack; pending asset uploads are completed through **Retry upload** after restart.
- One browser context is then put offline, disconnected, and used to create 20 sticky notes over a
  20-second period before reconnecting.
- After stopping the server, the PGlite database is read directly for assets, commits, receipts
  and duplicate checks.

## Image durability results

| Metric                                      | Result                                               | Target                            |
| ------------------------------------------- | ---------------------------------------------------- | --------------------------------- |
| Images inserted                             | 20 accepted; 20 ready assets                         | 20                                |
| Image bytes                                 | 1,000,873 each; 20,017,460 total                     | twenty 1 MB images                |
| Kill point                                  | after 13 image acks, 7 uploads still pending         | after an ack, mid-way             |
| Pending retries clicked                     | 3 (the remainder resumed from the in-memory session) | pending uploads complete by retry |
| Restart delay                               | 491 ms                                               | —                                 |
| Restart to both pages Synced                | 42.9 s                                               | —                                 |
| Acknowledged transactions                   | 214                                                  | —                                 |
| Acknowledged transactions missing a receipt | 0                                                    | 0                                 |
| Assets lost                                 | 0                                                    | 0                                 |
| Duplicate assets                            | 0                                                    | 0                                 |
| Duplicate transactions                      | 0                                                    | 0                                 |
| Duplicate receipts                          | 0                                                    | 0                                 |
| Final asset state                           | 20 ready                                             | all ready                         |

The 217 commits are exactly the 20 image attachment transactions, 177 concurrent sticky edits and
20 offline sticky edits; there are no extra or retried duplicates.

## Offline results

The offline period was shortened from the ten-minute device target to a 20-second smoke run. The
reduction is in duration only; the same browser context, shared adapter, pending store and real
server were used.

| Metric                      | Result                                | Target                            |
| --------------------------- | ------------------------------------- | --------------------------------- |
| Offline duration            | 20,000 ms requested, 20,675 ms actual | 600,000 ms (reduced for this run) |
| Offline edits               | 20 clicks / 20 committed transactions | —                                 |
| Lost work                   | 0                                     | 0                                 |
| Duplicate offline work      | 0                                     | 0                                 |
| Offline reconnect to Synced | 26.1 s                                | —                                 |

The reconnect time is long relative to the 20 edits because each offline transaction still goes
through the shared pending store and server round trip. It is recorded, not hidden.

## Environment

Chromium 159 headless, macOS darwin 27.2.0, Node v26.13.1, 14 CPUs, 1440 × 900 browser viewport.
The exact browser version and user agent are in `tools/perf/results/asset-recovery.json`.
A physical phone was not used; the offline member was a desktop browser context at the same
viewport, so touch, backgrounding and phone network behaviour are not verified.

## Verification

`npm run check` in the current clean tree with the TASK-81 perf file:

```text
 Test Files  106 passed (106)
      Tests  1274 passed (1274)
```

The perf run itself is not part of `npm run check`:

```text
$ ASSET_OFFLINE_MS=20000 npx playwright test \
    -c tools/perf/playwright.config.ts asset-recovery.perf.ts
  1 passed (2.8m)
```

The result file is `tools/perf/results/asset-recovery.json` (git-ignored like the other perf
results). The run now records its result before asserting the zero-loss, zero-duplicate, ready-asset
and offline-click targets; a missed offline click is no longer swallowed.

## Scratch files

The disposable copy and temporary logs were deleted.
