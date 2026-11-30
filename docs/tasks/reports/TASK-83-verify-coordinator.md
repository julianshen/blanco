# TASK-83 verification (coordinator)

Verdict: verified. OpenCode was running TASK-81, so the coordinator verified.

Clean copy at `6e61b8c` plus the TASK-83 files: `npm run check` (103 files, 1265 tests),
`npm run e2e:shared` (27 passed, including both `shared-activity` cases), `npm run e2e` (178
passed), `npm run e2e:offline` (3 passed), all exit 0.

Existing server tests now filter frames through `withoutActivityNotices`, which removes only
`resource.changed` frames of kind `activity`; every other frame is still asserted exactly, so the
change adapts to the new notice without weakening those tests.

Screenshots reviewed against `docs/design/screens.md` `collab.activity`: author, action and time
per entry with links to affected objects on desktop; the phone sheet for a viewer. They are in
`/private/tmp/blanco-task83-evidence/` and are not kept in the repository.

| Mutation                               | Result                                  |
| -------------------------------------- | --------------------------------------- |
| Activity query not scoped to the board | both TASK-83 server tests fail          |
| Paging cursor ignored                  | the bounded-pages and cursor test fails |

Physical devices are not verified.
