# TASK-86b R-25 owner ruling

Recorded the owner's 2026-12-01 six-point ruling verbatim in
[accepted R-25](../../specs/revisions.md#r-25-shared-undo-history).

The [narrowed proposal](../../proposals/undo-history.md) uses existing frames to trigger
refetches of the signed-in actor's current-epoch history. It records the 100-entry limit per
actor per stack, the verified same-epoch reset for deletion undo, and Workshop compensation
for `blanco.workshop.vote` within the voting deadline. Standalone text inverses are outside scope.
The approved order is contract in one commit, server heads and client refetch with TR-46 T4,
then Workshop compensation.

The [review disposition](../../reviews/DISPOSITION.md) marks cross-tab history and Workshop
vote compensation “ruled, R-25”. The dedicated deletion restore operation remains open and
is marked “deferred under R-25”. This change is documentation only.

## Verification

```text
$ VITEST_MAX_WORKERS=3 npm run check
All matched files use Prettier code style!
eslint . --max-warnings 0
npm run typecheck --workspaces --if-present
Checkpoint verification failed
Test Files  106 passed (106)
Tests       1274 passed (1274)
Duration    36.38s
exit 0
```

The checkpoint message came from the recovery tests. The six ruling points matched the brief
verbatim after removing Markdown list indentation. The final report, proposal and accepted
revision passed Prettier.
