# TASK-50: public type surface check

## Result

Hard rule 2's public type check is part of `npm test` and found no Konva or Yjs declarations reachable from the current public entry points of `@blanco/model`, `@blanco/session`, `@blanco/editor`, or `@blanco/react`. Three direct runs of the workspace check took **561 ms, 439 ms, and 355 ms**.

The TypeScript compiler program starts at the manifest export targets and follows declaration and inference edges across workspace and external packages. Each diagnostic names the public export, a path through members or signatures, and the forbidden declaration file. The walker checks syntax when the compiler can erase an alias or indexed access, and visits recursive generic declarations and their arguments without expanding an unbounded sequence of instances. Private implementation fields and hidden overload implementations stay outside the public walk. Protected members are checked.

## Files

- `tools/types/public-types.js`
- `tools/types/public-types.test.js`
- `docs/tasks/reports/TASK-50-codex.md`

The existing Vitest discovery pattern already includes `tools/**/*.test.js`, so no package-script change was needed.

## Exports

- `findEngineTypes(program, entries)` returns one reachable forbidden declaration path per affected public export.
- `workspacePublicTypes(root)` runs the check over the four SDK package manifests and the workspace compiler configuration.

## Test-first evidence

The initial empty walker failed all 13 positive path assertions. Further fixtures reproduced the recursive type-alias walker exhausting the heap, a missing computed property key and setter parameter, and a false positive from an overload implementation. The final fixture suite covers these cases, the five forbidden package names or patterns, aliases and namespace re-exports, inheritance, generic constraints and arguments, inferred returns, and safe implementation-only types.

## Mutation proofs

I ran each mutation separately in a copy outside the repository and restored it before the next. The copy had real Yjs 13.6.33 and lib0 0.2.120 declarations unpacked under its `node_modules`. The workspace test passed before mutation. Each mutation made the following command exit 1 with the quoted diagnostic.

```sh
npm test -- tools/types/public-types.test.js -t 'workspace public types' --no-color
```

| Mutation                                                                                                                                                                      | Output excerpt                                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| M02. Added `document?: import("yjs").Doc` to `TextEditOp` in `packages/model/src/wire.ts`.                                                                                    | `@blanco/model.TextEditOp -> document -> annotation Doc -> node_modules/yjs/dist/src/index.d.ts`                                          |
| Indirect. Added `nativeStage?: Konva.Stage` to `StageBinding` in `packages/konva/src/stage.ts` and `stageBinding?: StageBinding` to `BoardProviderProps` via `@blanco/konva`. | `@blanco/react.BoardProviderProps -> stageBinding -> nativeStage -> annotation Konva.Stage -> node_modules/konva/lib/_FullInternals.d.ts` |
| Inferred return. Added `export const engineDocument = () => new Doc()` to `packages/editor/src/index.ts`.                                                                     | `@blanco/editor.engineDocument -> call -> return -> Doc -> node_modules/yjs/dist/src/utils/Doc.d.ts`                                      |
| Type argument. Added `nativeNodes?: ReadonlyMap<string, Konva.Node>` to the public `Editor` interface.                                                                        | `@blanco/editor.Editor -> nativeNodes -> annotation type argument 2 Konva.Node -> node_modules/konva/lib/_FullInternals.d.ts`             |

## Commands

| Command                                                                                    | Result                                                                                                                                               |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test -- tools/types --no-color`                                                       | 1 file, 19 tests passed in 0.65 s.                                                                                                                   |
| `npm run typecheck -w @blanco/model -w @blanco/session -w @blanco/editor -w @blanco/react` | All four workspaces exited 0.                                                                                                                        |
| `npx eslint tools/types --max-warnings 0`                                                  | Exit 0, no diagnostics.                                                                                                                              |
| `npx prettier --check tools/types docs/tasks/reports/TASK-50-codex.md`                     | All matched files use Prettier code style.                                                                                                           |
| `npm test -- --no-color` in the restored copy                                              | 87 files, 961 tests passed in 3.16 s. The copy retained the server manifest for boundary tests and omitted the in-progress server sources and tests. |

## Guesses

None. The check reads the explicit file targets used by the four current manifests and errors on an unsupported wildcard or conditional mapping.

## Contract problems

None found.

## Not verified

Alternative package-manager layouts were outside the check's npm workspace scope. The compiler walk complements module resolution and typechecking. A type that fails to resolve has no declaration origin for the walker to inspect.

## Fixes

**TASK50-01.** The compiler now checks each public entry file for syntactic and semantic
diagnostics before walking its exports. It fails with the public entry name, file, line, column,
TypeScript diagnostic code and message. The check covers the manifest entry files. The type walk
still follows reachable declarations through imported modules.

The three new invalid-source cases failed first with “expected [Function] to throw an error.”
The malformed interface now reports `TS1110: Type expected`. The nonexistent Konva and Yjs type
members now report `TS2694`. The missing-entry fixture pins the existing failure path.

`npm test -- tools/types --no-color` passed all 23 tests in 1.05 s, including the live workspace
check. `npx eslint tools/types --max-warnings 0` exited 0. Prettier passed for the tooling and report.
