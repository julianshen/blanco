# TASK-19 U-06 (sequence) Re-verification Report

## Verdict

**pass** — All four defects (`S06-01` through `S06-04`) from `TASK-19-sequence-verify-codex.md` are fixed, all 22 tests in `plugins/sequence/src` pass, and all 5 tested mutants are killed.

## Done-check output

- `npx vitest run plugins/sequence/src`: Exit 0 — `Test Files  2 passed (2)`, `Tests  22 passed (22)` (`namespace.test.ts`: 5, `rules.test.ts`: 17, `121ms`).
- `npm run typecheck -w @blanco/plugin-sequence`: Exit 0 (`tsc --noEmit -p tsconfig.json`).
- `npx eslint plugins/sequence/src --max-warnings 0`: Exit 0.
- `npx prettier --check plugins/sequence/src`: Exit 0 (`All matched files use Prettier code style!`).

## Invariant coverage

| Invariant / Defect                                                                                                       | Coverage in `plugins/sequence/src/rules/rules.test.ts`   | Can it fail?           |
| ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- | ---------------------- |
| S06-01: branch references belong to containing fragment; exit clears `branchId` and warns on both command and raw writes | `S06-01` regressions + branch-exit warning tests         | Yes (killed by `S-M1`) |
| S06-02: `timelineSiblings` includes sibling fragments so top-level `first` orders before an earlier fragment             | `S06-02` regression                                      | Yes (killed by `S-M2`) |
| S06-03: activation `participantId` and `startEventId`/`endEventId` resolve to valid types in timeline order              | `S06-03` regression                                      | Yes (killed by `S-M3`) |
| S06-04: `blanco.sequence.reorder` rejects extra keys on payload and anchor variants                                      | `S06-04` regression                                      | Yes (killed by `S-M4`) |
| Namespace & type continuity (`validateFinal`)                                                                            | `plugins/sequence/src/rules/namespace.test.ts` (5 tests) | Yes (killed by `S-M5`) |

## Mutants

Mutated temporary copies of `plugins/sequence/src/rules/rules.ts` in `/tmp/reverify`:

| Mutant | Change                                                                 | Result     |
| ------ | ---------------------------------------------------------------------- | ---------- |
| S-M1   | Drop `branchId: null` clear on fragment change in `authorizeAndExpand` | **Killed** |
| S-M2   | Exclude fragments from `timelineSiblings`                              | **Killed** |
| S-M3   | Skip activation `participantId` validation                             | **Killed** |
| S-M4   | Allow extra keys in `blanco.sequence.reorder` input                    | **Killed** |
| S-M5   | Skip unsupported `blanco.sequence.*` namespace check                   | **Killed** |

## Defects

None.

## Rule violations

None (`plugins/sequence/src/rules/` imports only `@blanco/model`, `@blanco/rules`, and relative modules).

## Not checked

- Desktop/phone UI and SVG export (out of scope for pure rules).
