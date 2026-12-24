# TASK-183: Tests for the reload barrier (R7-D)

The reviews of TASK-181 (#67) found behaviour that works today but that no test guards. This task adds those tests. It changes tests only. If a test exposes a bug, stop and reply `PARTIAL` with the failing case; do not fix product code here.

- **Base:** `origin/main` after TASK-182 merges. **Branch:** `task/183`. **Report:** `docs/tasks/reports/TASK-183-<agent>.md`. **Evidence:** `/tmp/blanco-task183-evidence/`.

## Tests

Each test must fail when the line it guards is removed. Show the mutation runs.

1. `discardStaged` in `packages/local/src/assets.ts`: an asset already in the scene is kept and stays readable. An unattached one is released, and `prepareReload` then succeeds. Use the real local adapter.
2. Dismiss on a real local board, without a mocked session.
3. The re-pick guard, as a unit test.
4. The tab-only refusal from inside a board (`protectTemporaryBoards` in `apps/demo/src/index.tsx`).
5. One test for each unapplied-input marker that has none: connector endpoints, custom colour, link dialog, Move by, board title, comment reply, bound fields, the scalar property field and the Rack mount fields.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off.
- Work on the Mac in your own worktree: `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t183 -b task/183 origin/main`, then `npm ci` inside it. Never edit or switch branches in `~/prj/blanco`.
- Commit on `task/183` only, and never push.
- **Gate:** `npm run check`, then the three browser suites one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log, and run them on the committed tree. Report every failure you saw, including ones that passed on a rerun.

Reply `DONE task/183 <sha>` or `PARTIAL task/183 <sha>` with the reason.
