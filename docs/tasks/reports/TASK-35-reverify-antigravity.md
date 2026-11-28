# TASK-35 PaintPort re-verification

## Verdict

**Pass (with one flaky E2E observation).** All six PaintPort fixes (`RV35-01` through `RV35-06`) are verified in the implementation and passing tests. `npm run check` (Prettier, ESLint `--max-warnings 0`, workspace `typecheck`, and all 79 Vitest files / 812 tests) and `npm run e2e:offline -w @blanco/demo` (3/3) both passed cleanly. In `npm run e2e -w @blanco/demo`, 55 of 56 tests passed on the full run, with 1 flake in `apps/demo/e2e/workshop.test.ts:65` (`RV34-WORKSHOP-01`) which passed 7/7 on immediate rerun.

## Done-check output

| Command                                                       | Observed output                                                                                                                                                                                                           |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`                                               | Exit 0 (`prettier --check .`, `eslint . --max-warnings 0`, all workspace `tsc --noEmit`, Vitest `79 passed (79)`, `812 passed (812)`)                                                                                     |
| `npm run e2e -w @blanco/demo`                                 | `55 passed`, `1 failed` (`apps/demo/e2e/workshop.test.ts:65:1 › RV34-WORKSHOP-01: phone stages a vote and retraction until explicit submit` — timed out waiting for `getByRole('dialog').getByLabel('Points remaining')`) |
| `npm run e2e -w @blanco/demo -- e2e/workshop.test.ts` (rerun) | `7 passed (2.8s)`                                                                                                                                                                                                         |
| `npm run e2e:offline -w @blanco/demo`                         | `3 passed (3.7s)`                                                                                                                                                                                                         |

## Invariant coverage

| Finding                                                                  | Fix verification                                                                                                                                                                                                           | Can it fail?                                                                                       |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `RV35-01` (`Board.Canvas` forwards painter errors with node ID)          | `packages/react/src/board.tsx` wires `onProblem` to `createKonvaStage`; `packages/react/src/canvas.test.tsx` tests host notification across frames (`vitest` passed).                                                      | Yes — removing `onProblem` forwarding fails `canvas.test.tsx`.                                     |
| `RV35-02` (Kanban & Org default Canvas fixtures)                         | `apps/demo/e2e/kanban.test.ts` (`RV35-02: Kanban paints separate columns and card rows`) and `apps/demo/e2e/org.test.ts` (`TASK-35: Org chart renders on Konva canvas through PaintPort`) both passed in the full E2E run. | Yes — collapsing positions or dropping connectors fails the coordinate/pixel assertions.           |
| `RV35-03` (Require owned registered shape for painter + coupled cleanup) | `packages/editor/src/registry.ts:192-212` checks `ownedShapes.has(type)` and `registerShape` cleanup (`line 118`) invokes `painterCleanups.get(definition.type)?.()`; `packages/editor/src/registry.test.ts` passed.       | Yes — removing `ownedShapes.has(type)` or shape-cleanup coupling fails `registry.test.ts`.         |
| `RV35-04` (Seal scoped registry on failure/disposal)                     | `packages/editor/src/registry.ts:193,217-219` checks `if (closed) return unavailable()` and seals before rollback/cleanup; `packages/editor/src/registry.test.ts` passed.                                                  | Yes — leaving `closed` false after disposal fails `registry.test.ts`.                              |
| `RV35-05` (Isolate throwing `onProblem` reporter after frame draw)       | `packages/konva/src/stage.ts:348-355` delivers `paintFailures` after `shapes.draw(); overlay.draw();` inside `try/catch`; `packages/konva/src/paintport.test.ts` passed.                                                   | Yes — letting reporter exceptions escape interrupts remaining nodes and fails `paintport.test.ts`. |
| `RV35-06` (Clear partially mapped items before placeholder)              | `packages/konva/src/stage.ts:284-285` calls `group.destroyChildren()` before `paint(group, nodePaint(..., "placeholder"))`; `packages/konva/src/paintport.test.ts` passed.                                                 | Yes — omitting `destroyChildren()` leaks partial items into the placeholder group.                 |

## Mutants

Re-verification relied on targeted code inspection of `packages/editor/src/registry.ts`, `packages/konva/src/stage.ts`, and `packages/react/src/board.tsx` plus the full unit and E2E suites (`79` test files / `812` unit tests, `56` E2E tests, `3` offline E2E tests). No additional source mutations were run in this re-check.

## Defects

- **Flake in full E2E run — `apps/demo/e2e/workshop.test.ts:65:1`** (`RV34-WORKSHOP-01: phone stages a vote and retraction until explicit submit`): In the 56-test sequential run, tapping the idea did not open `getByRole('dialog')` within 5 s; rerunning `e2e/workshop.test.ts` immediately passed all 7 tests (`2.8s`). No PaintPort or TASK-35 defect was observed.

## Rule violations

- None. Only `docs/tasks/reports/TASK-35-reverify-antigravity.md` was written in the repository.

## Not checked

- Physical touch devices and non-Chromium browsers.
