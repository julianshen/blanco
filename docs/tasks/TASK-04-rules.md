# TASK-04: the shared transaction pipeline in `packages/rules`

Write directory: `packages/rules/src/`. Depends on `@blanco/model` and `@blanco/geometry`. No DOM.
Starts after TASK-03 is accepted: it calls `applyOps` from `@blanco/model`.

Read: `CLAUDE.md` hard rules 9 to 11; `docs/specs/revisions.md` R-10, R-24; `docs/specs/architecture.md`
"Commands" and "Plugins"; `packages/rules/src/contracts.ts`; `packages/model/src/apply.ts`.

This code runs unchanged on the client and on the server (hard rule 10). A raw operation from a
client must never achieve what only a domain command may do.

## 1. `rule-set.ts`

```ts
export interface RuleSet {
  shape(type: string): ShapeDefinition | undefined;
  rulesFor(typeOrCommand: string): DomainRules | undefined;
}
export function createRuleSet(input: {
  readonly shapes: readonly ShapeDefinition[];
  readonly rules: readonly DomainRules[];
}): Result<RuleSet>;
```

- A type or command belongs to the plugin whose `pluginId` followed by `.` is its longest prefix
  (R-10: `blanco.kanban.move` belongs to `blanco.kanban`).
- Two shapes with one `type`, or two rule sets with one `pluginId`: `VALIDATION`.

## 2. `pipeline.ts`

```ts
export interface PipelineInput {
  readonly context: RuleContext; // scene is the state before the transaction
  readonly ops: readonly Op[]; // as submitted
  readonly env: ApplyEnv; // passed through to applyOps
}
export interface PipelineOutput {
  readonly applied: Applied; // final scene, affected, inverse, removed
  readonly normalized: readonly Op[]; // the expanded operations actually applied
  readonly privateWrites: RulePlan["privateWrites"];
  readonly warnings: readonly FieldIssue[];
}
export function runTransaction(rules: RuleSet, input: PipelineInput): Result<PipelineOutput>;
```

Steps, in this order. Codes are from R-24 unless stated.

1. **Role.** `viewer` and `commenter` submit no document operations: `PERMISSION_DENIED`.
2. **Expansion, in order.** Walk the submitted ops. A `domain.run` is expanded by the rules that
   own `command`, against the scene as it stands after the preceding ops, with `readPrivate`
   seeing private writes made earlier in this transaction. No owner: `RULE_VIOLATION`. A plan
   that itself contains `domain.run`, `history.undo` or `history.redo`: `VALIDATION`.
   `history.*` is not expanded here (R-19 is a later task): `VALIDATION`.
3. **Field classes (arch p10).** For a submitted, unexpanded `field.set` or `field.unset` on a node,
   `shape(node.type).fieldAccess(path)` must be `writable`. Ops produced by a plan may also write
   `command-only` fields. Nobody writes `read-only`. Violation: `RULE_VIOLATION`.
4. **Missing rules (arch p10).** Creating or changing a node or edge whose type has no shape
   definition: `RULE_VIOLATION`. Its data is never altered or dropped otherwise (hard rule 11).
5. **Edge disposition (arch p5).** Before each `node.remove`, every edge still bound to that node
   and not removed earlier in the transaction gets the disposition from `rulesFor(edge.type)
?.onTargetRemoved`. With no rules the default is `free-endpoint` `[draft]`: the bound endpoint
   becomes a point endpoint at its `fallback`. Insert the resulting `edge.put` or `edge.remove`
   immediately before the `node.remove` in `normalized`.
6. **Apply** each chunk with `applyOps`. Compose the inverses so that applying
   `output.applied.inverse` to the final scene restores the input scene.
7. **Ports (arch p9).** For each edge put in this transaction, each bound endpoint names a port in
   `shape(target.type).geometry.ports(target)`. Endpoint `a` needs `accepts` of `out` or `both`
   (or absent), `b` needs `in` or `both` (or absent). Otherwise `VALIDATION`.
