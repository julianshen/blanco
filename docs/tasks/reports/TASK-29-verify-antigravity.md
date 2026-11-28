# TASK-29 Plugin Authorization Verification Report

## Verdict

**pass** — Every one of the eight plugins (`kanban`, `org`, `workshop`, `rack`, `architecture`, `flow`, `sequence`, `fab`) rejects `viewer` and `commenter` with `PERMISSION_DENIED` at the top of `authorizeAndExpand` before any command dispatch or input validation, editors and owners still pass, all scoped done-checks pass, and all 16 authorization mutants (dropping `viewer` or `commenter` in each plugin) are killed.

## Done-check output

| Plugin         | Vitest (`plugins/<name>/src`)      | Typecheck (`-w @blanco/plugin-<name>`) | ESLint (`--max-warnings 0`) | Prettier (`--check`) |
| -------------- | ---------------------------------- | -------------------------------------- | --------------------------- | -------------------- |
| `kanban`       | 3 files, 20 tests passed (`597ms`) | Exit 0                                 | Exit 0                      | Exit 0               |
| `org`          | 2 files, 16 tests passed (`109ms`) | Exit 0                                 | Exit 0                      | Exit 0               |
| `workshop`     | 2 files, 15 tests passed (`109ms`) | Exit 0                                 | Exit 0                      | Exit 0               |
| `rack`         | 2 files, 22 tests passed (`112ms`) | Exit 0                                 | Exit 0                      | Exit 0               |
| `architecture` | 1 file, 25 tests passed (`129ms`)  | Exit 0                                 | Exit 0                      | Exit 0               |
| `flow`         | 2 files, 27 tests passed (`113ms`) | Exit 0                                 | Exit 0                      | Exit 0               |
| `sequence`     | 2 files, 24 tests passed (`112ms`) | Exit 0                                 | Exit 0                      | Exit 0               |
| `fab`          | 2 files, 26 tests passed (`113ms`) | Exit 0                                 | Exit 0                      | Exit 0               |

## Invariant coverage

| Invariant (`TASK-19-domain-rules.md` "Authorization in every plugin")                                          | Evidence across all 8 plugins                                                                                                                                               | Can it fail?                                                 |
| -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `viewer` and `commenter` return `PERMISSION_DENIED` at the top of `authorizeAndExpand` before command dispatch | First statement of `authorizeAndExpand` in all 8 `plugins/*/src/rules/rules.ts`; `arch p11: denies viewer/commenter before dispatching plugin commands` tests in each suite | Yes (all 16 `drop viewer` / `drop commenter` mutants killed) |
| `editor` and `owner` still pass                                                                                | Existing command tests in all 8 suites run as `editor` or `owner` and pass                                                                                                  | Yes                                                          |

## Mutants

Mutated temporary copies of all eight `plugins/<name>/src/rules/rules.ts` files in `/tmp/task29-verify`:

| Plugin         | Drop `viewer` check | Drop `commenter` check |
| -------------- | ------------------- | ---------------------- |
| `kanban`       | **Killed**          | **Killed**             |
| `org`          | **Killed**          | **Killed**             |
| `workshop`     | **Killed**          | **Killed**             |
| `rack`         | **Killed**          | **Killed**             |
| `architecture` | **Killed**          | **Killed**             |
| `flow`         | **Killed**          | **Killed**             |
| `sequence`     | **Killed**          | **Killed**             |
| `fab`          | **Killed**          | **Killed**             |

## Defects

None.

## Rule violations

None.

## Not checked

- Host service role resolution and routing outside direct `DomainRules.authorizeAndExpand` calls.
- Root-level repo checks (`npm run format`, `npm run check`) per `VERIFY.md`.
