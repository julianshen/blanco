# TASK-54: reference ER table plugin and its fixture (arch p10; A-06, A-10, P-01 to P-05)

Write directories: a new `plugins/table/` (package `@blanco/plugin-table`, laid out like
`plugins/flow`: UI in `src/`, pure rules in `src/rules/` exported at `./rules`), the demo
registration in `apps/demo/src` (catalog entry and plugin list only), new `apps/demo/e2e/table*`
files, and the root lockfile through `npm install`. Adding the package to `tools/eslint/policy.js`
is not needed: the plugin pattern already covers `@blanco/plugin-*`. Do not edit other packages;
report a missing SDK declaration as a contract problem. Never check out, restore or stash any
file. OpenCode is editing `apps/server`.

Read: arch p10 in `docs/source/text/Blanco_Software_Architecture_and_Interfaces_EN.txt` (the
"Required fixture" paragraph: add two fields to an ER table, attach edges, rename and reorder fields;
edges still target the same fields; connect ports with two taps on a phone; remove the plugin, edit
another object, save and reinstall; restore the original data and ports; and "Missing rules block
creation and mutation of that type"); `docs/specs/product.md` P-01 to P-05; `docs/specs/acceptance.md`
A-06, A-10 and the shared fixtures table; `docs/specs/plugins.md` or the nearest plugin digest for
the reference shapes; an existing plugin end to end (`plugins/flow` or `plugins/architecture`) for
registry, presentation, phone sheet and rules patterns. CLAUDE.md hard rules 2 to 6, 10 to 12.

## Behaviour

- **Shape `table.entity`:** a title and an ordered list of fields as parts with stable part ids
  (name, type, key flag); one port per field side, port ids derived from the field part id, never
  from its index (hard rule 5). Schema version 1 with defaults, validation and a one-version
  migration path (a version 2 that adds a field attribute, so A-06's failing migration can be
  staged). Accessible name from the title.
- **Commands:** add field, rename field, reorder field (Move up / Move down), remove field, each one
  transaction with a history description (P-03); edges attach to field ports and survive rename and
  reorder. Rules in `src/rules` reject a duplicate field name and an edge to a removed field, and run
  on the server in S2 like the other plugins (hard rule 10).
- **UI:** desktop inspector panel and phone sheet with the same commands, focus order and names
  (P-04); two-tap port connection on phone (arch p10); 44 × 44 CSS px phone targets.
- **Fixture:** `apps/demo/src/examples` gains an ER table board (three entities, keyed relationships,
  at least one field reordered from its creation order) and a native `.blanco` copy of it under
  `apps/demo/e2e/fixtures/` written with the demo's native writer, for A-06 and A-10.

## Tests

- Unit (rules, no DOM): validation, migration v1 to v2 success, a migration that throws leaves the
  original readable (A-06), duplicate names rejected, edges keep their target through rename and
  reorder, port ids stable when fields move.
- Unit (UI, jsdom): each command submits one transaction; history descriptions.
- Playwright: the arch p10 fixture walk end to end, including the two-tap phone connection; A-06
  (open without the plugin: placeholder, edit another object, save, reinstall, byte-equal fields,
  versions and ports); A-10 (two editors on one page over the same native data, independent focus and
  listeners).

## Report

`docs/tasks/reports/TASK-54-codex.md`, Prettier-formatted, with scoped done-check output, new
strings, and what is not verified (physical devices, IME, touch).
