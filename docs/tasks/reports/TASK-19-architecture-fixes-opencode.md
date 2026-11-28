# TASK-19 U-04 Architecture fixes (opencode)

## Verdict

**pass (scoped)** — Added failing-first/repro-strengthening tests for hard rule 10 raw `edge.put` compatibility and command-level incompatibility. Surviving mutants M1/M2/M4 from `TASK-19-architecture-verify-opencode.md` are killed by new tests. No production rule logic change was required in `plugins/architecture/src/rules/`.

## Changes

- `plugins/architecture/src/rules/rules.test.ts`
  - Strengthened raw `edge.put` hard-rule-10 coverage with incompatible bound-bound cases: `in->in`, `out->out`, `in->out`, same node/port, missing port. Asserts rejection and accepts `RULE_VIOLATION`/`VALIDATION` (pipeline may reject port/direction at validation stage).
  - Strengthened connect incompatibility coverage to assert command rejection code/message and added direct `authorizeAndExpand` incompatibility assertion (`RULE_VIOLATION`, message contains `compatible`) to kill M1.

## Mutant recheck

Ran in `/tmp/task19-arch-verify` (temp copy outside repo; symlinked `node_modules`) with updated `rules.test.ts` copied in.

| Mutant | Change                                                         | Result                                                                    |
| ------ | -------------------------------------------------------------- | ------------------------------------------------------------------------- |
| M1     | Removed `authorizeAndExpand` endpoint compatibility check      | **Killed** (direct `authorizeAndExpand` incompatibility assertion failed) |
| M2     | Removed `validateFinal` bound-bound compatibility issue branch | **Killed** (raw incompatible bound-bound cases rejected by tests)         |
| M3     | `onTargetRemoved` always returns `free-endpoint`               | **Killed** (existing disposition test failed)                             |
| M4     | Removed entire bound-bound `validateFinal` validation block    | **Killed** (raw incompatible bound-bound cases rejected by tests)         |

## Done-check output

Ran in `/Users/julianshen/prj/blanco`:

`npx vitest run plugins/architecture/src && npm run typecheck -w @blanco/plugin-architecture && npx eslint plugins/architecture/src --max-warnings 0 && npx prettier --check plugins/architecture/src`

```text
 RUN  v5.1.2 /Users/julianshen/prj/blanco
 ✓ plugins/architecture/src/rules/rules.test.ts (7 tests)
 Test Files  1 passed (1)
      Tests  7 passed (7)

> @blanco/plugin-architecture@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json

Checking formatting...
All matched files use Prettier code style!
```

## Defects

- **D19-ARCH-01 (hard rule 10, test gap):** fixed by raw incompatible `edge.put` bound-bound cases exercising `runTransaction`/`validateFinal`.
- **D19-ARCH-02 (command-level incompatibility test weakness):** fixed by direct `authorizeAndExpand` rejection assertion.

No production code defect found requiring behavior change in `plugins/architecture/src/rules/`; existing rule logic already rejected incompatible bound-bound edges, but tests did not prove it.

## Not checked

- Desktop/phone UI, SVG export, editor integration.
- Full repo checks / `tools/repo/no-symlinks.test.js`.
- Concurrency/race behavior (not named by U-04 spec).
- Point-bound endpoint combinations beyond existing tests.
