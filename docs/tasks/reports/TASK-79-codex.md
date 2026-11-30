# TASK-79 implementation report

The reference server now supports board-scoped comment threads and advertises the `comments`
capability. HTTP writes recheck membership and role under the room lock before applying a
change. A commenter can resolve or reopen a thread they started. Owners and editors can change
any thread's state. Every role with write access can edit or delete only its own comments.

Thread and comment creation store the resource and idempotency receipt atomically in PGlite.
Replays use the same response and IDs, and a changed payload produces `ID_REUSE`. Both IDs
in a nested comment URL are scoped to the requested board. After member removal, even a request
with an earlier idempotency key must pass the current membership check.

Successful writes send only `resource.changed` with the kind and ID to sockets in the affected
room. The initial thread and its first comment each get a notice. A position or missing-status
change also emits a thread notice. Replays produce no new notice.

## HTTP bodies [draft]

| Operation        | Request                                                | Response                                                      |
| ---------------- | ------------------------------------------------------ | ------------------------------------------------------------- |
| `listThreads`    | —                                                      | `listThreadsResponse` with threads and their visible comments |
| `createThread`   | `createThreadRequest` with `anchor` and initial `body` | `threadResponse` with the new thread and first comment        |
| `setThreadState` | `setThreadStateRequest` with boolean `resolved`        | `threadResponse` with the updated thread                      |
| `createComment`  | `commentWriteRequest` with `body`                      | `commentResponse` with the new comment                        |
| `editComment`    | `commentWriteRequest` with `body`                      | `commentResponse` with the edited comment                     |
| `deleteComment`  | —                                                      | `deleteCommentResponse` with `commentId`                      |

- Anchors are `{kind: "point", at: {x, y}}`, `{kind: "node", nodeId}`, or
  `{kind: "part", nodeId, partId}`. The response carries `lastWorld` and `targetMissing`.
  Node anchors use the node center. Part anchors use the mean local position of trusted
  shape ports with that `partId`. Top-level and ancestor transforms put the pin in world
  coordinates. An unresolved target on creation returns 404.
- A scene commit saves any changed pin positions in the same database transaction. When a
  target disappears, the server keeps the last position and marks it missing. Restoring the
  canvas recalculates the pins for the restored scene and preserves discussion IDs, bodies,
  authorship, and resolution state.
- Comment bodies are nonblank plain text. IDs are server-assigned. Timestamps are epoch
  milliseconds. Unedited comments have `editedAt: null`, and open threads have
  `resolvedAt: null`. Deleted comments are omitted from the list. The list orders each
  collection by creation time with ID as a tiebreaker. Creates return 201 and the other
  successful operations return 200. The create routes require `Idempotency-Key`.
- The draft schema uses the existing `threads` and `comments` columns. The server-side
  contract and routes are in scope. Client integration and UI are a later task.

## Mutation evidence

Each row changed one behavior in a copy outside the working tree. Its targeted Vitest command
failed with exit 1, and the copy was put back to baseline before the next mutation.

| Control                                                      | Observed failure                                                    |
| ------------------------------------------------------------ | ------------------------------------------------------------------- |
| Allow fields from the point anchor on a node anchor          | The schema accepted a mixed anchor.                                 |
| Allow viewer writes                                          | A viewer created a thread.                                          |
| Ignore thread ownership for commenters                       | A commenter resolved another author's thread.                       |
| Apply commenter ownership restrictions to owners and editors | A privileged actor could no longer resolve another author's thread. |
| Skip comment authorship                                      | A nonauthor received success instead of 403.                        |
| Authorize missing membership                                 | A removed member could list threads.                                |
| Omit board scope on thread lookup                            | A foreign thread ID returned success instead of 404.                |
| Use the first comment instead of the requested in-thread ID  | A cross-room comment ID returned success instead of 404.            |
| Accept a create without an idempotency key                   | The request returned 201 instead of 400.                            |
| Ignore recorded create receipts                              | A concurrent retry returned 503 instead of replaying 201.           |
| Ignore the persisted payload digest                          | A changed replay returned the old thread instead of `ID_REUSE`.     |
| Freeze a moving anchor                                       | Its stored world position failed to follow the node.                |
| Omit the missing flag                                        | The deleted target remained marked present.                         |
| Reset an unresolved pin's position to the origin             | The deleted target lost its last world position.                    |
| Ignore the stable part ID                                    | An unknown part anchor was accepted.                                |
| Clear comments during restore                                | Replies disappeared after restoring the canvas.                     |
| Suppress resource notices                                    | The room got no change frames.                                      |
| Broadcast resource notices to every socket                   | A different room got six change frames.                             |
| Put comment content in a notice                              | The frame failed its wire schema.                                   |

## Verification

```text
$ npm run test -- apps/server/src/comments.test.ts contracts-draft/verify.test.ts -t 'TASK-79'
Before implementation: 7 failed. The schema was absent, five HTTP tests returned 404,
and the initial node fixture timed out waiting for its scene ACK. The fixture now
uses the registered shape defaults.

$ WRITE_OPENAPI=1 npm run test -- contracts-draft/verify.test.ts -t 'openapi.json'
1 passed
$ npx --no-install prettier --write contracts-draft/openapi.json

$ npm run test -- apps/server/src/comments.test.ts contracts-draft/verify.test.ts
Test Files  2 passed (2)
Tests       139 passed (139)
exit 0
```

```text
$ VITEST_MAX_WORKERS=3 npm run check
Workspace first run: format passed. ESLint exited 1 with five errors in the concurrent
tools/perf/collaboration.perf.ts file.

$ VITEST_MAX_WORKERS=3 npm run check  # disposable snapshot without that in-progress file
All matched files use Prettier code style!
eslint . --max-warnings 0
npm run typecheck --workspaces --if-present
Checkpoint verification failed
Test Files  102 passed (102)
Tests       1261 passed (1261)
exit 0
```

```text
$ VITEST_MAX_WORKERS=3 npm run check  # workspace retry after the concurrent file changed
All matched files use Prettier code style!
eslint . --max-warnings 0
npm run typecheck --workspaces --if-present
Checkpoint verification failed
Test Files  102 passed (102)
Tests       1261 passed (1261)
Duration    115.08s
exit 0
```

The checkpoint diagnostic came from recovery tests. All 19 mutation controls failed at their
targeted assertions. The disposable copy was deleted.
