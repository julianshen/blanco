# TASK-50: public type surface check verification

## Verdict

**Pass with fixes.** The check catches every Konva/Yjs leak I could construct through the listed
public-type shapes, and it is fast. One gap remains: a public entry point with a syntax error, or a
type error that erases a forbidden type to `any`, passes with no violations. That is the
"cannot pass vacuously" requirement, so it needs a diagnostics guard.

Reproduction ran before the implementation was read. The shipped suite passed
`npx vitest run tools/types` with 19 tests in 0.63 s. The workspace check itself ran three times in
**298 ms, 303 ms and 335 ms**. Adversarial work ran in
`/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/opencode/t50-verify.hDXNDH`, a copy outside the
repository with real `yjs@13.6.33`, `lib0@0.2.120` and `react-konva` installed. No repository file
was edited except this report.

## Codex's four mutations

Each mutation was re-run separately in the scratch copy and restored afterward.

| Mutation                                                                                      | Result                                                                                                                                                |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| M02: `document?: import("yjs").Doc` on `TextEditOp`                                           | **Caught.** `@blanco/model.TextEditOp -> document -> annotation Doc -> node_modules/yjs/dist/src/index.d.ts`                                          |
| Indirect: `nativeStage?: Konva.Stage` on `StageBinding`, reached through `BoardProviderProps` | **Caught.** `@blanco/react.BoardProviderProps -> stageBinding -> nativeStage -> annotation Konva.Stage -> node_modules/konva/lib/_FullInternals.d.ts` |
| Inferred return: `export const engineDocument = () => new Doc()` in editor                    | **Caught.** `@blanco/editor.engineDocument -> call -> return -> Doc -> node_modules/yjs/dist/src/utils/Doc.d.ts`                                      |
| Type argument: `ReadonlyMap<string, Konva.Node>` on `Editor`                                  | **Caught.** `@blanco/editor.Editor -> nativeNodes -> annotation type argument 2 Konva.Node -> node_modules/konva/lib/_FullInternals.d.ts`             |

The exact valid mutation 4 needed the default import (`import type Konva from "konva"`); an invalid
`import("konva").Node` erases to `any` and is covered by the finding below.

## Adversarial probes

A fixture suite in the scratch copy exercises the walker directly. All of these were caught with a
chain:

| Shape                                                                                            | Result                                                          |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| Yjs type in an unused generic default (`interface G<T = Doc>`, `<T = Doc>() => T`)               | Caught through the type-parameter default.                      |
| Conditional type (`T extends string ? Doc : number`), concrete conditional, and generic `result` | Caught through the conditional's check/extends/branches.        |
| Mapped types (`{ [K in "doc"]: Doc }` and `{ [K in keyof T]: Doc }`)                             | Caught.                                                         |
| Class heritage (`class Inherits extends Doc`)                                                    | Caught through the extends clause.                              |
| `export * as Y from "yjs"` and `export * as A from "allowed2"`                                   | Both caught; allowed-package re-exports do not hide the origin. |
| Yjs only in an overload signature (`over(doc: Doc): string`)                                     | Caught through the overload declaration.                        |
| Konva through `ComponentProps<typeof Native>`, where `Native` takes `{ stage: Node }`            | Caught through React's conditional type.                        |
| `Promise<Doc>`, `(doc: Doc) => void` callback, and an annotated `Promise<Doc>` return            | All caught.                                                     |
| Yjs and Konva re-exported through `allowed` and then `allowed2`                                  | Caught; the chain reaches the forbidden declaration.            |

The missing-entry case also fails correctly: `findEngineTypes` throws when the entry source is not
in the program, and unsupported manifest export mappings throw before walking. The check remains
fast, under 0.4 s for the workspace in the scratch copy.

## Findings

### TASK50-01 — Medium — A malformed public entry can pass vacuously

**Reproduction.** In the scratch fixture, an entry containing
`export interface BrokenKonva { stage: import("konva").NoSuchMember }` and the same with `yjs`
returns `[]`; `findEngineTypes` never sees a declaration for the unresolved member. An entry with a
syntax error (`export interface Broken { stage: `) also returns `[]` instead of throwing. The test
therefore passes even though the public entry did not load a valid type.

