# TASK-78 report: five-minute collaboration measurement

Status: complete. The recorded run used the full target of 20 members (2 real browser members and
18 headless WebSocket members) for 300 seconds. All 6,000 transactions were accepted, no visibility
timeout or disconnect occurred, and both delivery and browser-visible latency are recorded.

## Method

`tools/perf/collaboration.perf.ts` starts the real server and demo through the shared-server
fixture, creates a board, provisions Yuki as editor, and connects:

- 2 Chromium members on the shared board at the phone viewport (390 × 844), so the accessible
  object list is present. Each page opens **More → Object list** and installs a page-side
  `MutationObserver` on `[role="option"]` added nodes.
- 18 headless WebSocket members with real server tickets.

Every member submits one transaction group per second. Each group removes the member's previous
node and adds a fresh `core.rect` with a unique token as its label. This keeps the live scene and
the accessible list small while every transaction still creates one new visible object. Browser
members send the group through their own page WebSocket, so the commit returns to that page.

Two latencies are recorded per transaction:

- **delivery**: submit to the first other member's commit frame (browser socket or headless
  socket);
- **visible**: submit to the first other browser member's `MutationObserver` record of the new
  object option in the accessible DOM.

Convergence is measured after the last send: every member must have the contiguous commit sequence
through the server head, every headless member must have no pending transaction, and both browser
object lists must show the expected live node count. The scene digest is then replayed from the
ordered commits.

## Results

Recorded in `tools/perf/results/collaboration.json` (the results directory is git-ignored, like the
other perf results).

| Metric                        | Result                                          | Target     |
| ----------------------------- | ----------------------------------------------- | ---------- |
| Duration                      | 300,000 ms requested, 299,003 ms actual writes  | 300,000 ms |
| Members                       | 20 (2 browser + 18 headless)                    | 20         |
| Transactions                  | 6,000 expected, 6,000 submitted, 6,000 accepted | —          |
| Delivery p50                  | 19 ms                                           | —          |
| Delivery p95                  | 47 ms                                           | —          |
| Delivery max                  | 231 ms                                          | —          |
| Visible p50                   | 26 ms                                           | —          |
| Visible p95                   | 54 ms                                           | ≤ 500 ms   |
| Visible max                   | 240 ms                                          | —          |
| Convergence after writes stop | 138 ms                                          | ≤ 5 s      |
| Rejects                       | 0                                               | 0          |
| Visibility timeouts           | 0                                               | 0          |
| Disconnects                   | 0                                               | 0          |
| Submit errors                 | 0                                               | 0          |
| Missing commit streams        | 0                                               | 0          |
| Object-list count mismatches  | 0                                               | 0          |
| Replay errors                 | none                                            | none       |
| Final scene digest            | 1 unique digest                                 | 1          |

Environment: Chromium 159 headless, macOS darwin 27.2.0, Node v26.13.1, 14 CPUs, browser viewport
390 × 844. Browser version, user agent, server URL and demo URL are in the result file.

## Reduction

None in duration or member count: the run achieved the source target of 20 members for the full
five minutes, even though R-22 does not require the 20-member load run of the demo backend. The
browser viewport is the phone layout because that is where the demo exposes the accessible object
list used for visible-latency detection. Asset recovery remains deferred to TASK-76 as the brief
directs.

## Verification

`npm run check` in a disposable copy with the concurrent TASK-76/TASK-80 working-tree files
restored or omitted:

```text
 Test Files  102 passed (102)
      Tests  1261 passed (1261)
```

The collaboration run is not part of `npm run check`.

```text
$ COLLAB_DURATION_MS=300000 npx playwright test \
    -c tools/perf/playwright.config.ts collaboration.perf.ts
  1 passed (5.1m)
```

The shared working tree currently has unrelated TASK-76/TASK-80 edits that fail formatting/lint;
they are outside TASK-78. No files outside `tools/perf/` were changed by this task, and no scratch
copies remain.
