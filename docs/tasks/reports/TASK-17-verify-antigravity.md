# TASK-17 Verification Report (Antigravity)

## Verdict

**pass**

All scoped tests (`vitest`: 4 files, 44 tests across `plugins/kanban/src` and `packages/rules/src`), typechecks (`tsconfig.json` for both packages), ESLint (`--max-warnings 0`), and Prettier checks pass. Hard rule 10 (`hardWip`, card/column parenting under raw ops and `blanco.kanban.move`), concurrent move single-parent invariant, anchor ordering, warning-severity non-rejection in `pipeline.ts`, and pure server-rule import boundaries are verified.

## Done-check output

```text
$ git status --short plugins/kanban packages/rules/src/pipeline.ts
 M packages/rules/src/pipeline.ts
 M plugins/kanban/src/rules/index.ts
?? plugins/kanban/src/rules/rules.test.ts
?? plugins/kanban/src/rules/rules.ts
?? plugins/kanban/src/rules/shapes.ts

$ npx vitest run plugins/kanban/src packages/rules/src
 ✓ packages/rules/src/helpers.test.ts (4 tests) 3ms
 ✓ packages/rules/src/pipeline.test.ts (21 tests) 27ms
 ✓ packages/rules/src/core/core.test.ts (11 tests) 6ms
 ✓ plugins/kanban/src/rules/rules.test.ts (8 tests) 5ms
 Test Files  4 passed (4)
      Tests  44 passed (44)

$ npm run typecheck -w @blanco/rules
> tsc --noEmit -p tsconfig.json (exit 0)

$ npx tsc --noEmit -p plugins/kanban/tsconfig.json
(exit 0)

$ npx eslint plugins/kanban/src packages/rules/src/pipeline.ts --max-warnings 0
(exit 0)

$ npx prettier --check plugins/kanban/src packages/rules/src/pipeline.ts
All matched files use Prettier code style!
```

## Invariant coverage

| Invariant                                                                                                              | Test                                                                                                                          | Can it fail          |
| ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| U-03 / hard rule 10: raw `node.place` and `blanco.kanban.move` into full column rejected under `hardWip`, warn without | `rules.test.ts`: `U-03: raw node.place into full column rejected with hardWip and warns without; same via blanco.kanban.move` | Yes (killed M1)      |
| U-03: two concurrent moves of one card applied in either order leave it in one column                                  | `rules.test.ts`: `U-03: two concurrent moves of one card applied in either order leave it in exactly one column`              | Yes                  |
| Card parent must be column (raw `node.place` onto board or root rejected)                                              | `rules.test.ts`: `A raw node.place of card onto board or root is rejected`                                                    | Yes (killed M2)      |
| Column parent must be board                                                                                            | Checked in `rules.ts:228-236`; no dedicated test                                                                              | **No** (M3 survived) |
| Anchor kinds (`first`, `last`, `before`, `after`, `key`) produce expected sort order                                   | `rules.test.ts`: `Moving within a column with each anchor kind produces keys that sort as asked`                              | Yes (killed M4)      |
| Pre-existing overfull unaffected column does not block unrelated edits                                                 | `rules.test.ts`                                                                                                               | Yes (killed M6)      |
| TR-46 scene passes `validateFinal` and move to `review` sets parent and order                                          | `rules.test.ts`: `TR-46 scene passes validateFinal and moving TR-46 to review gives expected parent and order`                | Yes                  |
| Hard rule 11: unknown props on card survive move                                                                       | `rules.test.ts`: `hard rule 11: unknown props on a card survive a move`                                                       | Yes                  |
| `pipeline.ts`: `validateFinal` `severity: "warning"` does not reject and appends to `warnings`                         | `packages/rules/src/pipeline.test.ts`                                                                                         | Yes                  |
| `KANBAN_MANIFEST` equals `contracts-draft/examples/kanban.manifest.json`                                               | Inspected `plugins/kanban/src/rules/index.ts` vs `contracts-draft/examples/kanban.manifest.json`                              | N/A                  |

## Mutants

Tested against a temporary copy of `plugins/kanban/src/rules/` outside the workspace:

- `M1`: `rules.ts` forced `severity: "warning"` even when `hardWip` is true -> **KILLED**
- `M2`: `rules.ts` disabled card parent=column check in `validateFinal` -> **KILLED**
- `M3`: `rules.ts` disabled column parent=board check in `validateFinal` -> **SURVIVED** (no test places a column at root or under a non-board)
- `M4`: `rules.ts` swapped `before`/`after` logic in `computePlacement` -> **KILLED**
- `M5`: `rules.ts` relaxed `card?.type !== "blanco.kanban.card"` to `!card` -> **SURVIVED** (no test passes a board/column ID as `cardId`)
- `M6`: `rules.ts` checked all columns instead of `affectedColumnIds` -> **KILLED**

## Defects

None in implementation; two low-priority test-coverage gaps noted in `M3` and `M5` above.

## Rule violations

None. `plugins/kanban/src/rules/` imports only `@blanco/model` and `@blanco/rules` (no `@blanco/editor`, DOM, Konva, Yjs, or Node APIs); no module-level mutable state; checklist is keyed by stable item ID (hard rule 5).

## Not checked

- Kanban UI / browser rendering (out of scope for TASK-17).
