# TASK-27 Inherited locks and core.node.setPose

## Files

- `packages/model/src/apply.ts` checks the current ancestor chain for source writes and destination parents.
- `packages/model/src/apply.test.ts` changes the former locked-parent child-add expectation and covers inherited writes, destination checks, operation ordering and inverse replay.
- `packages/editor/src/object-commands.ts` registers `core.node.setPose` and schedules copied container locks at a safe batch boundary.
- `packages/editor/src/object-commands.test.ts` covers lock-aware move, setPose validation and submission, and locked-tree copy behavior.
- `docs/tasks/reports/TASK-27-codex.md` records the implementation and verification.

## Exports

- The existing `applyOps` boundary returns `RULE_VIOLATION` for writes to a node locked directly or through any ancestor. Child adds and placement destinations use the same lock check. Each operation reads the scene produced by earlier operations in the batch. Explicit `node.lock` remains available, and a descendant remains effectively locked while any ancestor is locked.
- `core.node.setPose` accepts `{ id, pose: { x, y, w, h, r } }`. It uses the existing editor pose parser and lock and permission checks. A valid request submits one `node.place`, retaining the current parent and order. Invalid numeric or incomplete poses return `VALIDATION`.
- Existing move availability names blocked nodes, and mixed moves report inherited-locked nodes in `skipped`. Duplicate and template insertion restore copied container locks as soon as all of their copied descendants exist. The copied container is locked by the end of the batch that adds it.

## Commands

The first focused run produced five expected failures for locked additions, inherited writes, ordered lock changes and the missing setPose command. A temporary test using the real local adapter reproduced RV25-04 before the patch. Its raw placement under a locked group returned a receipt. After the patch it returned `RULE_VIOLATION` and the stored head remained at 1. Unlock then settled at sequence 2, and setPose settled at sequence 3 with one submitted placement in the journal. The integration test lived outside the repository to keep the editor-to-adapter package boundary intact.

The new copy tests first failed when duplicate and template insert tried to add a child beneath an already-locked copy. They now cover the restored locks, an indivisible oversized copy, and a successful split after a complete locked subtree at the 100-operation boundary.

| Command                                                      | Result                                                                            |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| `npx vitest run packages/model packages/editor`              | 13 files, 125 tests passed, including the existing 500-case inverse property test |
| `npm run typecheck -w @blanco/model`                         | Exit 0                                                                            |
| `npm run typecheck -w @blanco/editor`                        | Exit 0                                                                            |
| `npx eslint packages/model packages/editor --max-warnings 0` | Exit 0, no diagnostics                                                            |
| `npx prettier --check packages/model packages/editor`        | All matched files use Prettier code style                                         |
| `npx vitest run packages/local packages/rules plugins`       | 23 files, 259 tests passed                                                        |
| Temporary `vitest run locked-adapter.test.ts`                | 1 RV25-04 integration test passed                                                 |
| `git diff --check`                                           | Exit 0                                                                            |

A wider exploratory run that included the live TASK-25 React work had 297 passes and two failures. The Inspector identity test could not find an editable `body` field, and the object-list test expected the section first after the list switched to sibling order sorting. These failures were in the React snapshot taken during the run. The TASK-27 checks above are green.

## Guesses

- **[draft] Parent-local pose.** The command takes the complete parent-local pose used by `node.place` and the existing editor coordinate domain. Width and height must be positive. The caller supplies the angle in radians.
- **[draft] Copy batch boundary.** A copied container, its copied descendants and the final lock operation must fit the same transaction. A copy with an indivisible locked portion exceeding the operation limit is unavailable. Independent portions can still use the existing multi-transaction path.

## Contract problems

The editor previously exposed a world-delta move command and a reparent command. Numeric pose editing now has a full parent-local command. TASK-25 can call `core.node.setPose` through the existing editor command interface.

## Not verified

Browser Inspector wiring, simultaneous shared-session writes and IndexedDB-specific behavior were outside the exercised paths. The RV25-04 probe used the real local adapter with its memory backend.

## Re-applied

Reconstructed the implementation in `packages/model/src/apply.ts` and
`packages/editor/src/object-commands.ts` from the brief, R-24 and the surviving tests. The tests
were left as supplied. The two test files reproduced nine failures before the change and passed
all 53 tests afterward.

Structural apply reads the current ancestor chain for each write and checks placement
destinations. The editor again submits one parent-local placement for `core.node.setPose`. Copy
planning keeps each locked container and its copied descendants together and restores its lock
after its last descendant. Nested locks are restored before outer locks when both are due at
the same point.

| Command                                                                                  | Result                                    |
| ---------------------------------------------------------------------------------------- | ----------------------------------------- |
| `npx vitest run packages/model packages/editor`                                          | 13 files, 125 tests passed                |
| `npm run typecheck -w @blanco/model`                                                     | Exit 0                                    |
| `npm run typecheck -w @blanco/editor`                                                    | Exit 0                                    |
| `npx eslint packages/model packages/editor --max-warnings 0`                             | Exit 0, no diagnostics                    |
| `npx prettier --check packages/model packages/editor`                                    | All matched files use Prettier code style |
| `npx vitest run packages/local packages/rules`                                           | 7 files, 100 tests passed                 |
| `git diff --check -- packages/model/src/apply.ts packages/editor/src/object-commands.ts` | Exit 0                                    |

The earlier temporary RV25-04 integration probe was outside this rerun.
