# TASK-04 Verification Report (opencode)

## Scope

- **Task brief**: `docs/tasks/TASK-04-rules.md`
- **Read**: `docs/tasks/VERIFY.md`, `docs/specs/revisions.md` (R-10, R-24 Known types/Callback errors), `docs/specs/architecture.md` commands/plugins sections as referenced by brief, `packages/rules/src/contracts.ts`, `packages/model/src/apply.ts`, `docs/tasks/reports/TASK-04-codex.md`
- **Implementation reviewed**: `packages/rules/src/{rule-set.ts,pipeline.ts,migrate.ts,removal.ts,failure.ts,test-plugin.ts,index.ts,helpers.test.ts,pipeline.test.ts,core/*}`, `packages/rules/package.json`, `packages/rules/tsconfig.json`
- **No changes made** to implementation; probes/mutants run in temp dirs outside repo.

## Done checks (scoped)

All run from `/Users/julianshen/prj/blanco`:

| Check                                        | Result                                                                                                                                  |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `npx vitest run packages/rules`              | PASS - 3 files, 28 tests                                                                                                                |
| `npm run typecheck -w @blanco/rules`         | PASS                                                                                                                                    |
| `npx eslint packages/rules --max-warnings 0` | PASS                                                                                                                                    |
| `npx prettier --check packages/rules`        | PASS after `npx prettier --write packages/rules/src/core/core.test.ts` (only that untracked file was formatted; no root format command) |

## Review ruling / Codex fixes

- **Item 1 (edge types known via `rulesFor`, no edge ShapeDefinition):** Fixed in code. `pipeline.ts` uses `knownEdge()`/`rulesFor` for edge create/mutate/remove/disposition ownership; test plugin has no edge shape and `core` rules own `core.connector`. Tests cover unowned edge create/upsert/type-replace/remove/raw-field/disposition rejection and preservation across unrelated ops (`pipeline.test.ts` "R-24: unowned edge types..." and related cases). `createRuleSet` signature unchanged.
- **Item 2 (callback exceptions propagate):** Fixed. `failure.ts` rethrows non-`RuleFailure`; `migrate.ts` uses same boundary. Tests cover throwing `validateFinal` and throwing `migrateOne` preserving input (`pipeline.test.ts`, `helpers.test.ts` "R-24: migration callback exceptions propagate unchanged"). Other listed callbacks use same contract boundary by inspection; not individually forced.
- **Item 3 (accepted choices):** Observed as documented - normalized `maxOps`, port checks at each put and final surviving puts, `null` private delete retained in order, migration preserves id/type and one-step `v`, request IDs `rules`/`migration`.

## Hard rule 10 / R-24 probes

Temp probes copied `packages/rules/src` into `/tmp/rules-verify-*` outside repo with symlinked node_modules/packages; ran with temp vitest config.

| Probe                                               | Expected                       | Actual                                                             |
| --------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------ |
| Raw `field.set` command-only `limit`                | reject                         | `RULE_VIOLATION`                                                   |
| Raw `field.unset` command-only `limit`              | reject                         | `RULE_VIOLATION`                                                   |
| Raw `node.place` overfills column (`limit:0`)       | reject, input unchanged        | `RULE_VIOLATION`, input unchanged                                  |
| Unknown node type add/change                        | reject, unknown data preserved | `RULE_VIOLATION`; unrelated op preserves unknown node              |
| Unknown edge type add/change/replace/remove/field   | reject, unknown data preserved | `RULE_VIOLATION`; unrelated op preserves unknown edge/opaque props |
| Invalid port id / wrong direction on `edge.put`     | reject                         | `VALIDATION`                                                       |
| `domain.run` nested in plan                         | reject                         | `VALIDATION`                                                       |
| `history.*` nested in plan/submitted                | reject                         | `VALIDATION`                                                       |
| Raw read-only `field.set` / planned read-only write | reject                         | `RULE_VIOLATION`                                                   |
| Role gate viewer/commenter doc writes               | reject                         | `PERMISSION_DENIED`                                                |

## Findings

### RV4-01 (Major): `node.add` bypasses field access for command-only/read-only props

**Evidence**: `pipeline.ts` step 3 checks field access only for `field.set/field.unset` on existing nodes (`op.op === "field.set" || op.op === "field.unset"`). `node.add` passes through known-type check and structural apply without `fieldAccess` validation of initial props/texts. Probe:

```ts
run([{ op: "node.add", node: node("col2", { type: "test.board.column", props: { limit: 99 } }) }]);
// => ok:true, applied.scene contains col2.props.limit === 99
run([
  { op: "node.add", node: node("col2", { type: "test.board.column", props: { computed: 999 } }) },
]);
// => ok:true, computed === 999
```

**Impact**: A raw submitted `node.add` can set command-only/read-only fields that raw `field.set` cannot, violating hard rule 10 ("raw operation ... never achieve what only a domain command may do") and arch p10 field classes. A domain command can be bypassed for initial command-only state; `validateFinal`/shape validation may catch specific invariants, but field-access policy is not enforced.

**Suggested fix**: On `node.add`, validate initial props/texts (or relevant paths) against `fieldAccess`; reject command-only/read-only writes unless the op is planned/trusted by the same rule used for field.set/unset. Add regression tests for raw node.add command-only/read-only and planned node.add command-only.

### RV4-02 (Minor): No regression test for node.add command-only/read-only field access

**Evidence**: `pipeline.test.ts` covers raw/planned `field.set`/`field.unset`, but not `node.add` carrying command-only/read-only initial props. RV4-01 was not caught.

## Not verified / notes

- Did not run root `npm run check`/`npm run format`; did not touch `packages/editor`.
- Did not audit `packages/rules/src/core/*` deeply against product shape semantics; they passed scoped checks and were present as untracked additions in worktree.
- Port checks for untouched existing edges when shape port definitions change are not exercised (Codex noted scope). Structural apply invariants are covered by TASK-03; rules pipeline composes them.
- Callback-exception propagation was spot-tested for `validateFinal` and `migrateOne`; other callbacks follow same `RuleFailure`-only catch.

## Verdict

**Pass with fixes required.** Scoped done-checks pass and R-24/TASK-04 ruling items 1-2 are addressed, but RV4-01 is a hard-rule-10 bypass for command-only/read-only fields on raw `node.add`.
