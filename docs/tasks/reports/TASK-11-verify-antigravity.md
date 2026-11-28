# TASK-11 Verification Report (Antigravity)

## Verdict

**pass**

Scoped tests (`vitest`: 5 files, 51 tests), typecheck, ESLint, and Prettier all pass on `packages/editor/src/`. All core invariants and coordinator review fixes (items 1–3: `skipped`, `Editor.estimate`, `incomplete` partial-batch handling, internal `createObjectCommands`) are verified.

## Done-check output

```text
$ git status --short packages/editor
 M packages/editor/src/commands.test.ts
 M packages/editor/src/commands.ts
 M packages/editor/src/contracts.ts
 M packages/editor/src/create-editor.test.ts
 M packages/editor/src/create-editor.ts
 M packages/editor/src/fixes.test.ts
 M packages/editor/src/registry.test.ts
 M packages/editor/src/registry.ts
 M packages/editor/src/test-fake-session.ts
?? packages/editor/editor
?? packages/editor/src/object-command-data.ts
?? packages/editor/src/object-commands.test.ts
?? packages/editor/src/object-commands.ts

$ npx vitest run packages/editor/src
 ✓ packages/editor/src/registry.test.ts (4 tests) 8ms
 ✓ packages/editor/src/fixes.test.ts (16 tests) 13ms
 ✓ packages/editor/src/create-editor.test.ts (5 tests) 19ms
 ✓ packages/editor/src/commands.test.ts (3 tests) 18ms
 ✓ packages/editor/src/object-commands.test.ts (23 tests) 170ms
 Test Files  5 passed (5)
      Tests  51 passed (51)

$ npm run typecheck -w @blanco/editor
> tsc --noEmit -p tsconfig.json (exit 0)

$ npx eslint packages/editor/src --max-warnings 0
(exit 0)

$ npx prettier --check packages/editor/src
All matched files use Prettier code style!
```

## Invariant coverage

| Invariant                                                                                                                         | Test                                                                                                                        | Can it fail                                                 |
| --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| One command is one transaction (C-04)                                                                                             | `object-commands.test.ts`: `C-04: create uses defaults, host ids, current group and one transaction`                        | Yes (`expect(s.submitted).toHaveLength(1)`)                 |
| Group then dissolve preserves world corners within 1e-9 under rotated parent (arch p5)                                            | `object-commands.test.ts`: `arch p5: group and dissolve preserve all world corners inside a rotated parent`                 | Yes (`toBeCloseTo(..., 9)` on all 4 corners of `a` and `b`) |
| Duplicate remaps internal edges and frees external bound endpoints (E-06)                                                         | `object-commands.test.ts`: `E-06: duplicate remaps internal edges and frees external endpoints`                             | Yes (killed M4b)                                            |
| Input ID permutation preserves resulting scene (hard rule 5)                                                                      | `object-commands.test.ts`: `hard rule 5: input id permutation preserves resulting scene`                                    | Yes (`expect(a.scene()).toEqual(b.scene())`)                |
| Move skips & names locked nodes and converts world delta under rotated parent (E-02)                                              | `object-commands.test.ts`: `E-02: move skips and names locked nodes and converts world delta`                               | Yes (killed M1)                                             |
| Order commands sort as intended with `compareOrder` (R-11)                                                                        | `object-commands.test.ts`: `R-11: order directions sort among siblings`                                                     | Yes                                                         |
| Every write command unavailable for viewer with reason                                                                            | `object-commands.test.ts`: `all write commands are unavailable for a viewer with a reason`                                  | Yes                                                         |
| Oversized paste: `estimate` reports 3 txns; execution gives 3 receipts with one `undoGroup`, chained `dependsOn`, <= 100 ops each | `object-commands.test.ts`: `arch p24: 250-line paste estimates and executes as three chained transactions in one undoGroup` | Yes (killed M2, M3, M6)                                     |
| Parents added before children in oversized template batches                                                                       | `object-commands.test.ts`: template batching test                                                                           | Yes                                                         |
| Mid-batch failure returns `ok: true` with accepted `batch` and `incomplete`                                                       | `object-commands.test.ts`: batch failure at batch 2/3 tests                                                                 | Yes (killed M5)                                             |
| Every submitted transaction passes `runTransaction` with `coreShapes` + `coreRules`                                               | `object-commands.test.ts`: `setup()` wraps `session.submit` with `runTransaction(coreRules)`                                | Yes                                                         |

## Mutants

Tested against a temporary copy of `packages/editor/src/` outside the workspace:

- `M1`: `object-commands.ts` `core.node.move` (`const movable = nodes;`, dropped lock filter) -> **KILLED**
- `M2`: `object-commands.ts` oversized batch (`const undoGroup = undefined;`) -> **KILLED**
- `M3`: `object-commands.ts` oversized batch (dropped `dependsOn: [previous.txnId]`) -> **KILLED**
- `M4`: `object-commands.ts` `parseFragment` `freeOutside` (returned `e` unchanged; `parseFragment` allows outside targets for templates and `moveEndpoint` handles copying separately) -> **SURVIVED**
- `M4b`: `object-commands.ts` `moveEndpoint` (`if (ep.kind === "bound") return ep;`, kept external bound endpoint on copy) -> **KILLED**
- `M5`: `object-commands.ts` mid-batch failure (`return result;` instead of returning `ok: true` with `incomplete`) -> **KILLED**
- `M6`: `object-commands.ts` `estimate` (`transactions: 0`) -> **KILLED**

## Defects

None in `packages/editor/src/`.

## Rule violations

- Stray symlink `packages/editor/editor -> /Users/julianshen/prj/blanco/packages/editor` exists in `packages/editor/` (outside `packages/editor/src/`). No violations in `packages/editor/src/`.

## Not checked

- Real `@blanco/local` IndexedDB durability and actual grouped undo execution (verified separately in TASK-13).
- Browser/DOM/Konva pointer delivery.
