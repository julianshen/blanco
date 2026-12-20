# TASK-174: Test follow-ups from TASK-172 (R5-N)

These are the minor verifier findings from PR #52. They change tests only, not app code.

- **Base:** `main` at `efc39e7`. **Branch:** `task/174`. **Report:** `docs/tasks/reports/TASK-174-<agent>.md`.

## What to do

1. **Update button gap.**
   - The start-page "Update available" button sits a `space/2` gap from the status text (TASK-172 item 5), but no test checks the gap.
   - Assert in the start-page browser test that the computed gap equals the theme's `space.2` value, read from `@blanco/theme` rather than written as 8.
   - Mutation-check it: change the gap and show the test fails.
2. **Offline test viewport.**
   - The offline "Update available" test in `apps/demo/e2e/offline.test.ts` runs at 390 px wide without saying so.
   - Set the viewport explicitly in the test, or name it in the test title, so a change to the project default can't silently change what it covers.
3. **Shared `scrollIntoView` stub.**
   - `Element.prototype.scrollIntoView` is stubbed only in `apps/demo/src/export-dialog.test.tsx`.
   - Move the stub into the demo's Vitest setup file (create one through the demo's Vitest config if none exists), and remove the local copy.
   - Every demo unit test must still pass.

## Evidence

- Test logs for each item.
- The mutation result for item 1.
- A note that rendering is unchanged.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts. Inline lint and type overrides are switched off. The hard rules in `CLAUDE.md` apply.
- **friday is gone. Work on the Mac in your own worktree:**
  - create it with `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t174 -b task/174 origin/main`, then `npm ci` inside it;
  - never edit or switch branches in `~/prj/blanco` itself, which other agents share;
  - delete only your own worktree.
- **Full gate:** `npm run check` and all three browser suites, with no retries.
  - Run a browser suite only when port 4173 is free; another agent's gate may be running, so wait for it.
  - Stop your own servers afterwards.
  - Put the tested SHA at the top of each log.
- Commit on `task/174` only, and never push.

Reply `DONE task/174 <sha>` or `PARTIAL task/174 <sha>`.