8. **Shape validation.** `validate` of every affected node with a known type. Issues: `VALIDATION`.
9. **Final rules.** `validateFinal` of each plugin owning an affected node or edge type, or a
   command that ran. Issues: `RULE_VIOLATION`. Warnings from plans are collected, not failures.

## 3. `migrate.ts`, arch p10 "Migrations"

`migrateScene(scene, rules): Result<{ scene: Scene; migrated: readonly Id[] }>`. Each node of a
known type with `v` below `shape.v` runs `migrateOne` once per version; each step must return
`v === from + 1`. Then the whole staged scene passes `validateScene` and every shape's
`validate`. Any failure returns the problem and the original scene is untouched. A node with
`v` above `shape.v`: `INCOMPATIBLE_VERSION`. Unknown types are left as they are.

## 4. `removal.ts`

`removalOps(scene, ids): readonly Op[]`: `node.remove` for the given nodes and all their
descendants, children before parents, each id once. Edge dispositions are left to step 5.

## Test plugin

Write a small plugin in `src/test-plugin.ts` (test-only, not exported): a `test.board.column`
with a command-only `limit` and a writable `title`; a `test.board.card` with ports `in` (accepts
`in`) and `out` (accepts `out`); a command `test.board.move` whose `validateFinal` rejects more
cards in a column than `limit`, and whose plan writes a private counter.

## Invariants and tests

- hard rule 10: a raw `field.set` of the command-only `limit` is rejected; the same change through
  `test.board.move`'s plan is accepted.
- arch p10: a raw `node.place` that overfills a column is rejected by `validateFinal`.
- arch p10: missing rules block creation and mutation; the unknown node's props are unchanged in
  the output scene of a transaction that touches other nodes.
- arch p5: removing a card frees or removes its edges per `onTargetRemoved`, and the inserted ops
  appear in `normalized` just before the removal.
- arch p9: wrong port id and wrong direction are both rejected.
- Expansion order: a second `domain.run` sees the first one's result and private write.
- Inverse property: for 200 seeded random transactions mixing raw ops and `test.board.move`,
  applying `inverse` restores the input's `canonicalJson`.
- Roles: viewer and commenter rejected with `PERMISSION_DENIED`; editor and owner pass.
- Migration: a two-step migration runs both steps; a step returning the wrong `v` fails the whole
  scene; a future `v` fails with `INCOMPATIBLE_VERSION`; the input is never mutated.
- Determinism: the same input gives deep-equal output twice (client and server must agree).

## Review ruling (coordinator)

From `reports/TASK-04-codex.md`. R-24 has two new bullets, "Known types" and "Callback errors".

1. Edge types are known through `rulesFor(edge.type)`, not through a shape definition. Remove
   the edge shape from the test plugin and give it rules instead. Add a test that an edge of a
   type with no owning rules cannot be created or changed, and that its data is unchanged by a
   transaction touching other objects.
2. A plugin callback that throws (`authorizeAndExpand`, `validateFinal`, `onTargetRemoved`,
   `validate`, `fieldAccess`, `ports`, `migrateOne`) propagates the throw. Add a test for one
   of them.
3. Accepted as you chose them: `maxOps` counts normalized operations; ports are checked at each
   put and at the end; `null` private writes are deletions kept in order; migration keeps id
   and type; request ids `rules` and `migration`.

## Review ruling 2 (after verification)

From `reports/TASK-04-verify-opencode.md`, RV4-01 and RV4-02 (hard rule 10 bypass).

1. A submitted, unexpanded `node.add` may carry a `command-only` or `read-only` prop only with the
   value `shape.defaults().props` has at that path (deep equality), or leave it absent. Check
   every leaf path of `props` with `fieldAccess`. Plan ops may set command-only values as before.
2. Within one transaction, a `node.add` or `edge.put` creating an id that an earlier op of the
   same transaction removed fails with `DELETED`, as a tombstone would (arch p15). This closes
   resetting a command-only field by removing and re-adding the node.
3. Tests: raw `node.add` with a non-default `limit` is rejected; with the default it passes; a plan
   may create one with any `limit`; remove then re-add in one transaction is `DELETED`.
