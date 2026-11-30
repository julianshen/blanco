# TASK-80 implementation report

The shared demo now offers Comment and a thread list. Canvas pins project the server's world
positions through the view camera. Placement uses the renderer's hit test for objects and the
registered port geometry for part IDs. The Kanban diagram also places and tracks card pins on its
rendered cards. The overlay stays outside the scene and export pipeline.

The discussion panel uses TASK-79's board-scoped HTTP operations through the session's ResourcePort.
It refreshes when the session reports thread or comment changes and when the connection is ready
again. The editor's scene and view subscriptions track pin positions, and the resource subscription
refreshes the thread data. Each subscription cleans up on unmount. Thread and comment IDs keep
the reply and edit forms stable across refetches.

Owners and editors can resolve or reopen any thread. Commenters can change the state of threads
they started. Authors can edit or delete their own comments. Viewers see the discussion and its pins
with read-only controls. A missing target keeps the server's last world position on the canvas
and the last measured card position in an already mounted Kanban diagram.

On phone, Comment is under More. The thread opens in a bottom sheet with Resolve or Reopen in the
header and the reply form below the scrollable comments. The sheet follows the visual viewport
when the keyboard changes its geometry. The phone screenshot used a Chromium touch viewport.
Physical devices and the physical on-screen keyboard were not verified.

## Interface strings

| Surface          | Strings                                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------------------ |
| Tool and pins    | Comment, Comments, Choose a point or object to place a comment., Cancel                                |
| Accessible names | Comment tools, Place comment on canvas, Open thread, Back to comments, Close comments, Comment actions |
| Panel            | Comments, New comment, Thread, Back, Close, Object deleted, Resolve, Reopen, Resolved                  |
| Compose          | Comment, Post comment, Reply, Post reply, Cancel                                                       |
| Comment actions  | More (accessible name begins “More actions for”), Edit, Delete, Edit comment, Save comment, Edited     |
| Empty and retry  | No comments yet., Empty thread, No comments in this thread., Reload comments                           |

## Browser verification

The new file uses the shared-server fixture. The checked-in shared-server config matches
`shared-server.test.ts` only. The TASK-80 write scope lists the new test file, so the focused
run used a temporary config derived from the checked-in config with absolute test and output
directories and `testMatch: "shared-comments.test.ts"`.

```text
$ npm run e2e:shared -w apps/demo -- --config /private/tmp/blanco-task80-config.MMPcye.mjs --reporter=line
Before implementation:
  2 failed
  Desktop timed out waiting for the Comment button.
  Phone timed out waiting for Comment in the More sheet.

After implementation:
  Running 2 tests using 1 worker
  2 passed (8.5s)
```

The desktop test uses two authenticated browser contexts. It verifies live replies, a focused
composing input across a remote refetch, recovery of missed comments after reconnect, author
edit and delete controls, card movement, and a deletion that preserves the pin location. SVG
exports from the server checkpoints before and after adding discussion are byte-identical.
The phone test verifies touch placement under More, pan projection, 44 px Resolve dimensions,
commenter ownership, and viewer read-only behavior. Both thread panels passed axe with zero
violations. The phone screenshot also required the focused reply and heading to be fully in
the viewport.

- Desktop (1100 × 760) `/private/tmp/blanco-task80-evidence/desktop-comments.png`
- Phone (390 × 844) `/private/tmp/blanco-task80-evidence/phone-comments.png`

The existing shared-server suite and the focused run through the checked-in default demo
Playwright config also passed.

```text
$ npm run e2e:shared -w apps/demo -- --reporter=line
Running 21 tests using 1 worker
21 passed (1.1m)
exit 0

$ npm run e2e -w apps/demo -- shared-comments.test.ts --reporter=line --output /private/tmp/blanco-task80-default-output
Running 2 tests using 1 worker
2 passed (8.0s)
exit 0
```

## Repository check

```text
$ VITEST_MAX_WORKERS=3 npm run check
All matched files use Prettier code style!
eslint . --max-warnings 0
npm run typecheck --workspaces --if-present
Checkpoint verification failed
Test Files  102 passed (102)
Tests       1261 passed (1261)
Duration    35.66s
exit 0
```

The checkpoint diagnostic came from the recovery tests.
