# TASK-29 plugin authorization

All eight plugins return `PERMISSION_DENIED` for viewers and commenters at the start of
`authorizeAndExpand`. Architecture, fab, rack and sequence moved their existing checks.
Flow, Kanban, org and workshop added checks.

Each plugin's regression cases call the rules directly with both roles, an unknown command
and malformed input for each recognized command. Before the fix, all 16 role cases failed
with `NOT_FOUND` on the unknown command. After the fix, all 16 passed.

## Files

- `plugins/architecture/src/rules/rules.ts`
- `plugins/architecture/src/rules/rules.test.ts`
- `plugins/fab/src/rules/rules.ts`
- `plugins/fab/src/rules/rules.test.ts`
- `plugins/flow/src/rules/rules.ts`
- `plugins/flow/src/rules/rules.test.ts`
- `plugins/kanban/src/rules/rules.ts`
- `plugins/kanban/src/rules/rules.test.ts`
- `plugins/org/src/rules/rules.ts`
- `plugins/org/src/rules/rules.test.ts`
- `plugins/rack/src/rules/rules.ts`
- `plugins/rack/src/rules/rack.test.ts`
- `plugins/sequence/src/rules/rules.ts`
- `plugins/sequence/src/rules/rules.test.ts`
- `plugins/workshop/src/rules/rules.ts`
- `plugins/workshop/src/rules/rules.test.ts`
- `docs/tasks/reports/TASK-29-plugin-auth-codex.md`

## Exports

None.

## Commands

Each row lists a separate run of all four scoped checks.

| Vitest command and result                         | Typecheck command and result                                                                 | ESLint command and result                                   | Prettier command and result                                                              |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `npx vitest run plugins/architecture` · 25 passed | `npm run typecheck -w @blanco/plugin-architecture` · `tsc --noEmit -p tsconfig.json`, exit 0 | `npx eslint plugins/architecture --max-warnings 0` · exit 0 | `npx prettier --check plugins/architecture` · All matched files use Prettier code style! |
| `npx vitest run plugins/fab` · 26 passed          | `npm run typecheck -w @blanco/plugin-fab` · `tsc --noEmit -p tsconfig.json`, exit 0          | `npx eslint plugins/fab --max-warnings 0` · exit 0          | `npx prettier --check plugins/fab` · All matched files use Prettier code style!          |
| `npx vitest run plugins/flow` · 27 passed         | `npm run typecheck -w @blanco/plugin-flow` · `tsc --noEmit -p tsconfig.json`, exit 0         | `npx eslint plugins/flow --max-warnings 0` · exit 0         | `npx prettier --check plugins/flow` · All matched files use Prettier code style!         |
| `npx vitest run plugins/kanban` · 20 passed       | `npm run typecheck -w @blanco/plugin-kanban` · `tsc --noEmit -p tsconfig.json`, exit 0       | `npx eslint plugins/kanban --max-warnings 0` · exit 0       | `npx prettier --check plugins/kanban` · All matched files use Prettier code style!       |
| `npx vitest run plugins/org` · 16 passed          | `npm run typecheck -w @blanco/plugin-org` · `tsc --noEmit -p tsconfig.json`, exit 0          | `npx eslint plugins/org --max-warnings 0` · exit 0          | `npx prettier --check plugins/org` · All matched files use Prettier code style!          |
| `npx vitest run plugins/rack` · 22 passed         | `npm run typecheck -w @blanco/plugin-rack` · `tsc --noEmit -p tsconfig.json`, exit 0         | `npx eslint plugins/rack --max-warnings 0` · exit 0         | `npx prettier --check plugins/rack` · All matched files use Prettier code style!         |
| `npx vitest run plugins/sequence` · 24 passed     | `npm run typecheck -w @blanco/plugin-sequence` · `tsc --noEmit -p tsconfig.json`, exit 0     | `npx eslint plugins/sequence --max-warnings 0` · exit 0     | `npx prettier --check plugins/sequence` · All matched files use Prettier code style!     |
| `npx vitest run plugins/workshop` · 15 passed     | `npm run typecheck -w @blanco/plugin-workshop` · `tsc --noEmit -p tsconfig.json`, exit 0     | `npx eslint plugins/workshop --max-warnings 0` · exit 0     | `npx prettier --check plugins/workshop` · All matched files use Prettier code style!     |

## Guesses

None.

## Contract problems

None.

## Not verified

The tests exercise direct plugin calls. A host service's role resolution and routing are
outside this check.
