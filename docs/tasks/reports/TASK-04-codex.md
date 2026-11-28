# TASK-04 — shared transaction pipeline

## Files

- `packages/rules/src/rule-set.ts`: shape lookup, plugin ownership and duplicate rejection.
- `packages/rules/src/pipeline.ts`: ordered expansion, staged private writes, structural apply, dispositions and validation.
- `packages/rules/src/migrate.ts`: staged one-version migrations and whole-scene validation.
- `packages/rules/src/removal.ts`: iterative, deduplicated descendant-first removal planning.
- `packages/rules/src/failure.ts`: internal Result/error conversion.
- `packages/rules/src/test-plugin.ts`: test-only board shapes and rules; not exported from the package entrypoint.
- `packages/rules/src/pipeline.test.ts`: pipeline regressions and 200 seeded inverse/determinism trials.
- `packages/rules/src/helpers.test.ts`: ownership, migration and removal tests.
- `packages/rules/src/index.ts`: exports the four requested implementation modules.
- `docs/tasks/reports/TASK-04-codex.md`: this report.

No protected declaration, model, geometry or session file was changed. No dependencies were added. No git staging or commits were performed.

## Exports

- `RuleSet`, `createRuleSet`: exact shape lookup and longest `pluginId + "."` prefix ownership (R-10). Duplicate shape types and plugin IDs return VALIDATION.
- `PipelineInput`, `PipelineOutput`, `runTransaction`: shared pure transaction pipeline (arch p9–10, hard rule 10, R-24). Each command sees preceding public operations and private writes. Raw node field operations require writable access; planned operations additionally permit command-only access; read-only is denied. Unknown shapes cannot be created or changed. Edge dispositions precede node deletion. Operations and inverse groups compose in transaction order and reverse order respectively. Only a fully validated result exposes the staged public/private changes.
- `migrateScene`: one-version steps followed by validateScene and known-node shape validation (arch p10). Future versions fail INCOMPATIBLE_VERSION. Unknown nodes remain unchanged.
- `removalOps`: iterative children-before-parents traversal, deduplicating overlapping requests (arch p5).

Internal helper exports in failure.ts and test-plugin.ts are not re-exported by the package entrypoint.

## Commands

Tests were written before implementation. The first test run failed to import the not-yet-created implementation modules. Final scoped done-checks:

```text
npx vitest run packages/rules
Test Files  2 passed (2)
Tests       19 passed (19)
(exit 0)

npm run typecheck -w @blanco/rules
> @blanco/rules@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json
(exit 0)

npx eslint packages/rules --max-warnings 0
(no output; exit 0)

npx prettier --check packages/rules
Checking formatting...
All matched files use Prettier code style!
(exit 0)
```

Formatting writes targeted only changed files under packages/rules/src/.

Coverage includes all listed task invariants: raw command-only and read-only rejection, planned command-only acceptance, raw over-capacity placement rejection, unknown-type preservation and mutation rejection, both edge dispositions and their normalized order, wrong port/direction rejection, staged public/private expansion order, role checks, migrations and immutability, deterministic output, and 200 seeded mixed raw/domain inverse round trips. Additional cases cover nested commands/history, cumulative limits including inserted dispositions, private deletion, final validation for removed types and private-only commands, callback rejection/exception, net removals, and an invalid edge put followed by removal.

## Guesses

These choices are marked `[draft]` in the relevant public function comments:

