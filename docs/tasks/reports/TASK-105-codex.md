# TASK-105 checkpoint-aware catch-up

R-11 and arch p18 now use the same replay budgets for live publication and WebSocket
catch-up. A normalized commit that exceeds 100 operations or 512 KiB of serialized UTF-8
is committed as one atomic durable sequence. The server verifies the checkpoint, publishes
`reset` and `ready` to live members, and acknowledges the transaction with its original
`ack`. An identical retry replays that receipt.

For catch-up, the server checks commits after the client's same-epoch watermark under
the room lock. It chooses a verified checkpoint at or after the last commit that needs a
reset, then sends the checkpoint URL, the ordered tail after it, and `ready`. When the
available checkpoint is too old, the server verifies the durable prefix and writes
a new one. A watermark after the oversized commit gets ordinary incremental catch-up.
Tombstone restoration continues to use this checkpoint path. The TASK-104 close paths
and problem defaults remain in place.

DISPOSITION closes the order-key item. R-11 stays provisional.

## Tests and mutations

`apps/server/src/order-key-catch-up.test.ts` uses PGlite and real authenticated WebSockets.
The 120-child case crosses the committed client's operation budget. The 3,200-child
case also crosses the byte budget. Each verifies one durable rebalance, live `reset` and
`ready`, the submitter's ACK and ACK replay, the checkpoint, and two ordinary tail
commits. Reconnect from sequence 0 receives the checkpoint and both tail commits.
Reconnect from sequence 2 receives only sequence 3 and `ready`.

The third test simulates one failed checkpoint write. The original ACK remains durable and
catch-up must advance the available checkpoint from sequence 0 to sequence 1. The prior
order-key suite's 3,200-child case now expects acceptance in place of `TOO_LARGE`.

Before the implementation the 120-child reconnect received `commit` at sequence 1, and
the 3,200-child submit returned `TOO_LARGE`. The completed regression suite passed all
three tests unmodified. Each mutation ran independently in the disposable copy and
exited 1 with one failed test.

```sh
npm run test -- apps/server/src/order-key-catch-up.test.ts
```

| Mutation                                                      | Test filter                   | Failure                                                                  |
| ------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------ |
| Send oversized commits on catch-up                            | `3200-child rebalances`       | The reconnect received `commit` at sequence 1 where it expected `reset`. |
| Select a checkpoint without the oversized sequence as minimum | `replaces a checkpoint older` | The reconnect received the stale checkpoint at sequence 0.               |
| Drop the submitter's ACK                                      | `120-child rebalances`        | The sender timed out waiting for its ACK.                                |

## Verification

Both commands exited 0 in a disposable copy of `0f09ee6` with the TASK-105 changes
overlaid. The shared browser harness allocated loopback ports dynamically for the
server and Vite, avoiding ports 4173 and 4174.

```text
$ VITEST_MAX_WORKERS=3 npm run check
Test Files  122 passed (122)
     Tests  1375 passed (1375)

$ npm run e2e:shared -w apps/demo -- --output /tmp/blanco-task105-browser-results
31 passed (1.7m)
```

The full check covered the existing TASK-104 close-code tests. The recovery tests
emit checkpoint failure messages when they exercise deliberately failed writes or
verification.
