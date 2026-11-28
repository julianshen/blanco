# TASK-09: `@blanco/theme`, how design tokens reach code (OD-12)

Coordinator decision (OD-12): a new data-only package generated from `docs/design/tokens.json`.
The owner accepted the token values as working values (R-14, 2026-11-29).

This task may write, and only write:

- `packages/theme/` (new): `package.json` (name `@blanco/theme`, private, `type: module`,
  `exports` `"."` to `./src/index.ts`, `typecheck` script, no dependencies), `tsconfig.json`
  extending `../../tsconfig.pure.json`, `src/tokens.ts` (generated), `src/index.ts`.
- `tools/design/generate-theme.mjs` and `tools/design/theme.test.js` (new).
- `tools/eslint/policy.js` and `tools/eslint/boundaries.test.js`: the boundary change below,
  with tests.
- The `dependencies` of `packages/konva`, `packages/export`, `packages/react` and
  `apps/demo` `package.json`: add `"@blanco/theme": "*"`. Then `npm install` once at the root to
  link it. Change nothing else in those packages.
- Your report `docs/tasks/reports/TASK-09-antigravity.md`.

## Generator

`node tools/design/generate-theme.mjs` reads `docs/design/tokens.json` and writes
`packages/theme/src/tokens.ts`: one `as const` object per group (`color`, `size`, `type`,
`breakpoint`, `motion`), keys exactly as in the JSON (dotted names stay as string keys), values
as they are, `$comment` entries dropped, `contrast` not emitted (it is a test input). The output
starts with a line saying it is generated and from which file, and is Prettier-formatted. The
generator is deterministic: running it twice gives identical bytes.

`src/index.ts` re-exports `tokens.ts` and adds the types `ColorToken = keyof typeof color` and
so on, plus `color(name: ColorToken): string`. No module-level mutable state.

## Check

`tools/design/theme.test.js`: generating in memory equals the committed `tokens.ts` byte for
byte, with the failure message "Run node tools/design/generate-theme.mjs". Also: every
`sticky.*` name used by `packages/rules/src/core/defaults.ts` exists in `color`.

## Boundary change

Add a policy entry for `@blanco/theme`: `internal: []`, forbid UI and engine packages,
`node: false`, why "design tokens are data shared by rendering and UI (OD-12)". Allow it in
`internal` for `KONVA_PKG`, `EXPORT`, `REACT_PKG`, `PLUGIN` (not its `pureSubtree`) and
`@blanco/demo`. Not for model, geometry, rules, session, editor, local, shared-client, server
or worker: data and rules must not depend on presentation. Tests: accepted for konva, react,
export, plugin UI and demo; rejected for rules, editor, plugin `src/rules` and server.

Then update the `CLAUDE.md` layout table? No: report the line that should be added and the
coordinator will add it.

Done-check: `npx vitest run tools packages/theme`, `npm run typecheck -w @blanco/theme`,
`npx eslint tools packages/theme --max-warnings 0`, `npx prettier --check tools packages/theme`.
