# TASK-59: Org panels for departments and people (TASK57-C03, U-01, P-04)

Write directories: `plugins/org/src/` only. Never check out, restore or stash any file. OpenCode is
editing `apps/server`; `apps/demo`, `plugins/workshop`, `plugins/flow` and `plugins/table` are
awaiting verification, so leave them alone.

Read: `docs/specs/product.md` U-01 (organization chart) and P-04; `docs/design/screens.md` and
`docs/design/design-system.md` for the Org panels and phone sheet; `plugins/org/src/index.ts`
(only `blanco.org.position` has a panel today), `inspector.tsx`, `rules/`; your TASK-57 report
"TASK57-C03". CLAUDE.md hard rules 5, 6, 7, 10, 12.

## Behaviour

- A desktop panel and phone sheet for `blanco.org.department` (name, parent department, head
  position where the spec gives one) and for `blanco.org.person` (name, title, assigned position),
  each field and command going through the plugin's existing commands so domain rules apply
  (command-only fields stay command-only, hard rule 10). Text inputs keyed by object and field and
  never remounted by remote updates (hard rule 7). One transaction per committed edit.
- Copy from the Copy table and the existing Org strings; list new strings. 44 × 44 CSS px phone
  targets.

## Tests

Unit (jsdom) for each panel: fields shown, each edit one transaction through the command, a
rule-refused edit shows its reason, focused input identity kept across a remote update. The demo
browser test of these panels comes with TASK-57's verification round; do not edit `apps/demo`.

## Report

`docs/tasks/reports/TASK-59-codex.md`, Prettier-formatted, with scoped done-check output.
