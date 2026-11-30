# TASK-62: Workshop and Flow panels for the remaining shapes (TASK57-C03, U-05, U-08, P-04)

Write directories: `plugins/workshop/src/` and `plugins/flow/src/` only. Never check out, restore
or stash any file. OpenCode is editing `apps/server`; your TASK-60 work in `packages/*` awaits
verification, so leave it as it is.

Read: `docs/specs/product.md` U-05 (swimlane flow) and U-08 (workshop); `docs/design/screens.md` and
`docs/design/design-system.md` for their panels and phone sheets; each plugin's `src/index.ts` (which
shapes have panels), inspectors and `rules/`; `plugins/org/src/record-inspectors.tsx` (TASK-59) as
the pattern; `docs/reviews/DISPOSITION.md` (the plugin panel item). CLAUDE.md hard rules 5, 6, 7,
10, 12.

## Behaviour

- Desktop panel and phone sheet for Workshop themes and candidates, and for Flow lanes, with the
  fields and commands the spec and rules give; command-only fields stay command-only (hard rule
  10); one transaction per committed edit; inputs keyed by object and field and never remounted by
  a remote update (hard rule 7); 44 × 44 CSS px phone targets; accessible names start with the
  visible text (WCAG 2.5.3, as in TASK-58).
- Where a field has no domain command, show it read-only and list it as a contract gap, as TASK-59
  did for department nesting.

## Tests

Unit (jsdom) per panel as in TASK-59. Do not edit `apps/demo`; the demo browser coverage comes in
verification.

## Report

`docs/tasks/reports/TASK-62-codex.md`, Prettier-formatted, with scoped done-check output and new
strings.
