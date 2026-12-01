# TASK-95 hard-rule conformance, rules 1–6

Audited `aaa90b4` against [the hard rules](../../../CLAUDE.md#hard-rules) and
[the conformance table](../../specs/conformance.md). Each verdict below refers to the
specific boundary named in that table.

| Row                                  | Previous → current | Direct check and mutation result                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Client ordered replay             | Covered → covered  | The R-13 adapter test still requires sequence 0 when sequence 2 arrives ahead of sequence 1. Prior M01 advanced the client to 2 and failed the test.                                                                                                                                                                                                                                        |
| 1. Client text boundary              | Partial → covered  | New `packages/shared-client/src/conformance-rule-1.test.ts` opens a reader from a checkpoint, then applies ordered `text.edit` commits for two fields of one node. The first delta depends on pre-join Yjs history. It checks both strings and the complete scene. M01b collapsed the checkpoint keys and left the reader at sequence 1 with `Label!` instead of sequence 2 with `Label!?`. |
| 1. Server structural and text replay | Partial → covered  | The existing order and recovery tests cover the durable prefix. Since the prior audit, S4 tests added field-level convergence, node and part isolation, checkpoint/restart replay and rejection of non-text content. Prior M17 advanced the server by two per commit. TASK70-V01/V02 failed under the plain-text and field-key mutations.                                                   |
| 2. Direct imports                    | Covered → covered  | The lint rule runs its forbidden-import fixtures and the real workspace configuration. Prior M02 failed lint on a Yjs type exposed in `TextEditOp`.                                                                                                                                                                                                                                         |
| 2. Public declaration graph          | Covered → covered  | The workspace public type walk tests real SDK entries. The fixture suite covers aliases, inferred values, generic arguments and re-exports. Prior M02b failed on a Konva stage reached through the React entry.                                                                                                                                                                             |
| 2. Invalid declarations              | Partial → covered  | The approved `tools/types/conformance-rule-2.test.js` fixture requires TS2694 from the module that declares a broken Yjs type re-exported by a clean entry. The checker now validates reached workspace declaration sources. M02c skipped those diagnostics and the fixture failed.                                                                                                         |
| 3. Module state                      | Partial → covered  | The workspace scanner already has the requested IIFE/private-listener test. The editor and demo tests cover instance isolation. Fresh M03c skipped retained initializer inspection and the existing fixture reported no violation.                                                                                                                                                          |
| 4. Cleanup and repeat-safe disposal  | Covered → covered  | Registry cleanup, repeat-safe editor disposal and local close, and reentrant Follow cleanup remain covered. Prior M04 left the painter registered and M04b called an unsubscribed listener.                                                                                                                                                                                                 |
| 5. Stable IDs                        | Covered → covered  | Rack port IDs, Kanban checklist IDs, duplicate remapping and Konva bound endpoints still have direct checks. Prior M05 substituted a slot ID and M05b resolved the port by position.                                                                                                                                                                                                        |
| 6. Drag preview and history          | Covered → covered  | The editor test allows only the release submit and none on cancel. The render plan preserves the scene and the demo checks persistence and cancellation. Prior M06 submitted preview poses and failed the editor test.                                                                                                                                                                      |

DISPOSITION now records the coordinator's 2026-12-01 ruling on Workshop theme grouping,
Flow moves and the three unplanned domain edits.

## Mutation verification

The new client replay mutation and the existing module-state fixture mutation ran one at
a time in a disposable copy. Both tests passed unmodified and exited 1 under mutation.
The exact edits and failure excerpts appear under [M01b](../../specs/conformance.md#m01b--collapse-client-checkpoint-field-keys)
and [M03c](../../specs/conformance.md#m03c--ignore-listeners-captured-by-a-module-initializer).

### M02c — Skip diagnostics in reached declaration sources

The coordinator approved `.test.js` for the new Rule 2 fixture because the root test
runner discovers tooling tests with that suffix. Before the checker change, the new
fixture failed because the entry's re-export concealed TS2694 in `broken.ts`. After
the fix, the fixture and all 23 existing type-checker tests passed. In the disposable
copy, removing the call to validate declaration sources from `findPath` in
`tools/types/public-types.js` reproduced the original failure.

```text
$ npm run test -- tools/types/conformance-rule-2.test.js
Unmodified checker: 1 passed, exit 0
Traversal check removed: 1 failed, exit 1
AssertionError: expected [Function] to throw an error
```

## Repository check

The initial check ran in a disposable `aaa90b4` copy with the TASK-95 changes before
the Rule 2 follow-up. The server tests required local loopback access. The copy
excluded TASK-96's concurrent edits.

```text
$ VITEST_MAX_WORKERS=3 npm run check
Test Files  109 passed (109)
     Tests  1324 passed (1324)
```

The follow-up check ran from the same revision in a fresh disposable copy with the
completed TASK-95 changes. The copy excluded the untracked TASK-96 tests for rules
9, 10 and 12. The command exited 0.

```text
$ VITEST_MAX_WORKERS=3 npm run check
Test Files  110 passed (110)
     Tests  1325 passed (1325)
```

## Browser verification

The three cited default-demo cases and the full default suite ran in the disposable
`aaa90b4` copy on port 4253 because 4173 was occupied. The temporary Playwright config
pointed the web server and base URL at 4253.

```sh
npm run e2e -w apps/demo -- --config /tmp/blanco-task95-playwright.config.mjs --output /tmp/blanco-task95-browser-results e2e/split-views.test.ts e2e/stage.test.ts e2e/kanban.test.ts --grep 'split views share edits|canvas, atomic drag|Escape cancels a preview'
```

```text
3 passed (4.0s)
```

```sh
npm run e2e -w apps/demo -- --config /tmp/blanco-task95-playwright.config.mjs --output /tmp/blanco-task95-browser-full-results
```

```text
183 passed (2.4m)
```
