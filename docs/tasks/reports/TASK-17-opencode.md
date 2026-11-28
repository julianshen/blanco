# TASK-17 Kanban domain rules (pure part) report

## Files

- `packages/rules/src/pipeline.ts`: `validateFinal` warning-severity issues appended to warnings; blocking issues still reject.
- `packages/rules/src/pipeline.test.ts`: regression tests for warning-only/non-reject and blocking+warning rejection behavior.
- `plugins/kanban/src/rules/shapes.ts`: `blanco.kanban.board|column|card` ShapeDefinitions (v1), geometry/bounds/hit/ports/validate/migrate/fieldAccess.
- `plugins/kanban/src/rules/rules.ts`: `createKanbanRules({ hardWip })` with `blanco.kanban.move`, WIP validation, structural validation, `onTargetRemoved`.
- `plugins/kanban/src/rules/rules.test.ts`: U-03/domain tests, TR-46 move, anchor kinds, no-op move, unknown-prop preservation.
- `plugins/kanban/src/rules/index.ts`: exports `kanbanShapes`, `createKanbanRules`, `KANBAN_MANIFEST`, options type.
- `plugins/kanban/src/index.ts`: re-export placeholder kept empty (`export {}`) to avoid writing outside rules scope beyond required plugin entry file.

## Exports

- `kanbanShapes` (`plugins/kanban/src/rules/shapes.ts`, via rules index): board/column/card shape defs; all fields writable `[draft]`; card checklist keyed by stable item id (hard rule 5).
- `createKanbanRules({ hardWip })` (`plugins/kanban/src/rules/rules.ts`): `pluginId="blanco.kanban"`. `blanco.kanban.move` expands to one `node.place` with `keyBetween` order and `between` neighbours; unknown card/column -> `NOT_FOUND`; same-position move -> no-op plan. `validateFinal` enforces card parent=column, column parent=board; checks WIP only for affected columns `[draft]`; WIP overage warning when soft, blocking issue when hard (applies to raw `node.place` and command).
- `KANBAN_MANIFEST` (`plugins/kanban/src/rules/index.ts`): equals `contracts-draft/examples/kanban.manifest.json`.

## Commands

- `npx vitest run packages/rules/src/pipeline.test.ts` — PASS, 1 file / 21 tests (after warning-severity pipeline change).
- `npx vitest run plugins/kanban/src` — PASS, 1 file / 8 tests.
- `npx tsc --noEmit -p plugins/kanban/tsconfig.json` — PASS.
- `npm run typecheck -w @blanco/rules` — PASS.
- `npx eslint plugins/kanban/src packages/rules/src/pipeline.ts packages/rules/src/pipeline.test.ts --max-warnings 0` — PASS.
- `npx prettier --check plugins/kanban/src packages/rules/src/pipeline.ts packages/rules/src/pipeline.test.ts` — PASS (ran prettier --write on kanban src for formatting).
- `npx vitest run packages/rules/src` — PASS, 3 files / 36 tests.

## Guesses

- `[draft]` All Kanban shape fields report `fieldAccess` writable.
- `[draft]` WIP validation checks only columns affected by the transaction; pre-existing overfull unaffected columns do not block unrelated edits.
- `blanco.kanban.move` no-op detection: returns empty plan when card already in target column and computed anchor resolves to same neighbouring before/after ids; for `key` anchor, no-op only when same column and same order.
- `KANBAN_MANIFEST` exported as plain const object (not typed as editor Manifest) to keep `plugins/kanban/src/rules` free of `@blanco/editor` import per server-rules boundary.
- TR-46 fixture copied minimally into test with checklist normalized to object keyed by stable item id (spec requires checklist keyed by item id; example uses array).

## Contract problems

- `contracts-draft/examples/scene.json` card props include `checklist: []`, but TASK-17 requires card checklist as object keyed by stable item id (hard rule 5). Tests normalize to `{}`; contract/example alignment needs decision.
- `contracts-draft/src/domains.ts` `OrderAnchor.at="key"` shape exists but Task-17 text emphasizes anchor kinds producing keys that sort as asked; key-anchor neighbour semantics are [draft]-ish in implementation.
- Pipeline warning-severity behavior was not previously implemented; added as required by TASK-17. This changes `runTransaction` output semantics for warning issues (now returned in warnings, not rejected).

## Not verified

- Full plugin UI/commands outside pure rules (out of scope).
- Real TR-46 scene.json file loaded at runtime from contracts-draft; test uses copied fixture subset.
- Authoritative order-key rebalance/compaction behavior when keyBetween reaches gap limits (R-11).
- All raw-op paths beyond covered cases (e.g., edge interactions with kanban nodes, complex multi-op WIP transactions).
- Browser/device behavior and package-level workspace typecheck name for `@blanco/kanban` (workspace script name mismatch; used `tsc -p plugins/kanban/tsconfig.json`).
