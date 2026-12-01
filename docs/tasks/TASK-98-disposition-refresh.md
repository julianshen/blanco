# TASK-98: re-audit DISPOSITION "Still open" against the code

`docs/reviews/DISPOSITION.md` "Still open after both rounds" was written before most of the
frontend existed. Several bullets look settled in code (for example design tokens reaching code
through `@blanco/theme` and `tools/design/generate-theme.mjs`, R-14 accepted; the bundler and
browser test tooling chosen in practice). Re-audit every bullet except "Fixtures other than
TR-46", which OpenCode owns in TASK-97.

Write: `docs/reviews/DISPOSITION.md` (every bullet in "Still open" except the fixtures one), and
`docs/review.md` only where an `OD-xx` or `F-xx` entry it cites is now settled. No code. Never
check out, restore or stash any file.

## Work

For each bullet:

1. Find the evidence in code, tests, revisions or task reports, with file paths and commit IDs.
2. If settled, move it to a "Closed after both rounds" line with the evidence. If partly settled,
   narrow it to what is left. If still open, leave it and say in one line what decision or work
   would close it and who owns it (owner, design, or implementation).
3. Do not close anything on a guess. A choice made in practice (for example Vite or Playwright)
   counts as settled only if a revision, task brief or report records it; otherwise list it as
   "chosen in practice, not recorded" so the owner can confirm.

## Report

`docs/tasks/reports/TASK-98-codex.md`, Prettier-formatted: a table of every bullet with old status,
new status and evidence; `npm run check`.
