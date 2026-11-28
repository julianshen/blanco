# TASK-36 Shared bound inputs and confirmations verification

## Verdict

**Pass with fixes.** All scoped `vitest` (159 tests across 21 files), per-package `typecheck`, `eslint --max-warnings 0`, `prettier --check`, and all 27 Playwright E2E tests across `kanban`, `org`, `workshop`, `architecture`, and `flow` pass. All six `RV34-ARCH-01..06` regressions and the replayed `RV34-ORG-02/03/06` and `RV34-WORKSHOP-03` defects pass on the real local adapter. One minor typecheck issue remains when typechecking `@blanco/demo` (`apps/demo/tsconfig.json`) against `packages/react/src/text-input.ts` and `plugins/kanban/src/inspector.tsx`.

## Done-check output

| Command                                                                                                                                                                                                                                                                              | Observed output                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| `npx vitest run packages/react/src plugins/kanban/src plugins/org/src plugins/workshop/src plugins/architecture/src plugins/flow/src`                                                                                                                                                | `Test Files 21 passed (21)`, `Tests 159 passed (159)`       |
| `npm run typecheck -w @blanco/react -w @blanco/plugin-kanban -w @blanco/plugin-org -w @blanco/plugin-workshop -w @blanco/plugin-architecture -w @blanco/plugin-flow`                                                                                                                 | Exit 0 (`tsc --noEmit -p tsconfig.json` for all 6 packages) |
| `npx eslint packages/react/src plugins/kanban/src plugins/org/src plugins/workshop/src plugins/architecture/src plugins/flow/src apps/demo/e2e/kanban-page.tsx apps/demo/e2e/kanban.test.ts apps/demo/e2e/architecture-page.tsx apps/demo/e2e/architecture.test.ts --max-warnings 0` | Exit 0, zero warnings                                       |
| `npx prettier --check ...` (all TASK-36 touched files)                                                                                                                                                                                                                               | Exit 0, `All matched files use Prettier code style!`        |
| `npm run e2e -w @blanco/demo -- e2e/kanban.test.ts e2e/org.test.ts e2e/workshop.test.ts e2e/architecture.test.ts e2e/flow.test.ts`                                                                                                                                                   | `27 passed (10.1s)`                                         |

## Invariant coverage

| Invariant                                                                                                               | Test or evidence                                                                                                                                                                                         | Can it fail?                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `useBoundField`: untouched blur never writes; dirty blur checks baseline and epoch; keyed by `(target, id, path)`       | `bound-interactions.test.tsx` (3 field tests) + `e2e/architecture.test.ts` (`RV34-ARCH-02`)                                                                                                              | Yes. Skipping the baseline/epoch check (`M1`) killed the suite.                                        |
| `useBoundText`: keyed by `(kind, id, partId, field)`, keeps IME local, detects conflicts, releases binding              | `bound-interactions.test.tsx` (`text stays local during composition...`) + `e2e/org.test.ts` (`RV34-ORG-03`) + `e2e/workshop.test.ts` (`RV34-WORKSHOP-03`) + `e2e/architecture.test.ts` (`RV34-ARCH-03`) | Yes for IME, identity, and overlapping conflict. Disjoint-range vs full-field default (`M3`) survived. |
| `useBoundConfirmation`: captures id, epoch, revision, dependencies; stays invalid if restored; single-use               | `bound-interactions.test.tsx` (3 confirmation tests) + `e2e/org.test.ts` (`RV34-ORG-02`) + `e2e/architecture.test.ts` (`RV34-ARCH-01`)                                                                   | Yes. Clearing `pending.invalid` on restore (`M4`) killed the suite.                                    |
| `useGesture`: commits once on release using live scene; clears preview on cancel, Escape, `lostpointercapture`, unmount | `bound-interactions.test.tsx` (`only release commits using live scene...`) + `e2e/org.test.ts` (`RV34-ORG-06`) + `e2e/architecture.test.ts` (`RV34-ARCH-05`)                                             | Yes. Dropping `onLostPointerCapture` (`M5`) killed the suite.                                          |
| `resolveBoundTarget`: resolves exact id and predicate, never substitutes another node                                   | `bound-interactions.test.tsx` (`connect target resolution...`) + `e2e/architecture.test.ts` (`RV34-ARCH-04`)                                                                                             | Yes. Falling back to the first matching node (`M6`) killed the suite.                                  |
| Distinct link IDs under same timestamp (`RV34-ARCH-06`)                                                                 | `e2e/architecture.test.ts` (`RV34-ARCH-06: two create actions with the same timestamp use distinct IDs`)                                                                                                 | Covered by E2E with frozen `Date.now()`.                                                               |

