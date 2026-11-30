# TASK-50: no Konva or Yjs in the public type surface (hard rule 2, OC-10)

Write directories: `tools/` (a new check and its test; `tools/eslint/` or a sibling such as
`tools/types/`), and the root `package.json` only to wire the check into `npm test` or
`npm run check`. Do not edit any package source. If the check finds a real leak, report it with
the path through the types rather than fixing it. Never check out, restore or stash any file.
OpenCode is editing `apps/server`; leave it alone.

Read: CLAUDE.md hard rule 2 (arch p26); `docs/specs/conformance.md` section 2 ("Full public type
surface — partial") and its mutation M02; `tools/eslint/policy.js` (react may import
`@blanco/konva`, so import rules alone cannot catch an indirect leak); each package's
`package.json` `exports` for `model`, `session`, `editor` and `react`.

## Behaviour

A test, run by `npm test`, that uses the TypeScript compiler API over the real workspace: start
from every export of the public entry points of `@blanco/model`, `@blanco/session`,
`@blanco/editor` and `@blanco/react`, walk the reachable declared and inferred types (properties,
call and construct signatures, parameters, return types, type arguments, aliases, heritage,
re-exports through allowed packages such as `@blanco/konva`), and fail if any reachable
declaration comes from a file under the `konva`, `react-konva`, `yjs`, `lib0` or `y-*` packages.
The failure message names the export and the chain of members that reached the engine type.
Standard library and React's own types are allowed. It must finish in a few seconds on this repo.

## Tests

- It passes on the current tree, or reports any real leak it finds.
- Mutation proofs in a copy outside the repo, each making the check fail with a useful chain:
  conformance M02 (a Yjs type on a model wire type), the conformance indirect case (a
  `Konva.Stage` on `StageBinding` reached through `BoardProviderProps`), an inferred return type
  (an exported function in `editor` returning an un-annotated value of a Yjs type), and a type
  argument (`ReadonlyMap<string, Konva.Node>` on a public interface).
- A unit test of the walker against small fixture programs, so it does not depend only on the repo.

## Report

`docs/tasks/reports/TASK-50-codex.md`, Prettier-formatted, with the check's runtime and the
mutation outputs. Update nothing in `docs/specs/conformance.md`; the coordinator does that.
