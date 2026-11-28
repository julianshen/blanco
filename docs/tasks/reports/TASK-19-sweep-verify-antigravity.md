# TASK-19 Namespace Sweep Verification Report

## Verdict

**pass** — All eight plugins (`kanban`, `org`, `workshop`, `rack`, `architecture`, `flow`, `sequence`, `fab`) enforce the namespace and type-continuity rules from `docs/tasks/TASK-19-domain-rules.md`, and all `rules` test suites, lints, and formatting checks pass. (Note: `npm run typecheck -w @blanco/plugin-kanban` currently fails due to 2 pre-existing `TS2375` errors in `packages/react/src/panels.tsx`, outside `src/rules/`.)

## Done-check output

| Plugin         | Vitest (`plugins/<name>/src`)                                                                  | Typecheck (`-w @blanco/plugin-<name>`)                             | ESLint (`--max-warnings 0`) | Prettier (`--check`) |
| -------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------------- | -------------------- |
| `kanban`       | 3 files, 18 tests passed (`namespace.test.ts`: 5, `rules.test.ts`: 8, `kanban-ui.test.tsx`: 5) | Failed in `../../packages/react/src/panels.tsx:510,522` (`TS2375`) | Exit 0                      | Exit 0               |
| `org`          | 2 files, 14 tests passed (`namespace.test.ts`: 5, `rules.test.ts`: 9)                          | Exit 0                                                             | Exit 0                      | Exit 0               |
| `workshop`     | 2 files, 13 tests passed (`namespace.test.ts`: 5, `rules.test.ts`: 8)                          | Exit 0                                                             | Exit 0                      | Exit 0               |
| `rack`         | 2 files, 20 tests passed (`namespace.test.ts`: 5, `rack.test.ts`: 15)                          | Exit 0                                                             | Exit 0                      | Exit 0               |
| `architecture` | 1 file, 23 tests passed (`rules.test.ts`: 23)                                                  | Exit 0                                                             | Exit 0                      | Exit 0               |
| `flow`         | 2 files, 25 tests passed (`namespace.test.ts`: 6, `rules.test.ts`: 19)                         | Exit 0                                                             | Exit 0                      | Exit 0               |
| `sequence`     | 2 files, 22 tests passed (`namespace.test.ts`: 5, `rules.test.ts`: 17)                         | Exit 0                                                             | Exit 0                      | Exit 0               |
| `fab`          | 2 files, 24 tests passed (`namespace.test.ts`: 5, `rules.test.ts`: 19)                         | Exit 0                                                             | Exit 0                      | Exit 0               |

## Invariant coverage

| Invariant (`docs/tasks/TASK-19-domain-rules.md`)                                                                                    | Coverage                                                                                                                 | Can it fail?                              |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| `validateFinal` rejects any node or edge whose type is in the plugin's namespace (`<pluginId>.*`) but not defined by the plugin     | `namespace.test.ts` in `kanban`, `org`, `workshop`, `rack`, `flow`, `sequence`, `fab`; `rules.test.ts` in `architecture` | Yes (verified in `S-M5`, `FL-M5`, `A-M1`) |
| Changing an object's type in place (`edge.put` / `node.add`) or remove-and-readd is rejected when either type belongs to the plugin | `namespace.test.ts` (all 7) + `rules.test.ts` (`architecture`)                                                           | Yes (verified in `A-M2`)                  |

## Mutants

Covered in the per-plugin re-verification reports (`S-M5`, `FL-M5`, `A-M1`, `A-M2`: all 4 killed).

## Defects

None in any plugin's `src/rules/`. (The `packages/react/src/panels.tsx` `TS2375` error affecting `@blanco/plugin-kanban` typecheck is reported in `TASK-26-verify-antigravity.md`.)

## Rule violations

None observed in any plugin's `src/rules/`.

## Not checked

- Root-level repo checks (`npm run format`, `npm run check`) per `VERIFY.md`.
