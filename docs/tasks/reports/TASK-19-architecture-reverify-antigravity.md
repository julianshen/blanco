# TASK-19 U-04 (architecture) Re-verification Report

## Verdict

**pass** — All five defects (`D19-ARCH-03` through `D19-ARCH-07`) from `TASK-19-architecture-reverify-codex.md` are fixed, all 23 tests in `plugins/architecture/src` pass, and all 5 tested mutants are killed.

## Done-check output

- `npx vitest run plugins/architecture/src`: Exit 0 — `Test Files  1 passed (1)`, `Tests  23 passed (23)` (`167ms`).
- `npm run typecheck -w @blanco/plugin-architecture`: Exit 0 (`tsc --noEmit -p tsconfig.json`).
- `npx eslint plugins/architecture/src --max-warnings 0`: Exit 0.
- `npx prettier --check plugins/architecture/src`: Exit 0 (`All matched files use Prettier code style!`).

## Invariant coverage

| Invariant / Defect                                                                               | Coverage in `plugins/architecture/src/rules/rules.test.ts`                                                          | Can it fail?           |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| D19-ARCH-03: unsupported `blanco.architecture.*` node and edge types rejected in `validateFinal` | `U-04 regression: owned alternate type...`, `final validation rejects stored unknown node types...`                 | Yes (killed by `A-M1`) |
| D19-ARCH-04: type continuity on existing IDs (`edge.put`, `connect`, remove+readd)               | `U-04 regression: raw replacement cannot escape...`, `connect cannot repurpose...`, `removal followed by re-add...` | Yes (killed by `A-M2`) |
| D19-ARCH-05: nested `connect` fallback composes full ancestor transform (including rotation)     | `U-04 regression: nested fallback composes parent rotation 0` & `1.5707...`                                         | Yes (killed by `A-M3`) |
| D19-ARCH-06: `connect` and raw `edge.put` refuse unfamiliar version / in-place version downgrade | `U-04 regression: connect keeps existing newer plugin version...`, `raw edge.put cannot downgrade...`               | Yes (killed by `A-M4`) |
| D19-ARCH-07: `connect` refuses undeclared keys at root and `from`/`to`                           | `U-04 regression: connect refuses undeclared keys...`                                                               | Yes (killed by `A-M5`) |

## Mutants

Mutated temporary copies of `plugins/architecture/src/rules/rules.ts` in `/tmp/reverify`:

| Mutant | Change                                                        | Result     |
| ------ | ------------------------------------------------------------- | ---------- |
| A-M1   | Skip unsupported `blanco.architecture.*` edge type check      | **Killed** |
| A-M2   | Skip `before.type !== object.type` continuity check           | **Killed** |
| A-M3   | Use local node pose instead of `worldPort` for `fromFallback` | **Killed** |
| A-M4   | Allow `connect` on `existing.v !== 1`                         | **Killed** |
| A-M5   | Allow extra keys in `connect` input                           | **Killed** |

## Defects

None.

## Rule violations

None (`plugins/architecture/src/rules/rules.ts` imports `@blanco/geometry`, `@blanco/model`, `@blanco/rules`, and `./shapes`).

## Not checked

- Browser editor integration and SVG export (out of scope for pure rules).
