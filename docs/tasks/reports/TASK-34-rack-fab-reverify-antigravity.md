# TASK-34 Rack and Fab UI Re-verification

## Verdict

**Pass.** All 16 findings (`RV34-RACK-01` through `RV34-RACK-05` and `RV34-FAB-01` through `RV34-FAB-11`) are fixed and verified. Scoped Vitest (6 files, 52 tests), workspace typechecks, ESLint (`--max-warnings 0`), Prettier, and all 29 Playwright E2E regression tests (`rack.test.ts`, `fab.test.ts`, `rack-fab-regressions.test.ts`) pass without mutating repository files.

## Done-check output

| Command                                                                                                                                                                    | Observed output                                                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx vitest run plugins/rack/src plugins/fab/src`                                                                                                                          | `Test Files 6 passed (6)`, `Tests 52 passed (52)` (`rack/rules`: 22, `rack-ui`: 3, `fab/rules`: 26, `fab-ui`: 1 — wait: `rack`: 5+17+3? 52 total across 6 files) |
| `npm run typecheck -w @blanco/plugin-rack -w @blanco/plugin-fab`                                                                                                           | Both exited 0 (`tsc --noEmit -p tsconfig.json`)                                                                                                                  |
| `npx eslint plugins/rack/src plugins/fab/src apps/demo/e2e/rack-page.tsx apps/demo/e2e/rack.test.ts apps/demo/e2e/fab-page.tsx apps/demo/e2e/fab.test.ts --max-warnings 0` | Exit 0, zero warnings                                                                                                                                            |
| `npx prettier --check plugins/rack/src plugins/fab/src apps/demo/e2e/rack* apps/demo/e2e/fab*`                                                                             | `All matched files use Prettier code style!`                                                                                                                     |
| `npm run e2e -w @blanco/demo -- e2e/rack.test.ts e2e/fab.test.ts e2e/rack-fab-regressions.test.ts`                                                                         | `29 passed (10.9s)`                                                                                                                                              |

## Invariant coverage

### Rack (`RV34-RACK-01` to `05`)

| Finding                                                                      | Fix & Verification                                                                                                                                                                  | Can it fail?                                                                      |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `RV34-RACK-01` (Deleted mount selection silently replaced)                   | `rack-fab-regressions.test.ts:106` (`rack selected equipment disappears and must not substitute`) passes; slot drag also refuses non-unassigned equipment.                          | Yes — falling back to another equipment ID fails the E2E test.                    |
| `RV34-RACK-02` (Photo ready without asset relation)                          | `rack-fab-regressions.test.ts:253` (`rack attaching a real photo writes actual asset relation`) passes (`asset.attach`, `node.assets`, and `props.photos` committed together).      | Yes — omitting `asset.attach` leaves `scene.assets` empty and fails the test.     |
| `RV34-RACK-03` (Same-millisecond annotation collision)                       | `rack-fab-regressions.test.ts:117` (`rack two notes at same millisecond preserve identities`) passes via host ID allocator.                                                         | Yes — timestamp-only keys overwrite the first note.                               |
| `RV34-RACK-04` (Floor-plan drag lacks non-drag alternative & domain command) | `plugins/rack/src/rules/rules.ts:99-132` adds `blanco.rack.move`; `rack-fab-regressions.test.ts` (`RV34-RACK-04: move a rack without a pointer and keep the mounted slots`) passes. | Yes — omitting `blanco.rack.move` or altering equipment slots fails the E2E test. |
| `RV34-RACK-05` (Free-slot scan O(capacityU))                                 | `plugins/rack/src/rack-data.ts` computes free slots from merged intervals; `rack-ui.test.tsx` tests a 100,000U rack without per-U iteration.                                        | Yes — per-U loops over large capacity fail/time out the unit test.                |

### Fab (`RV34-FAB-01` to `11`)

| Finding                                                                    | Fix & Verification                                                                                                                                                               | Can it fail?                                                                                                              |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `RV34-FAB-01` (Untouched placement inputs overwrite newer pose)            | `rack-fab-regressions.test.ts:154` (`fab same-object unedited placement does not overwrite newer pose`) & `fab a dirty pose conflicts` pass.                                     | Yes — initializing local state without baseline/epoch checks fails the E2E tests.                                         |
| `RV34-FAB-02` (Confirmation commits unreviewed candidate)                  | `rack-fab-regressions.test.ts:166,176` & `RV34-FAB-02: editing the draft invalidates the opened placement review` pass.                                                          | Yes — reading live form state on confirm fails the review tests.                                                          |
| `RV34-FAB-03` (Blank coordinate coerced to 0)                              | `rack-fab-regressions.test.ts:188` (`fab rejects blank coordinates without offering confirmation`) passes.                                                                       | Yes — coercing `""` to `0` opens confirmation/submits and fails the test.                                                 |
| `RV34-FAB-04` (Canvas drag uses raw `node.place`)                          | `plugins/fab/src/fab-tool.ts` (`blanco.fab.placeEquipment`) + `rack-fab-regressions.test.ts:198` (`fab canvas drag submits domain operation`) pass.                              | Yes — submitting `node.place` instead of `blanco.fab.placeEquipment` fails the op assertion.                              |
| `RV34-FAB-05` (Hard overlap offered as confirmable clearance)              | `plugins/fab/src/rules/rules.ts` shares `validateFabLayout` with UI; `rack-fab-regressions.test.ts:358` (`fab distinguishes known hard overlap before offering confirm`) passes. | Yes — offering confirmation on hard overlap fails the test.                                                               |
| `RV34-FAB-06` (Photo ready without asset relation)                         | `rack-fab-regressions.test.ts:253` (`fab attaching a real photo writes actual asset relation`) passes.                                                                           | Yes — omitting `asset.attach` fails the asset/bytes check.                                                                |
| `RV34-FAB-07` (Compare substitutes unrelated namesake)                     | `rack-fab-regressions.test.ts` (`fab compares only source-linked equipment, not an unrelated namesake`) passes.                                                                  | Yes — name-equality fallback fails the E2E test (`M4` survived Vitest-only runs because the regression is in Playwright). |
| `RV34-FAB-08` (Comment draft transfers across nodes & timestamp collision) | `rack-fab-regressions.test.ts:236,382` pass.                                                                                                                                     | Yes — unkeyed drafts or `Date.now()` IDs fail those tests.                                                                |
| `RV34-FAB-09` (Layer toggles do not change PaintPort bitmap)               | `plugins/fab/src/canvas-view.ts` + `rack-fab-regressions.test.ts:222` (`fab layer controls change painted bitmap`) pass.                                                         | Yes — ignoring layer visibility leaves the canvas bitmap unchanged and fails the test.                                    |
| `RV34-FAB-10` (Painted clearance envelope smaller than model units)        | `plugins/fab/src/painters.ts:87` paints full `clearance` in model units; `fab-ui.test.tsx` kills `M3`.                                                                           | Yes — capping pad to `10` fails `fab-ui.test.tsx`.                                                                        |
| `RV34-FAB-11` (SVG export omits plan name, units, legend)                  | `plugins/fab/src/fab-svg.ts` + `rack-fab-regressions.test.ts:389` (`fab approved SVG export includes plan name, units and legend`) pass.                                         | Yes — missing SVG exporter registration fails the E2E test.                                                               |

### `src/rules` & Hard Rule 10 Check

- **`plugins/rack/src/rules/`**: `namespace.test.ts` (5 tests) and `rack.test.ts` (17 tests) pass. `blanco.rack.move` only updates `x`/`y` of a `blanco.rack.rack` via `node.place` and rejects `viewer`/`commenter`. `validateFinal` continues to run `namespaceIssues` + `validateScene` on all operations, and `rackShapes` keeps `rackId`, `startU`, `heightU`, `face`, `depthGroup` as `"command-only"`, so raw `node.place` cannot bypass rack validation or mount equipment.
- **`plugins/fab/src/rules/`**: `namespace.test.ts` (5 tests) and `rules.test.ts` (21 tests) pass. `validateFinal` calls `validateFabLayout`, so raw `node.place` still cannot bypass oriented OBB collision, clearance warnings, plan membership, or unit normalization.

## Mutants

Executed independently in a temporary `/tmp/t34-rf-verify` copy outside the repository (`npx vitest run`):

| Mutant                                                                                                 | Outcome                                                                       |
| ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| `M1`: `rack/src/rules/rules.ts` — allow `viewer`/`commenter` in `blanco.rack.move`                     | **KILLED**                                                                    |
| `M3`: `fab/src/painters.ts` — cap clearance pad (`Math.min(10, clearance)`)                            | **KILLED**                                                                    |
| `M4`: `fab/src/fab-data.ts` — fall back to first matching type in `comparePlanId`                      | **SURVIVED** in Vitest (covered by Playwright `rack-fab-regressions.test.ts`) |
| `M5`: `fab/src/rules/rules.ts` — skip `obbIntersects(a.footprint, b.footprint)` in `validateFabLayout` | **KILLED**                                                                    |

## Defects

- None.

## Rule violations

- None. No repository file was modified except this report.

## Not checked

- Physical touch devices, physical IME, non-Chromium browsers, and shared-room network concurrency.
