# TASK-82 implementation report

Shared boards now show named versions newest first, with the author and creation time. Owners
and editors can create a version when the board is synced. Owners can select Restore, inspect
the objects and assets that would change, and confirm. The confirmation posts the epoch and
sequence returned by that preview. A 409 clears the confirmation and offers Preview again.

The preview compares the checkpoint at the selected version with a synced local snapshot at the
preview's exact watermark. It includes the public change from closing a saved workshop round.
The list refreshes when opened, after a create or restore, and on demand. The existing server
does not broadcast named-version creation. The host uses the existing session's epoch barrier
and Drafts UI. The restore notice appears when that session installs a later epoch, including
after reconnection. The server keeps the pre-restore snapshot as Before restore.

The operation table, typed bodies, JSON Schema, and generated OpenAPI now describe the existing
list, create, preview, and restore responses. The create request preserves the optional name and
optional body. The reference server uses the shared types with the same restore behavior.

Phone Versions is under More and opens as a bottom sheet. The browser tests check the sheet
position, 44 × 44 px button targets, and accessible controls. Both panels passed axe. Physical
devices and their on-screen keyboards were not verified.

## Browser evidence

- Desktop restore preview (1100 × 760) `/private/tmp/blanco-task82-evidence/desktop-versions.png`
- Phone versions list (390 × 844) `/private/tmp/blanco-task82-evidence/phone-versions.png`

The desktop case uses three independent sessions. Yuki creates a version, Ian and the viewer
read it, and the viewer has no create or restore controls. Ian previews a text change and an
uploaded PNG. After Yuki writes again, the original confirm sends the original preview's
watermark and receives 409. A fresh preview gets the new sequence and succeeds. The viewer sees
the restored card and notice while still connected. Yuki reconnects and gets the same restored
card and notice, and the offline title appears in Drafts without a new submit. Previewing Before
restore shows the newer title and the image retained in the old snapshot.

## Commands and output

```text
$ npm run test -- contracts-draft/verify.test.ts -t TASK-82   # before the contract
Error: No schema at http.schema.json#/$defs/listVersionsResponse
1 failed

$ npm run e2e:shared -w apps/demo -- shared-versions.test.ts --output /tmp/blanco-task82-red
2 failed
Desktop timed out waiting for Versions.
Phone timed out waiting for Versions under More.

$ npm run e2e:shared -w apps/demo -- shared-versions.test.ts -g phone --output /tmp/blanco-task82-notice-red
1 failed
Expected the version notice to be empty on first load. It showed “A version was restored”.

$ WRITE_OPENAPI=1 npm run test -- contracts-draft/verify.test.ts -t openapi.json
1 passed
$ npx prettier --write contracts-draft/openapi.json

$ npm run test -- contracts-draft/verify.test.ts
133 passed

$ VITEST_MAX_WORKERS=3 npm run check
All matched files use Prettier code style!
eslint . --max-warnings 0
npm run typecheck --workspaces --if-present
Checkpoint verification failed
Test Files  102 passed (102)
Tests       1262 passed (1262)
Duration    53.74s
exit 0

$ npm run e2e:shared -w apps/demo -- --output /tmp/blanco-task82-shared-final
Running 25 tests using 1 worker
25 passed (1.3m)
exit 0

$ npm run e2e:shared -w apps/demo -- shared-versions.test.ts --output /tmp/blanco-task82-final
2 passed (7.5s)
exit 0
```

The checkpoint diagnostic came from the recovery tests. The default demo command in the working
tree encountered another Vite dev process's project lock. The default suite was rerun in a
disposable copy. The shared suite ran in the working tree.

```text
$ npm run e2e -w apps/demo -- --output /tmp/blanco-task82-demo-output
Working tree: Vite refused to start because another dev process held the project lock.

Disposable copy:
Running 178 tests using 1 worker
178 passed (2.0m)
exit 0
```

## Mutation evidence

Each row changed one behavior in a disposable copy. All 18 listed regressions produced one
targeted failure with exit 1. The browser mutations used
`npm run e2e:shared -w apps/demo -- shared-versions.test.ts -g "<desktop or phone test>"`.
The schema mutation used `npm run test -- contracts-draft/verify.test.ts -t TASK-82`.

| Mutation                                                  | Observed failure                                                 |
| --------------------------------------------------------- | ---------------------------------------------------------------- |
| Deny the editor's create control                          | Yuki's Version name field was absent.                            |
| List in server order                                      | The earlier version appeared first after reopening the panel.    |
| Drop the author's name                                    | Ian's list no longer showed Yuki as author.                      |
| Render Restore for editors                                | Yuki saw one Restore button where the test expected zero.        |
| Restore immediately from the row                          | No preview request arrived.                                      |
| Omit the object diff                                      | The Changed objects list was absent.                             |
| Omit the asset diff                                       | The Changed assets list was absent.                              |
| Send the current board watermark instead of the preview's | The stale confirmation returned 200 where the test expected 409. |
| Break the Preview again action                            | No fresh preview response arrived.                               |
| Pin the wrong pre-restore checkpoint                      | Previewing Before restore lacked the newer card title.           |
| Suppress reset broadcast                                  | The owner's board kept the newer card title.                     |
| Suppress the later-epoch notice                           | The connected viewer's notice remained empty.                    |
| Skip old-epoch draft isolation                            | Yuki had no Drafts review action after reconnecting.             |
| Remove Versions from phone More                           | Tapping Versions under More timed out.                           |
| Shrink phone controls to 24 px                            | The button height check failed against the 44 px minimum.        |
| Move the phone sheet to the top                           | The bottom sheet position check failed.                          |
| Insert a visible image without an accessible name         | axe reported `image-alt`.                                        |
| Make `expectedSeq` optional on restore                    | The schema accepted a restore payload missing its sequence.      |

The browser screenshots were retained and the disposable copies were deleted.
