# TASK-87 and TASK-88 coordinator verification

Clean copy of `99a889c` plus the TASK-87 and TASK-88 working-tree files, committed together so
the shared suite is green at the commit (TASK-87 alone fails the TASK65-05 Undo case because the
client did not yet send `expectedRevision`).

## Runs

- `npm run check`: 106 files, 1287 tests passed.
- `npm run e2e:shared -w apps/demo`: 28 passed.
- `npm run e2e -w apps/demo`: 183 passed. `npm run e2e:offline -w apps/demo`: 3 passed. Both ran
  with the copy's two Playwright configs moved to ports 4193 and 4194, because 4173 and 4174 were
  held by another project's Vite servers. The test files themselves needed no port edits after
  the baseURL fix.
- Coordinator mutation: removing the own-actor commit trigger for the heads refetch
  (`if (becameLive || ownCommit)` to `if (becameLive)`) failed the R-25 browser case at
  `expect(redo(ian)).toBeDisabled()`. Restored afterwards.
- No new lint or type suppressions in the diff.

## Review findings

1. Desktop header: presence avatars drew over the Comment button. Reproduced on main before
   TASK-88 (`main-before-task88.png`), fixed here with a header wrap and a bounding-box assertion
   in the R-25 browser case.
2. Undo feedback showed the raw wire key `pose`; it predates TASK-88 and now reads "Position".
   Other field keys are still shown raw; a label map is a follow-up.
3. Search and Sections phone tests hardcoded port 4173; they now use the configured baseURL.
4. OpenCode's independent review (`TASK-87-review-opencode.md`) found that an identical retry
   after the author is demoted gets `PERMISSION_DENIED` instead of the stored receipt. That
   ordering predates TASK-87. It is left for an owner decision and a follow-up task.

Evidence screenshots: `/private/tmp/blanco-task88-review-evidence/`. Phone checks were Chromium
emulation only; physical devices were not verified.
