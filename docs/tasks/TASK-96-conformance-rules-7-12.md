# TASK-96: re-audit and close conformance gaps for hard rules 7 to 12 (OC-10)

`docs/specs/conformance.md` was audited at `e0a3f76`, 51 commits ago. Rows marked **partial** or
**uncovered** are the remaining client gaps (DISPOSITION "Closing the client gaps"). This task
covers sections 7 to 12 of that file; Codex does 1 to 6 in parallel (TASK-95).

Read CLAUDE.md "Hard rules" 7 to 12, `docs/specs/conformance.md` sections 7 to 12 and "Mutation
evidence", and the code they cite.

Write: new test files only, named `conformance-rule-<n>.test.ts(x)` in the package that owns the
boundary, or `apps/demo/e2e/conformance-rule-<n>.test.ts` for a browser check (do not edit
existing test files, so TASK-95 can work at the same time); production code only where a test
exposes a real violation, and stop and report before changing any public type. **Do not edit
`docs/specs/conformance.md`**: Codex is editing it. Put your updated section text for 7 to 12 and
your mutation records in your report; you will apply them after TASK-95 is committed. Never check
out, restore or stash any file.

## Work

1. Re-audit sections 7 to 12 at `HEAD`: stale paths and line numbers, and each verdict.
2. For every row still partial or uncovered at a client boundary (`packages/*`, `plugins/*`,
   `apps/demo`), add the missing direct check and show it fails when the rule is broken
   (mutation). Rule 12 includes the 44 × 44 CSS px phone targets of every plugin panel and the
   non-drag alternative for each drag; physical devices are not verified, say so.
3. Where a gap cannot be closed without a spec decision, leave it partial and say exactly why.

## Report

`docs/tasks/reports/TASK-96-opencode.md`, Prettier-formatted: per row the old and new verdict,
the test that closes it, the mutation result, the replacement text for sections 7 to 12 of
`conformance.md`, and `npm run check` plus any browser suite you touched. If ports 4173 and 4174
are busy, run browser suites in a disposable copy on other ports and say so.
