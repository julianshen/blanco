# TASK-20 History commands

## Files

- `packages/editor/src/commands.ts` registers the built-in undo and redo write commands.
- `packages/editor/src/history-commands.test.ts` exercises availability, submission and settlement with a fake session that exposes history targets.
- `docs/tasks/reports/TASK-20-codex.md` records the implementation and checks.

## Exports

The existing core plugin registers `core.history.undo` and `core.history.redo`. Each checks the current target and submits one operation with its transaction ID. The outcome carries the exact session receipt and its affected IDs. Submission failures are returned as received. The editor's existing write-command gate handles viewer and read-only access.

## Commands

The six new tests failed before implementation because the commands were unknown. Both command paths now submit exactly once, even when the target differs from the earlier availability check. The tests check the original receipt and settlement identity for applied undo and noop redo with skipped fields.

| Command                                       | Result                                    |
| --------------------------------------------- | ----------------------------------------- |
| `npx vitest run packages/editor`              | 6 files, 58 tests passed                  |
| `npm run typecheck -w @blanco/editor`         | Exit 0, no diagnostics                    |
| `npx eslint packages/editor --max-warnings 0` | Exit 0, no diagnostics                    |
| `npx prettier --check packages/editor`        | All matched files use Prettier code style |

## Guesses

- [draft] Missing history capability or port uses “This board does not keep history” from the brief. The design Copy table has no history-specific string.
- The operation description uses the brief's literal “Undo” fallback for both operations. The redo command's own display description is “Redo”.

## Contract problems

- `HistoryPort` provides target IDs but no record description. Named transaction descriptions require session metadata beyond the current contract.
- The editor has no command-availability notification pattern. `subscribeView` emits for view state changes. Following the brief's fallback, the commands read live history on demand and leave toolbar invalidation to a future contract. Toolbar code with session access can subscribe through the existing `HistoryPort`; the editor does not register a listener without a consumer.

## Not verified

Host toolbar refresh and desktop shortcut wiring. The scoped tests exercise the editor entry points and use a fake session for authoritative settlement.
