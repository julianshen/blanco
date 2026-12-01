# TASK-103 authority order keys

R-11 and OC-03 bring order-key selection into the authority. The trusted transaction
pipeline checks the submitted operations and expands plugin plans. The authority resolves
placements against the order established by preceding operations and runs final domain checks
on the normalized scene. The commit contains the chosen keys. The ACK identifies the durable
sequence.

## Order resolution

- A free proposal within the named bounds is kept. A collision chooses a free fractional key
  between the named neighbours using `keyBetween`. If either named neighbour has left the parent
  or been removed, the placement goes after the final sibling.
- Equal or exhausted bounds and chosen keys longer than 32 characters can trigger a rebalance.
  The authority sorts the siblings by `compareOrder`, spaces keys across the target parent's
  existing order, and writes the changes in the same transaction. Locked siblings retain their
  lock and placement except for the key. When reversed hints cannot both be satisfied, the
  rebalance uses the requested predecessor as the insertion point.
- `node.add` carries `node.order` and has no `between` hints. Its valid short keys can tie
  and sort by ID. Existing ties survive ordinary placements that keep a node's key and parent.
- The client submission cap stays at 100 operations. Server-generated operations can exceed it.
  Durable replay and history inverses accept the expanded operation count.

## Tests

`apps/server/src/order-key.test.ts` uses two authenticated WebSocket clients and a PGlite
checkpoint fixture. It covers a free key, two editors proposing the same key at the same
watermark, a removed or moved neighbour in the same transaction, equal bounds, an exhausted
32-character prefix, and locked and unrelated siblings. The 120-child fixture checks one
durable commit, a checkpoint, live `reset` and `ready`, and the submitter's ACK. The 3,200-child
fixture checks rejection before the ordinary transaction is committed. A separate one-operation
test checks the exact 512 KiB UTF-8 boundary independently of the operation count.

Before the implementation, all seven initial tests failed. The server kept the conflicting
proposal, failed to append after a missing neighbour, emitted no rebalance ops, and
published large cases as an ordinary commit.

## Mutations

Each mutation ran independently in the disposable copy. The baseline command passed all
eight tests. Each filtered mutation exited 1 with one failed test.

```sh
npm run test -- apps/server/src/order-key.test.ts
```

| Mutation                                                 | Test filter                         | Failure                                                                  |
| -------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------ |
| Use the proposed key unconditionally                     | `normalizes a concurrent collision` | The second editor's key remained `aa`.                                   |
| Return the original placement when rebalancing is needed | `for a equal gap`                   | The commit contained one placement instead of multiple operations.       |
| Reverse the sibling sort before rebalancing              | `for a equal gap`                   | Sibling order became `tail, right, left` instead of `left, right, tail`. |

## Oversized recovery deferred

TASK-104 owns `apps/server/src/ws.ts`. When a reset is not already required, the working-tree
implementation rejects commits above 512 KiB with `TOO_LARGE` before writing them.
Rebalances below the byte limit
that exceed the committed client's 100-op replay budget are committed atomically and sent as
a verified checkpoint reset to live peers. An incremental reconnect across one of those
commits can still receive the expanded commit first. The committed client requests a
checkpoint when it cannot apply that commit.

To finish R-11 recovery, catch-up must identify commits beyond either replay budget, fetch
the verified checkpoint at or after the last such sequence, and send `reset`, the remaining
tail and `ready`. The live publisher can then accept over-limit commits and use the same
checkpoint path with the original ACK. A disposable-copy candidate proved both the 120-
and 3,200-child cases across live delivery and an older same-epoch watermark, with one
durable commit in each case. The working-tree change to `ws.ts` awaits coordination.
DISPOSITION records the remaining work and R-11 stays provisional.

## Verification

The working-tree implementation was checked in a disposable copy of `dfb5128` with
the TASK-103 files overlaid and TASK-104 excluded. The shared browser harness allocated
loopback ports dynamically, leaving 4173 and 4174 available to their existing users.
Both commands exited 0.

```text
$ VITEST_MAX_WORKERS=3 npm run check
Test Files  119 passed (119)
     Tests  1350 passed (1350)

$ npm run e2e:shared -w apps/demo -- --output /tmp/blanco-task103-browser-final
31 passed (2.0m)
```

The separate candidate with checkpoint-aware catch-up passed the same full gates
(1,350 tests and 31 shared browser tests).
