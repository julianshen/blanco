# TASK-99 local undo depth

Local undo target selection uses `HISTORY_STACK_LIMIT` from `@blanco/model`, which is
100 for both the local window and the shared stacks. The local test alias references
that constant directly. The window counts ordinary transactions when selecting a
target. Grouped undo follows the selected target's contiguous group.

DISPOSITION records the owner's 2026-12-01 ruling under OD2-06 and R-25. The full
journal backs retry deduplication under hard rule 9.

## Tests and mutations

`packages/local/src/undo-limit.test.ts` directly compares the local window with the
model constant. Its IndexedDB test commits one older change followed by
`HISTORY_STACK_LIMIT` newer moves by the same owner. Each move can be undone, including
the 100th. The 101st is unavailable through both the history port and an explicit
undo submit. After close and reopen, retrying that older change with its original
ID and payload returns the original settlement without advancing the sequence.

The original 200-record implementation failed both new tests. The same test command
ran against each mutation independently in a disposable copy of `ed013cf`.

```text
$ npm run test -- packages/local/src/undo-limit.test.ts
Baseline: 2 passed, exit 0
200: 2 failed, exit 1
  expected 200 to be 100
  expected 'older-than-undo-window' to be null
99: 2 failed, exit 1
  expected 99 to be 100
  expected null to be 'tab:1:1'
```

The 200 mutation exposes the 101st change. The 99 mutation hides the 100th. The
focused run of the new tests, the existing undo tests and the shared copy test
passed all 19 cases. The existing undo test's title and comment now refer to the shared limit.

## Demo copy

The local history port supplies a null target at the boundary. The editor's generic
unavailable reason is “Nothing to undo” (`packages/editor/src/commands.ts`). Shared
boards use “Only your last 100 changes can be undone.” for `expired`
(`apps/demo/src/history-copy.ts`). The wording differs. This was checked in source.
The browser cases in `apps/demo/e2e/stage.test.ts` and `apps/demo/e2e/a11y.test.ts`
exercise local Undo and Redo or keyboard access. The local depth boundary is covered
by Vitest.

## Repository check

Ran from a disposable copy of `ed013cf` with the TASK-99 changes overlaid and the
concurrent TASK-100 work excluded. The command exited 0.

```text
$ VITEST_MAX_WORKERS=3 npm run check
Test Files  115 passed (115)
     Tests  1331 passed (1331)
```
