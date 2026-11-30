# TASK-82 verification (coordinator)

Verdict: verified. OpenCode was running TASK-81, so the coordinator verified.

Clean copy at `b391c6d` plus the TASK-82 files: `npm run check` (102 files, 1262 tests),
`npm run e2e:shared` (25 passed, including both `shared-versions` cases), `npm run e2e` (178
passed), `npm run e2e:offline` (3 passed), all exit 0.

Screenshots reviewed against `docs/design/screens.md` `collab.versions`: the desktop restore
preview lists changed objects and assets with Back and Confirm restore; the phone sheet lists
named versions with author and time. Screenshots are in `/private/tmp/blanco-task82-evidence/`
and are not kept in the repository.

| Mutation                                                      | Result                  |
| ------------------------------------------------------------- | ----------------------- |
| Confirm sends the session's live watermark, not the preview's | one versions case fails |
| Editors get Restore                                           | one versions case fails |

Known gap: the server does not announce a new named version, so another member's list refreshes
when opened or on Refresh, not live. Physical devices are not verified.
