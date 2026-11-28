# TASK-19 U-05 (flow) Re-verification Report

## Verdict

**pass** — `F05-06` (raw `responsibleRole` and `laneId` consistency) and `F05-07` (single authoritative owner for decision warnings in `createFlowAwareCoreRules`) from the Re-verification section of `TASK-19-flow-verify-codex.md` are fixed, `blanco.flow.setLane` is declared in `FLOW_MANIFEST.commands`, and all 25 tests in `plugins/flow/src` pass.

## Done-check output

- `npx vitest run plugins/flow/src`: Exit 0 — `Test Files  2 passed (2)`, `Tests  25 passed (25)` (`namespace.test.ts`: 6, `rules.test.ts`: 19, `117ms`).
- `npm run typecheck -w @blanco/plugin-flow`: Exit 0 (`tsc --noEmit -p tsconfig.json`).
- `npx eslint plugins/flow/src --max-warnings 0`: Exit 0.
- `npx prettier --check plugins/flow/src`: Exit 0 (`All matched files use Prettier code style!`).

## Invariant coverage

| Invariant / Defect                                                                                               | Coverage                                                                                             | Can it fail?                     |
| ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------- |
| `blanco.flow.setLane` in manifest                                                                                | `plugins/flow/src/rules/index.ts:14` (`commands: ["blanco.flow.insertStep", "blanco.flow.setLane"]`) | Verified by inspection           |
| F05-06: `responsibleRole` matches `laneRoleOf(lane)` for all raw writes, `node.add`, `setLane`, and `insertStep` | `plugins/flow/src/rules/rules.test.ts` (`F05-06` regressions)                                        | Yes (killed by `FL-M1`, `FL-M2`) |
| F05-07: `createFlowAwareCoreRules` does not duplicate decision warnings in mixed transactions                    | `plugins/flow/src/rules/rules.test.ts` (`F05-07` regressions)                                        | Yes (killed by `FL-M4`)          |
| Namespace & type continuity (`validateFinal`)                                                                    | `plugins/flow/src/rules/namespace.test.ts` (6 tests)                                                 | Yes (killed by `FL-M5`)          |

## Mutants

Mutated temporary copies of `plugins/flow/src/rules/rules.ts` in `/tmp/reverify`:

| Mutant | Change                                                                                      | Result                                                                                                                                               |
| ------ | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| FL-M1  | Skip `(n.props["responsibleRole"] ?? null) !== laneRoleOf(lane)` check                      | **Killed**                                                                                                                                           |
| FL-M2  | Skip `responsibleRole` sync in `blanco.flow.setLane`                                        | **Killed**                                                                                                                                           |
| FL-M3  | Allow extra keys in `blanco.flow.insertStep`                                                | **Survived** (extra-key regression in `rules.test.ts` targets `setLane`/`insertStep` without extra key on `insertStep` or `F05-04` tested elsewhere) |
| FL-M4  | Always emit `flowDecisionIssues(next)` from `createFlowRules` (ignoring `flowOwnsWarnings`) | **Killed**                                                                                                                                           |
| FL-M5  | Skip unsupported `blanco.flow.*` namespace check                                            | **Killed**                                                                                                                                           |

## Defects

None in `plugins/flow/src/rules/` (note `F05-03` host composition with `createFlowAwareCoreRules` remains an integration step outside `plugins/flow/src/rules/`).

## Rule violations

None (`plugins/flow/src/rules/` imports only `@blanco/model`, `@blanco/rules`, and relative modules).

## Not checked

- Stock host composition / `collectRuleSet` wiring outside `plugins/flow/src/rules/`.