- **Limits:** both submitted operation count and cumulative normalized count obey env.maxOps (default 100). Expansion and inserted dispositions cannot evade the limit by being applied in small chunks. A future authority normalization budget could refine this; currently an oversized normalized action fails atomically with TOO_LARGE.
- **Private state:** null is a deletion marker. The staged read returns undefined and does not fall back to the prior persisted value. Output privateWrites retains all writes in order rather than coalescing repeated keys. A definitive private-state write/deletion contract would settle this representation.
- **Port validation timing:** every put is checked against its immediate staged scene, after expansion finishes, including puts later removed. Surviving put edges are additionally checked against final target geometry. This conservative interpretation rejects transient invalid ports; a contract explicitly permitting transient invalid references could relax it.
- **Disposition default:** absent edge rules use free-endpoint, as specified by the task's draft default. A missing edge shape still prevents changing that edge, including implicit disposition changes.
- **Request IDs:** createRuleSet uses `rules`, and migrateScene uses `migration`, because their signatures have no request ID. Pipeline failures use env.requestId. Callback exceptions become VALIDATION; explicit callback Result failures preserve their problem details with the caller request ID.
- **Migration identity:** each step must retain node ID and type as well as incrementing v exactly once. Known shape versions must be positive integers. A cross-type migration contract would be required to relax identity/type preservation.
- **Removal input:** unknown requested node IDs are ignored. Cyclic invalid scenes terminate via a visited set; valid scenes produce descendant-first order. The signature has no Result channel for invalid requested IDs or cycles.

Empty transactions are no-ops, including for viewer/commenter; their nonempty document transactions are denied. Final validation receives the pre-transaction context.scene, the final scene as its explicit next argument, and staged private-state reads. Plugin owners are remembered across changes/removals and commands and validated once each in first-encounter order.

## Contract problems

- The task requires a shape definition for an edge type, but ShapeDefinition is node-specific: validate, geometry, defaults and migrateOne all take or produce node data. The pipeline uses the existence of that definition to gate edge mutations, as instructed; it does not pass an edge to a node validator. The test plugin registers an edge type with a shape definition solely for this gate. A dedicated edge-definition contract would clarify edge property validation and migration.
- Field access is explicitly checked for field.set/field.unset on nodes. There is no separate edge field-access contract, nor a generic schema exposing all protected descendants of an object-valued property. A plugin's fieldAccess(path) must classify whole-object writes correctly, and validateFinal must enforce invariants for creation and other raw operation forms. The pipeline cannot infer protected subfields from this interface.
- The inverse contract inherits R-24: lock absence/false and text absence/empty are equivalent; asset.attach has no inverse. Structural inverses do not undo privateWrites. The 200 exact-canonical tests use placement/property updates without those exceptions. They prove immediate public structural rollback, not selective history undo or private-state rollback.

No protected declaration was changed to work around these gaps.

## Not verified

- No persistence, private-write commit, transaction deduplication, epochs, network ordering, history expansion or actual server/browser integration. The pipeline returns a staged result for those layers to commit atomically.
- No real text engine or causal CRDT undo. Callbacks are trusted pure functions per the contracts; external callback side effects or deliberate mutation of readonly inputs cannot be rolled back by this pipeline.
- No full domain-plugin suite. The fixture covers the requested board rules; deterministic seeded tests are not exhaustive proofs.
- Port checks are scoped to edges put by this transaction, as requested. A plugin changing port definitions on a node must use final validation to reject or repair incompatible untouched incident edges.
- No root-wide tests or changes in the concurrently edited session package. TASK-03 verification was still external at implementation time; this uses the current applyOps implementation and its accepted review ruling.

## Fixes

Implemented review-ruling items 1 and 2 and the new R-24 Known types and Callback errors bullets. This section supersedes the earlier edge-shape workaround and conversion of callback exceptions to VALIDATION. The coordinator also accepted the documented normalized-operation budget, port timing, ordered private deletions, migration identity and request-ID choices.

