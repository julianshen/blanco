# TASK-27 Verification Report

**Target**: `packages/model/src/apply.ts`, `packages/model/src/apply.test.ts`, `packages/editor/src/object-commands.ts`, `packages/editor/src/object-commands.test.ts` (report: `docs/tasks/reports/TASK-27-codex.md`)

## Verdict

**Pass**

All scoped checks pass cleanly (`14` test files, `126` tests in `packages/model/src` and `packages/editor/src`). Inherited locks reject every mutating operation on a node under a locked ancestor while keeping `node.lock` available, the `applyOps` inverse property passes, and `core.node.setPose` validates inputs and enforces lock/permission rules. External probe tests through the real local adapter (`createLocalAdapter` + `createMemoryBackend`) also pass. Five of six temporary mutations were killed; one surviving mutant (`M5`) only affects editor pre-flight destination parent checks during copy/paste while `applyOps` (`node.add`) still enforces the lock at apply time.

## Done-check output

| Command                                                              | Result                                                                                                                |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `npx vitest run packages/model/src packages/editor/src`              | Exit 0 — `Test Files  14 passed (14)`, `Tests  126 passed (126)` (`apply.test.ts`: 23, `object-commands.test.ts`: 30) |
| `npm run typecheck -w @blanco/model`                                 | Exit 0                                                                                                                |
| `npm run typecheck -w @blanco/editor`                                | Exit 0                                                                                                                |
| `npx eslint packages/model/src packages/editor/src --max-warnings 0` | Exit 0                                                                                                                |
| `npx prettier --check packages/model/src packages/editor/src`        | Exit 0                                                                                                                |
| `git diff --check`                                                   | Exit 0                                                                                                                |

## Invariant coverage

| Invariant                                                                     | Test                                                                                                                            | Can it fail      |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Any mutating op on a node under a locked ancestor fails (`RULE_VIOLATION`)    | `packages/model/src/apply.test.ts` (inherited write tests) + external probe covering all ops                                    | Yes (`M1`)       |
| `node.add` under a locked parent fails (`RULE_VIOLATION`)                     | `packages/model/src/apply.test.ts` (locked-parent child-add tests)                                                              | Yes (`M2`)       |
| `node.place` moving into a locked destination parent fails (`RULE_VIOLATION`) | `packages/model/src/apply.test.ts` (destination lock tests)                                                                     | Yes (`M3`)       |
| Explicit `node.lock` remains allowed on locked/inherited-locked nodes         | `packages/model/src/apply.test.ts` + external probe (`locked: false` on ancestor, `locked: true` on child)                      | Yes              |
| Inverse ops restore prior scene (`applyOps` inverse property)                 | `packages/model/src/apply.test.ts` (500-case property test)                                                                     | Yes              |
| `core.node.setPose` enforces `requireUnlocked` (own and inherited locks)      | `packages/editor/src/object-commands.test.ts`                                                                                   | Yes (`M4`, `M6`) |
| `core.node.setPose` validates pose numbers/completeness and viewer role       | `packages/editor/src/object-commands.test.ts` + external probe (`NaN`, `Infinity`, `w: 0`, `h: -5`, empty id, `null`, `viewer`) | Yes              |

## Mutants

All mutations were applied in temporary copies outside the repository (`/tmp/task27-verify`, `/tmp/task27-m`) and deleted afterwards:

| ID  | Change                                                                                                                                                   | Outcome                                                                                                     |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| M1  | `packages/model/src/apply.ts` `getNode`: check only `node.locked` (skip ancestor chain loop)                                                             | Killed                                                                                                      |
| M2  | `packages/model/src/apply.ts` `node.add`: skip `if (n.parentId !== null) getNode(n.parentId)`                                                            | Killed                                                                                                      |
| M3  | `packages/model/src/apply.ts` `node.place`: skip destination `locked` check                                                                              | Killed                                                                                                      |
| M4  | `packages/editor/src/object-commands.ts` `core.node.setPose`: skip `requireUnlocked(scene, [node])`                                                      | Killed                                                                                                      |
| M5  | `packages/editor/src/object-commands.ts` copy helper: skip `requireUnlocked(destination, nodesFor(destination, [parentId]))` for non-internal `parentId` | Survived (`30 passed (30)` in `object-commands.test.ts`; `applyOps` `node.add` still rejects at apply time) |
| M6  | `packages/editor/src/object-commands.ts` `requireUnlocked`: check `n.locked` instead of `locked(scene, n)`                                               | Killed (`1 failed \| 29 passed (30)` — `setPose` availability for inherited-locked `child.id`)              |

## External probes

Ran `/tmp/task27-verify/probes.test.ts` (`2 tests` passed in `116ms`, cleaned up afterwards):

1. `rejects every mutation op on a node under a locked ancestor while allowing node.lock`: verified `node.place` (move within locked parent and move out), `node.place` moving a free node into a locked parent, `node.remove`, `node.assets`, `field.set`, `field.unset`, `text.replaceIf`, and `node.add` under a locked parent all fail with `RULE_VIOLATION`, while `node.lock` (`locked: false` on ancestor, `locked: true` on child) succeeds.
2. `core.node.setPose rejects bad inputs, locked/inherited-locked nodes, and read-only views`: tested via `createLocalAdapter` + `createMemoryBackend`; rejected `NaN`, `Infinity`, `w: 0`, `h: -5`, empty `id`, `null`, inherited-locked child, and `viewer` role; succeeded on unlocked `free` node.

## Defects

None.

## Rule violations

None. No repo files were modified, no new dependencies added, and `packages/model` / `packages/editor` remain pure.

## Not checked

- No dedicated editor unit test exercises pasting/duplicating into a locked destination parent directly (`M5`), though `packages/model/src/apply.ts` `node.add` enforces it at apply time.
