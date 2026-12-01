# TASK-88 shared Undo and Redo

The shared adapter reads the current actor's Undo and Redo targets and revision from
`GET /api/v1/boards/{boardId}/history/me`. It requests fresh heads on room readiness, after
applying same-actor commits from either tab, and on its own history ack or rejection. A read
is cancelled when a newer read, a disconnect, a role change to read-only, or a new epoch makes
it obsolete. The adapter checks the board, actor, epoch, revision, and sequence watermark
before exposing a target. The controls wait for the room prefix and the tab's outbox to settle.
There is no polling.

A shared history command sends the action, target and `expectedRevision` as a typed `SubmitTxn`.
Reload preserves the entire submitted payload for an unresolved history command. A server
`CONFLICT` settles the command and shows the server's message while the client refreshes
its heads. A new command requires another user action. Existing feedback still shows the
fields and reasons skipped by a partial or no-op undo.

The host supplies an authenticated history reader. The history port extension lives in the
shared-client package. The common session contract and local history needed no edits.
TASK-87's server and contracts needed no rework.

## Verification

- R-25 and C-04 cover history availability, revision and sequence ordering, role changes,
  the conflict message, and the absence of an automatic retry after conflict.
- T-03 and T-06 cover ready, reconnect and epoch reset, same-actor and unrelated commits,
  ack before commit, rejection, and replay of an unresolved request with its original wire
  payload.
- In TR-46 T4, Ian moves TR-46, Yuki edits its acceptance text, and Ian reloads and undoes
  the move. The card returns to In Progress with Yuki's edit. Ian then moves the card in
  his desktop tab and undoes it in a second, phone-sized tab. The desktop Redo button
  updates without a reload. After Vera moves the card to Backlog, Ian's undo leaves it there
  and reports that a newer transaction changed the pose. A named restore clears both history
  controls and shows the restore reason in both tabs.
- The TASK65-03 unit test verifies protocol 2 Undo and Redo submits. The TASK65-05 shared
  browser test adds, undoes, and redoes the first sticky.

Before implementation, the four initial R-25 unit tests failed. The ready test saw zero
history reads and the other three reported `No history read`. The new browser case failed
at `expect(undo(ian)).toBeEnabled()` after Ian reloaded. During development, the reconnect
regression separately showed that revision 7 could replace revision 8 in the same epoch.
The adapter now retains the newest accepted revision across reconnects within that epoch.

### Check output

```text
$ VITEST_MAX_WORKERS=3 npm run check
All matched files use Prettier code style!
ESLint and workspace typecheck passed.
Test Files  106 passed (106)
     Tests  1287 passed (1287)

$ npm run test -- tools/types/public-types.test.js
Test Files  1 passed (1)
     Tests  23 passed (23)

$ npm run e2e:shared -w apps/demo -- --output /tmp/blanco-task88-shared-final
28 passed (1.7m)

$ npm run e2e -w apps/demo -- --output /tmp/blanco-task88-default-results
183 passed (1.9m)

$ npm run e2e:offline -w apps/demo -- --output /tmp/blanco-task88-offline-results
3 passed (3.2s)
```

The public type check verified hard rule 2. The root test output included the expected
`Checkpoint verification failed` recovery-test diagnostic. Ports 4173 and 4174 were already
in use, so the default and offline suites ran in a temporary copy at ports 4188 and 4189.
Only the copy's Playwright config and two default-suite URLs were adjusted for those ports.

### Mutation tests

Each mutation was applied by itself in a temporary copy. The three targeted tests passed in
the unmodified copy. Each mutation produced one assertion failure and exit code 1.

| Mutation                                         | Test selector for `npm run test -- packages/shared-client/src/shared-adapter.test.ts -t` | Failing assertion                                                 |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Refresh on ready only along the room commit path | `ready and own-actor`                                                                    | Expected two history reads, received one.                         |
| Accept lower revisions                           | `discards lower revisions`                                                               | Expected no target, received `older-revision`.                    |
| Drop the unresolved outbox gate                  | `outbox is unresolved`                                                                   | Expected no target, received `local-edit` while its ack was held. |

### Browser evidence

Chromium desktop and a 390 × 844 emulated touch viewport. Physical devices were not verified.

- Desktop, enabled Undo — `/private/tmp/blanco-task88-review-evidence/desktop-history-enabled.png`
- Desktop, both controls unavailable — `/private/tmp/blanco-task88-review-evidence/desktop-history-unavailable.png`
- Phone, enabled Undo — `/private/tmp/blanco-task88-review-evidence/phone-history-enabled.png`
- Phone, both controls unavailable — `/private/tmp/blanco-task88-review-evidence/phone-history-unavailable.png`

### Undrawn copy (R-15)

- `expired` shows “Earlier undo history expired”.
- `new-epoch` shows “Undo history was cleared when the board was restored”.
- `CONFLICT` passes through the authority's existing “History changed. Refresh and try again.”

The design-system Copy table has no entries for these messages. The `empty` reason uses the
ordinary disabled state without a message.

## Review follow-up

- **Shared header.** A browser probe in an untouched source copy of main at `99a889c` reproduced
  the overlap at 1100 × 760 with Vera and Yuki connected and “A version was restored” visible.
  The Comment button occupied x=394.81–483.67 and y=9.69–53.69. Both 32 × 32 avatars lay inside
  that box. The probe screenshot is
  `/private/tmp/blanco-task88-review-evidence/main-before-task88.png`.
  The TASK-88 notice row was absent in this run. The demo header had a zero flex basis,
  which let its contents spill into neighboring controls. The header now reserves room for its
  contents and the controls can wrap. The desktop history notice can share a row with other
  controls. The phone notice still takes a full row.
- **Regression.** The TR-46 browser test measures the visible shared header elements with both
  notices and both avatars present. Before the fix it reported Save state overlapping
  Connection state and both avatars overlapping Comment. The test now also checks
  “Nothing was undone. Position · A newer transaction changed this field”.
- **Undo copy.** The raw field interpolation predates TASK-88 and is present in `584883e`.
  Board Chrome now renders the wire key `pose` as “Position” in its Undo and Redo feedback.
  The React test verifies the label in both no-op and partial outcomes.
- **Browser URL.** The Search and Sections phone tests read Playwright's `baseURL` fixture.
  The test files required no port edits in the verification copy.

```text
$ npm run test -- packages/react/src/chrome.test.tsx
Before the fix: 1 failed, 7 passed. The no-op still displayed "pose".
After the fix: 8 passed.

$ VITEST_MAX_WORKERS=3 npm run check
Prettier, ESLint, and workspace typecheck passed.
Test Files  106 passed (106)
     Tests  1287 passed (1287)

$ npm run e2e:shared -w apps/demo -- --output /tmp/blanco-task88-review-shared-final-results
28 passed (1.8m)

$ npm run e2e -w apps/demo -- --output /tmp/blanco-task88-review-default-results
183 passed (2.1m) on port 4193, including both phone tests

$ npm run e2e:offline -w apps/demo -- --output /tmp/blanco-task88-review-offline-results
3 passed (4.6s) on port 4194
```
