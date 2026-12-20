# TASK-175: Round 5 follow-ups from #55 and #56 (R5-O)

These are the minor findings left over from PRs #55 (TASK-173) and #56 (TASK-174). Two flaky browser tests, two missing checks, and small tidying. No visible change is intended except item 6.

- **Base:** `main` at `e3382c5`. **Branch:** `task/175`. **Report:** `docs/tasks/reports/TASK-175-<agent>.md`.

## What to do

1. **Flaky D-01, `apps/demo/e2e/start.test.ts:127`.**
   - Right after "Your boards" is clicked, `getByRole("status")` can match the board page's "Save state" and "Object dimensions" statuses before navigation finishes, which is a strict-mode violation.
   - Wait for the start page (its heading or URL) before checking, or name the status you mean.
2. **Flaky X-09, `apps/demo/e2e/shapes-links-task152.test.ts:287`.**
   - `fill` timed out on an "Edit text" box that had just been asserted focused.
   - Find the cause (for example the editor remounting, or the box detaching after focus) and fix it in the test or the app. Say which in the report.
   - For both items, show the race before the fix if you can reproduce it (`--repeat-each`), and run each test `--repeat-each 20` after, with no retries.
3. **R5-H test title, `apps/demo/e2e/offline.test.ts`.**
   - The start-page case says "390 × 844", but it also checks at 1440, and the explicit 390 viewport is overridden straight away.
   - Make the title and the viewport calls agree: name both widths, or remove the redundant call.
   - Optional: compare the gap with `toBeCloseTo(size.space["2"], 1)`.
4. **Control heights test.**
   - No browser test checks the TASK-173 shared-board form controls.
   - Add one: at 1440 × 900 the select, text field and "Create shared board" are `target.desktop` tall; at 390 × 844 they are at least `target.min` tall with 16 px text, and the "Your boards" link's target is at least `target.min` × `target.min`. Read every number from `@blanco/theme`.
   - Mutation-check it.
5. **Demo Vitest setup tidying.**
   - Make the demo Vitest project use `extends: true`, so `testTimeout` and shared settings live in one place, if that works with the root config. If not, say why.
   - Drop the duplicate `mockClear` in `export-dialog.test.tsx`.
   - The demo test file count and test count must not change.
6. **CSS tidying in `apps/demo`.**
   - Add `select` to the shared `:focus-visible` rule instead of keeping a separate one.
   - Move `--share-width` into `galleryVars` in `gallery-theme.ts`.
   - `.gallery-primary:hover` also matches disabled buttons. Exclude disabled ones (`:not(:disabled)`), and add a browser check that a disabled "Create shared board" keeps its disabled colour on hover.
7. **Design-system row.**
   - The owner accepted the `display` token as a working value with #55. In the type table of `docs/design/design-system.md`, move the `display` row next to `heading` and mark it as accepted in the same way as the other rows.

## Evidence

- Test logs for each item, each starting with the tested SHA.
- The repeat runs for items 1 and 2, and the mutation results for items 4 and 6.
- Screenshots at 1440 × 900 and 390 × 844 of the shared-board form, before and after, showing nothing changed apart from the disabled hover. Include the focus ring on the select.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts. Inline lint and type overrides are switched off. The hard rules in `CLAUDE.md` apply.
- **Work on the Mac in your own worktree:**
  - create it with `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t175 -b task/175 origin/main`, then `npm ci` inside it;
  - never edit or switch branches in `~/prj/blanco` itself, which other agents share;
  - delete only your own worktree.
- **Full gate:** `npm run check` and all three browser suites, with no retries.
  - Run a browser suite only when port 4173 is free; wait if another agent's gate is running.
  - Stop your own servers afterwards.
- Commit on `task/175` only, and never push.

Reply `DONE task/175 <sha>` or `PARTIAL task/175 <sha>`.
