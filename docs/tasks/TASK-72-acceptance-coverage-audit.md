# TASK-72: acceptance coverage audit (read-only)

Read-only on every file except the report. Never check out, restore or stash any file. Codex is
verifying TASK-70 in its own copy; do not run the test suites in the repo while it works, and do
not edit `apps/server/` or `apps/demo/e2e/`.

Read: `docs/specs/acceptance.md` (every ID: A-xx, B-xx, C-xx, D-xx, T-xx, Q-xx and the fixture
table), `docs/specs/domains.md` (each case's acceptance line, A-07), `docs/specs/conformance.md`,
`docs/specs/README.md` for the ID index, and `.claude/feature-map.yaml`.

## Output

For each acceptance ID, one row: ID, what it requires (one line, with the spec page), the tests
that cover it (`file:line` and test name), and a verdict: `covered`, `partial` (say what part is
missing, for example "desktop only", "no reopen", "local adapter only") or `none`. Judge by what
each test asserts, not by its name. A test that only renders or only clicks without checking the
acceptance outcome is `partial`. For A-07, one row per domain case (U-01 to U-08) covering desktop,
phone and reopen. List fixtures from the acceptance fixture table that do not exist yet.

End with a short list of the gaps ranked by user impact, each naming the package or app it would
touch. Do not propose fixes beyond that one line. Mark anything that can only be confirmed on a
physical device as "device only".

## Report

`docs/tasks/reports/TASK-72-opencode.md`, Prettier-formatted.