The walker checks `program.getSourceFile` and the module symbol, but it never inspects
`program.getSyntacticDiagnostics` or `program.getSemanticDiagnostics`. A typo or a parse error can
silently erase a forbidden type to `any`, which is exactly the vacuous pass the task asks the check
to prevent.

**Suggested fix.** Before walking, fail on syntactic and semantic diagnostics in the public entry
files (or all non-default-library program sources) with the diagnostic file and message. Add tests
for: a missing entry file, a syntax error in an entry, and an unresolved import type such as
`import("konva").NoSuchMember` and `import("yjs").NoSuchMember`.

## Rule violations

None. The check and its fixtures are under `tools/types`; no package source was changed, and the
existing Vitest discovery already runs the test. The scratch mutations were all outside the
repository.

## Not checked

- Alternative package-manager layouts (pnpm/yarn symlinks) and `paths` aliases that do not contain
  `node_modules` in the declaration filename.
- Types hidden behind a dependency's own unresolved or `any` types beyond the diagnostics gap above.
- Browser or runtime behavior; this task is a TypeScript program walk only.

## Re-verify

**Verdict: TASK50-01 is closed as scoped. Pass.**

The reproduction ran before `tools/types/public-types.js` was read. A full copy of the working tree
was made at `/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/opencode/t53-verify`; every mutation
ran there and was restored (`cmp` confirmed). No repository file was edited except this report.

Baseline in the copy: `npx vitest run tools/types --no-color` passed 23 tests in 983 ms.

| Probe (scratch copy)                                                                                       | Earlier result | Re-verify result                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Append a syntax error (`export interface BrokenSyntax { stage: `) to `packages/model/src/index.ts`         | returned `[]`  | **Caught.** Test fails with `Invalid public entry @blanco/model: … error TS1110: Type expected` and `TS1005: '}' expected`.                                |
| Append `export interface BrokenKonva { stage: import("konva").NoSuchMember }` to the model entry           | returned `[]`  | **Caught.** `error TS2694: … has no exported member 'NoSuchMember'`.                                                                                       |
| Append `export interface BrokenYjs { doc: import("yjs").NoSuchMember }` to the model entry                 | returned `[]`  | **Caught.** `error TS2307: Cannot find module 'yjs'`. `yjs` is not installed in this checkout; the fixture supplies it and pins `TS2694` for both engines. |
| Add a valid leak, `export interface LeakedImported { stage: import("konva").default.Stage }`, to the entry | —              | **Caught by the walk.** `@blanco/model.LeakedImported -> stage -> annotation default.Stage -> node_modules/konva/lib/_FullInternals.d.ts`.                 |
| Put the same valid leak in imported, re-exported `packages/model/src/validate.ts`                          | —              | **Caught by the walk.** Same chain, so the diagnostics guard did not mask a real leak.                                                                     |

Read after the reproduction: `assertValidEntry` collects `program.getSyntacticDiagnostics(source)`
and `program.getSemanticDiagnostics(source)` and throws with the entry name and formatted
diagnostics before `findEngineTypes` walks exports (`tools/types/public-types.js:236-249`, called at
line 259). The three new cases are covered by the tests at
`tools/types/public-types.test.js:133-156` (missing entry, `TS1110`, and `TS2694` for `konva` and
`yjs`). This matches the "Fixes" description in `TASK-50-codex.md`.

**Residual scope note, not a failure of the accepted fix.** The diagnostics are computed for each
manifest entry source only. A syntax error, or an unresolved member such as
`import("konva").NoSuchMember`, inside an imported and re-exported module (for example
`packages/model/src/validate.ts`) still leaves the workspace check green (23 passed), because the
error belongs to that file; a valid Konva type in the same imported module is still caught by the
walk. The finding offered "public entry files (or all non-default-library program sources)" as
acceptable; this fix chose entry files. If the broader vacuous-pass class on public modules must be
closed, collect diagnostics from every non-default-library program source and add the
imported-module fixtures.

No rule violations. `apps/server` was not touched. Still not checked: alternative package layouts
(unchanged from the original report) and browser or runtime behavior.
