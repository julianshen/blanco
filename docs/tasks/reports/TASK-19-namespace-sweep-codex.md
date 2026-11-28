# TASK-19 Namespace and type continuity sweep

## Files

- Each of the seven plugin rules directories gained a `namespace.test.ts` and received a production change in `rules.ts`.
- The existing Rack, Sequence and Fab suites now assert the specific slot-conflict or invalid-port diagnostic in tests that use invented edge types. A rejection for an unsupported type alone would have made those tests pass without exercising their intended check.
- This report records the changes and scoped checks.

## Exports

Existing public signatures are preserved. Each final validator checks owned node types against that plugin's shape definitions. Flow accepts its defined `blanco.flow.edge` type. Kanban, Org, Workshop, Rack, Sequence and Fab define no plugin-owned edge type, so their final validators reject any edge in their respective namespaces. A generic core connector retains its own owner.

For each live object, the validators compare the original type by stable ID with the final type when either belongs to the plugin. In-place conversion rejects. The shared transaction pipeline already rejects removing and re-adding an ID in the same transaction. Each plugin now has a regression for that path as well.

## Commands

Before the production edits, the seven new suites produced **28 failures and 8 passes**. Each plugin failed invented edge creation, final validation of an invented node, and raw retyping in both directions. The remove-and-readd tests already passed, as did direct creation of the defined Flow edge.

For each plugin I ran `npx vitest run plugins/<name>`, `npm run typecheck -w @blanco/plugin-<name>`, `npx eslint plugins/<name> --max-warnings 0`, and `npx prettier --check plugins/<name>`. All seven command chains exited 0 with no lint or type diagnostics. Prettier reported all matched files formatted.

| Plugin   | Production change needed | Tests passed |
| -------- | ------------------------ | ------------ |
| Kanban   | Yes                      | 13           |
| Org      | Yes                      | 14           |
| Workshop | Yes                      | 13           |
| Rack     | Yes                      | 20           |
| Flow     | Yes                      | 25           |
| Sequence | Yes                      | 22           |
| Fab      | Yes                      | 24           |

Total: **131 tests** across 14 files.

## Guesses

- **[draft] Type continuity.** These plugins have no explicit type-conversion operation. An existing ID retains its representation. Supporting an eventual conversion requires a defined policy for the new type's construction and the old type's removal effects.
- In plugins without a defined edge type, the outgoing retype fixture uses a legacy unsupported owned edge. Flow uses a supported edge for both directions and has a positive raw creation test.

## Contract problems

Final validation still depends on the shared pipeline scheduling the owner. Existing unknown data can remain in a portable file, while an edit that dispatches to its owner rejects if an unsupported object remains in the final scene. Cross-transaction reuse of deleted IDs depends on the authority's tombstone environment.

## Not verified

Browser integration, migrations for legacy documents containing invented types, cross-transaction tombstone handling, and the full repository suite.
