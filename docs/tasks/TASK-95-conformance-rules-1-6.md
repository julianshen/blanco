# TASK-95: re-audit and close conformance gaps for hard rules 1 to 6 (OC-10)

`docs/specs/conformance.md` was audited at `e0a3f76`, 51 commits ago. Rows marked **partial** or
**uncovered** are the remaining client gaps (DISPOSITION "Closing the client gaps"). This task
covers sections 1 to 6 of that file; OpenCode does 7 to 12 in parallel (TASK-96).

Read CLAUDE.md "Hard rules" 1 to 6, `docs/specs/conformance.md` sections 1 to 6 and "Mutation
evidence", and the code they cite.

Write: new test files only, named `conformance-rule-<n>.test.ts(x)` in the package that owns the
boundary (do not edit existing test files, so TASK-96 can work at the same time); production code
only where a test exposes a real violation, and stop and report before changing any public type;
`docs/specs/conformance.md` sections 1 to 6 and its header line; `docs/reviews/DISPOSITION.md`
for the item below. Never check out, restore or stash any file.

## Work

1. Re-audit sections 1 to 6 at `HEAD`: fix stale paths and line numbers, and re-check each verdict.
2. For every row still partial or uncovered at a client boundary (`packages/*`, `plugins/*`,
   `apps/demo`), add the missing direct check and show it fails when the rule is broken
   (mutation). Server-only parts stay as they are unless already in the table.
3. Where a gap cannot be closed without a spec decision, leave it partial and say exactly why.
4. Update the verdicts and add the new mutation records under "Mutation evidence" in the
   existing format.
5. DISPOSITION: under "Needed before or during frontend work", replace the bullet about Flow lane
   role, Workshop candidate links and theme membership, and Org department nesting with: theme
   grouping (product p15 "A facilitator groups ideas into themes") and moving a step across lanes
   (U-05) already work through the sticky's `themeId` and `blanco.flow.setLane`; lane-wide role
   edits, candidate reassignment and department nesting are not in the source and are not planned
   (coordinator, 2026-12-01).

## Report

`docs/tasks/reports/TASK-95-codex.md`, Prettier-formatted: per row the old and new verdict, the
test that closes it, and the mutation result; `npm run check`; any browser suite you touched.