- **Files changed:** `packages/rules/src/pipeline.ts`, `failure.ts`, `test-plugin.ts`, `pipeline.test.ts`, `helpers.test.ts`, and this report.
- **Known edge types:** edge creation and mutation now require `rulesFor(edge.type)`, not a ShapeDefinition. Both the prior and replacement types are checked on upsert, preventing an unowned edge from being rewritten as a known type. Owning rules participate in final validation, including for raw edge property writes and removals. Node types continue to require their ShapeDefinition.
- **Fixture and regressions:** removed the edge shape from the fixture; its `test.board` DomainRules owns `test.board.link`. Owned edges now pass without any edge shape. Tests reject creation, upsert, type replacement, removal, raw field mutation and implicit deletion disposition for unowned edges. A transaction touching another object preserves the unknown edge and its opaque props. Another test confirms final rules can reject a raw write to a known edge.
- **Callback exceptions:** the shared failure conversion catches only internal RuleFailure instances used for expected rejections and returned Result failures; other thrown values propagate unchanged. This applies to direct pipeline callbacks and migration callbacks. Tests cover throwing validateFinal and migrateOne callbacks, input preservation, and continued Result handling for a returned plugin failure.
- **Compatibility:** createRuleSet's signature and implementation are unchanged. No protected declarations or other packages were edited. The structural apply implementation belongs to model and was not changed in this scoped rework.
- **Test-first evidence:** after removing the edge shape and adding the exception regression, six tests failed on the previous implementation, including owned-edge creation and swallowed callback exceptions. All pass after the fixes.

Scoped done-check:

```text
npx vitest run packages/rules
Test Files  2 passed (2)
Tests       21 passed (21)
(exit 0)

npm run typecheck -w @blanco/rules
> tsc --noEmit -p tsconfig.json
(exit 0)

npx eslint packages/rules --max-warnings 0
(no output; exit 0)

npx prettier --check packages/rules
Checking formatting...
All matched files use Prettier code style!
(exit 0)
```

The earlier edge-definition contract problem is resolved by the ownership ruling; edge invariants are enforced by owning rules, not node validators. Tests exercise exception propagation for two callbacks; the other listed plugin callbacks use the same catch boundary and were inspected, not individually forced to throw. No editor, session, model or root-wide checks were run.

## Fixes 2

Implemented all three items in Review ruling 2, addressing RV4-01 and RV4-02.

- **Files changed:** `packages/rules/src/initial-props.ts`, `pipeline.ts`, `pipeline.test.ts`, `test-plugin.ts`, and this report. No file under `src/core/` was edited or formatted.
- **Initial field access:** node.add now checks every supplied props leaf against ShapeDefinition.fieldAccess. Raw command-only/read-only values must deeply equal the corresponding default; omitted props remain absent. Plans may supply arbitrary command-only values, while read-only initial values still require their defaults. Deep equality ignores object key order and preserves array order. Arrays are atomic property values, consistent with object-only field paths; empty objects are terminal values. The helper is internal and is not re-exported by the package entrypoint.
- **Transaction-local deletion:** node.add and edge.put creating an ID removed earlier in the same transaction fail DELETED. This applies to raw operations, expanded plan operations and cross-kind reuse of the shared node/edge ID namespace. Structural apply itself is unchanged.
- **Tests:** added raw non-default limit/read-only rejection, default and absent-prop acceptance, planned command-only creation, planned read-only rejection, nested leaves, deeply equal array defaults, empty containers, and raw/planned node/edge remove-and-recreate rejection. The earlier pipeline remove/re-add success regression was replaced to reflect the new ruling. The test column now declares limit 2 in its defaults.
- **Test-first evidence:** the three new regression cases failed against the previous implementation before the fix. They now pass. Existing seeded inverse tests continue to use structural apply for immediate rollback and remain green.

Scoped done-check:

```text
npx vitest run packages/rules
Test Files  3 passed (3)
Tests       30 passed (30)
(exit 0)

npm run typecheck -w @blanco/rules
> tsc --noEmit -p tsconfig.json
(exit 0)

npx eslint packages/rules --max-warnings 0
(no output; exit 0)

npx prettier --check packages/rules
Checking formatting...
All matched files use Prettier code style!
(exit 0)
```

These package-wide checks included the concurrently supplied core tests without changing core files. The public createRuleSet signature and all protected declarations remain unchanged. Initial validation is scoped to props as specified by the ruling; this does not introduce a text-field access schema or history resurrection policy.