## Mutants

All 6 mutants were applied independently in a temporary `/tmp/t36-verify` copy of `packages/react` and reverted after each run.

| Change                                                                                      | Outcome                                                                                                                            |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `M1`: `bound-field.ts` — disable `current !== expected \|\| snapshot.epoch !== epoch` check | **KILLED**                                                                                                                         |
| `M2`: `bound-field.ts` — remove `if (text === editing.original) return;` early exit         | **SURVIVED** (`save` still checks `revision(next) === current`; a user reverting to original text after a remote edit is untested) |
| `M3`: `bound-text.ts` — force `conflict: "range"` even when `mergeDisjoint` is unset        | **SURVIVED** (disjoint non-overlapping remote edits are not tested in `bound-interactions.test.tsx`)                               |
| `M4`: `bound-confirmation.ts` — overwrite `pending.invalid` instead of keeping sticky `??=` | **KILLED**                                                                                                                         |
| `M5`: `bound-gesture.ts` — replace `onLostPointerCapture: cancelPointer` with no-op         | **KILLED**                                                                                                                         |
| `M6`: `bound-scene.ts` — fall back to `scene.nodes.find(accepts)` in `resolveBoundTarget`   | **KILLED**                                                                                                                         |

## Defects

### RV36-01 — Low — `@blanco/demo` typecheck fails on `packages/react/src/text-input.ts` and `plugins/kanban/src/inspector.tsx`

- **Reproduction:** Run `npm run typecheck -w @blanco/demo`. `tsc --noEmit -p tsconfig.json` reports 20 errors in `packages/react/src/text-input.ts` (nullable `input.selectionStart` / `selectionEnd` / `selectionDirection` and `CompositionEvent` / `KeyboardEvent` `EventListener` signatures under `apps/demo/tsconfig.json`) and 1 error in `plugins/kanban/src/inspector.tsx:158` (`readonly string[]` not assignable to `JsonValue | undefined` in `useBoundField` `parse` return type).
- **Suggested fix:** Narrow `selectionStart`/`selectionEnd`/`selectionDirection` in `packages/react/src/text-input.ts`, type DOM event listeners with `Event` + type guards (or `AddEventListenerOptions`), and return a mutable `string[]` (or widen `JsonValue` in `useBoundField` `parse`) in `plugins/kanban/src/inspector.tsx:158`.

## Rule violations

- None. `packages/react/src/contracts.ts`, `packages/react/package.json`, and all `plugins/*/src/rules/` files are untouched. No module-level mutable state or pure-package DOM/Konva/Yjs imports were introduced.

## Not checked

- Physical touch devices / physical IME composition outside Chromium/jsdom synthetic events.
- Concurrent multi-client writes over a shared network adapter (per TASK-36's own Contract problems note, ordinary `field.set` has no server-side expected-value precondition).

## Fixes

- Re-checked `RV36-01`: the earlier `packages/react/src/text-input.ts` and `plugins/kanban/src/inspector.tsx` errors were from a pre-TASK-36 snapshot; in the current working tree, `packages/react/src/text-input.ts` already narrows `selectionStart()`/`selectionEnd()`/`selectionDirection()` and types DOM event handlers as `(event: Event) => void` with `instanceof` guards, and `plugins/kanban/src/inspector.tsx` already passes `tsc`.
- Confirmed `npm run typecheck -w @blanco/demo` exits `0`.
- Confirmed `npm run typecheck` across all workspaces (`@blanco/editor`, `@blanco/export`, `@blanco/geometry`, `@blanco/konva`, `@blanco/local`, `@blanco/model`, `@blanco/react`, `@blanco/rules`, `@blanco/session`, `@blanco/shared-client`, `@blanco/theme`, `@blanco/plugin-architecture`, `@blanco/plugin-fab`, `@blanco/plugin-flow`, `@blanco/plugin-kanban`, `@blanco/plugin-org`, `@blanco/plugin-rack`, `@blanco/plugin-sequence`, `@blanco/plugin-workshop`, `@blanco/demo`, `@blanco/server`, `@blanco/worker`, `@blanco/contracts-draft`) exits `0`.
