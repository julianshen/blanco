# TASK-58: visible labels inside accessible names in Workshop and Flow (TASK57-C01, C02)

Write directories: `plugins/workshop/src/` and `plugins/flow/src/` (their surfaces and tests).
Never check out, restore or stash any file. OpenCode is editing `apps/server`.

Read: `docs/tasks/reports/TASK-57-codex.md` "TASK57-C01" and "TASK57-C02";
`docs/design/design-system.md` copy rules and the Copy table; WCAG 2.2 success criterion 2.5.3
Label in Name (the accessible name contains the visible text, ideally at the start);
`plugins/workshop/src/workshop-surface.tsx` around line 306 and `plugins/flow/src/flow-surface.tsx`
around line 221.

## Behaviour

- Workshop vote buttons show `+1` and `-1`; their accessible names start with that visible text
  and keep the object, for example "+1, vote for {idea}" and "-1, retract vote for {idea}". Pick
  wording within the copy rules and list it.
- Flow output buttons show `out →`; the name starts with the visible word, for example "Out,
  connect from {step}", or change the visible text so name and label agree. Keep 44 × 44 CSS px on
  phone and the existing keyboard and screen-reader behaviour.

## Tests

Unit tests asserting the accessible names contain the visible text; the strict axe scans in
`apps/demo/e2e/a11y.test.ts` and `apps/demo/e2e/example-plugin-ui.test.ts` (TASK-57) pass with no
rule disabled. Run each plugin's existing tests.

## Report

Append `## TASK-58` to `docs/tasks/reports/TASK-57-codex.md`, Prettier-formatted, with the new
strings and scoped done-check output including the four previously failing axe tests.
