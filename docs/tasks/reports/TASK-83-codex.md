# TASK-83 implementation report

The shared-board Activity panel shows the author, action, time and affected objects. Opening an
object selects it and focuses its registered diagram control or centers the canvas on it. Deleted
objects show their ID and “Object deleted”. Load more follows the server cursor. A live notice
or reconnect starts a fresh first page. The desktop inspector and phone object sheet show the
latest author for the selected object, including after reloading the board and when that action
is older than the first activity page.

Commits, named-version creation and successful restores write their activity metadata in the
same database transaction as the underlying change. A replayed write produces no new activity
row or notice. Activity notices carry only kind and ID and go to the affected room. Named-version
creation also sends a version notice, which refreshes an already open Versions panel.

## Draft response

`GET /boards/{boardId}/activity?after=` returns `{ entries, next }`. The first request uses an
empty `after`, and later requests pass the returned opaque cursor. `next` is null on the last
page. Results follow durable insertion order, newest first, with at most 25 entries per page.
The optional `objectId` filter gives the inspector a bounded lookup under the same membership
check. Unauthenticated requests return 401 and nonmembers receive 404.

| Field         | Value                                             |
| ------------- | ------------------------------------------------- |
| `id`          | Stable activity ID                                |
| `actor`       | Actor ID and display name                         |
| `at`          | Epoch milliseconds                                |
| `kind`        | `commit`, `restore`, or `version`                 |
| `affected`    | Object IDs, including deleted IDs                 |
| `outcome`     | `applied`, `partial`, or `noop`                   |
| `description` | The optional submitted commit history description |

The feed contains no scene payload, comment body, asset bytes or version name. Legacy audit
rows use the demo name or actor ID, and read the stored commit description when available.
Older discussion and commit/recovery tests now scope their exact frame arrays to the resources
or protocol ordering they test. The activity test asserts the new notice arrays independently.

## Browser evidence

- Desktop (1100 × 760) `/private/tmp/blanco-task83-evidence/desktop-activity.png`
- Phone (390 × 844) `/private/tmp/blanco-task83-evidence/phone-activity.png`

The desktop case opens Activity before Yuki moves a card, follows the card link in the diagram
and on the canvas, verifies attribution after reload, and observes a named version arrive in
an already open peer panel. The phone case opens Activity under More, follows the cursor to the
seed commit, and shows its author in the object sheet. Both activity panels passed axe.
Physical devices were not verified.

## Commands and output

```text
$ npm run test -- apps/server/src/activity.test.ts
Before implementation: 2 failed; activity returned 404 instead of 200.

$ npm run e2e:shared -w apps/demo -- shared-activity.test.ts --output /tmp/blanco-task83-red
Before implementation: 2 failed; Activity was absent on desktop and under phone More.

$ npm run e2e:shared -w apps/demo -- shared-activity.test.ts -g phone --output /tmp/blanco-task83-phone-red
1 failed before the phone inspector added the latest-author row.

$ WRITE_OPENAPI=1 npm run test -- contracts-draft/verify.test.ts -t openapi.json
1 passed
$ npx prettier --write contracts-draft/openapi.json

$ npm run test -- apps/server/src/activity.test.ts contracts-draft/verify.test.ts
136 passed

$ VITEST_MAX_WORKERS=3 npm run check
All matched files use Prettier code style!
eslint . --max-warnings 0
npm run typecheck --workspaces --if-present
Checkpoint verification failed
Test Files  103 passed (103)
Tests       1265 passed (1265)
Duration    39.19s
exit 0

$ npm run e2e:shared -w apps/demo -- --output /tmp/blanco-task83-shared-output
27 passed (1.7m)

$ npm run e2e:shared -w apps/demo -- shared-activity.test.ts --output /tmp/blanco-task83-final
2 passed (8.6s)

$ npm run e2e -w apps/demo -- --output /tmp/blanco-task83-demo-output
Workspace: Vite refused the project lock held by another dev server.
Disposable copy: 178 passed (1.9m)
```

The checkpoint diagnostic came from the recovery tests. The first check found 17 exact frame
assertions that included the new resource notices. The final check passed after scoping those
assertions while keeping the order of the commit, acknowledgement and recovery frames.

## Mutation evidence

Each of the 25 mutations ran individually in a disposable copy and produced a targeted test
failure with exit 1. Server and schema mutations used `npm run test -- <test file> -t <case>`.
Browser mutations used `npm run e2e:shared -w apps/demo -- shared-activity.test.ts -g <case>`.

| Mutation                                          | Observed failure                                                            |
| ------------------------------------------------- | --------------------------------------------------------------------------- |
| Change the commit audit kind                      | The feed no longer identified the write as a commit.                        |
| Skip the version audit write                      | The version entry was absent.                                               |
| Skip the restore audit write                      | The restore entry was absent.                                               |
| Drop the submitted history description            | The commit row omitted “Add rectangle”.                                     |
| Include a scene field                             | Response schema validation rejected the metadata leak.                      |
| Return the lookahead row                          | The first page returned 26 entries instead of 25.                           |
| Reverse the cursor comparison                     | The second page did not contain only the oldest entry.                      |
| Ignore the object filter                          | The inspector query returned unrelated objects.                             |
| Drop the board filter                             | A second board's empty feed included the first board's entries.             |
| Check board existence without checking membership | A foreign viewer got 200 instead of 404.                                    |
| Fan out resource notices to all sockets           | The other room received an activity notice.                                 |
| Suppress the commit's activity notice             | The same-room array lacked both commit notices.                             |
| Suppress the named-version notice                 | The already-open peer Versions panel never showed the new name.             |
| Ignore version notices in the client              | The already-open peer Versions panel never showed the new name.             |
| Ignore activity notices in the client             | The open feed never showed Yuki's move.                                     |
| Skip canvas focus                                 | The link did not focus the Whiteboard.                                      |
| Clear selection on object link                    | The diagram did not focus the moved card.                                   |
| Omit the deleted object message                   | The deleted ID had no “Object deleted” status.                              |
| Hide the author in the inspector                  | The selected card did not show “Latest author: Yuki”.                       |
| Load the first page again                         | Load more appended duplicate entries instead of returning 26 distinct rows. |
| Remove Activity from More                         | The phone could not find the action.                                        |
| Shrink activity targets to 24 px                  | The phone target size fell below 44 px.                                     |
| Position the phone sheet at the top               | The bottom sheet position assertion failed.                                 |
| Add an image without alternative text             | axe reported `image-alt`.                                                   |
| Allow a 26-entry page in the schema               | The negative response schema case was accepted.                             |

The screenshots were retained and the disposable copies were deleted.
