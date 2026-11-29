# TASK-43: No Command-Availability Work on Camera-Only Frames

Branch: `task-43-pan-availability` (worktree `/Users/julianshen/prj/blanco-t43`).

## Changes

- **`packages/editor/src/create-editor.ts`**:
  - Centralized view-driven availability invalidation in `viewAffectsAvailability(prev, next)`. Availability listeners are notified only when `selection`, `groupPath`, or `tool` changes, or when `camera` changes and at least one command's `availability()` has read `context.view.camera`. A camera-only `setView` (pure translation) no longer queues `notifyAvailability()`.
  - Wrapped `context.view.camera` and `context.viewport` access in `availabilityContext()` so `checkAvailability` tracks `readsCamera` and `readsViewport` without modifying `contracts.ts`.
  - Updated `setViewport(size)` to notify availability listeners when the viewport dimensions change and `readsViewport` is `true`.
  - Command execution (`execute`) continues to run full `def.run` validation unchanged.
- **`packages/react/src/phone-toolbar.tsx`**:
  - Updated `PhoneTools` to subscribe via `useSyncExternalStore` to `editor.view().selection` instead of `editor.view()`, so camera-only `setView` updates keep the same selection array reference and do not re-render `PhoneTools`.
  - Memoized the `writable` `useSyncExternalStore` snapshot callback with `useCallback`.

## Tests Added (First)

- **`packages/editor/src/history-commands.test.ts`**:
  - `TASK-43: camera-only setView does not notify availability listeners; selection, scene, and viewport (when read) do`
  - `TASK-43: a command whose availability reads view geometry still updates when the view changes`
- **`packages/react/src/phone.test.tsx`**:
  - `TASK-43: phone toolbar does not re-render on pan, and viewer/lease-loss disable write tools` (counts renders with `React.Profiler` and verifies write tools remain hidden/disabled on lease loss and `viewer` role).

## Scoped Done-Check Output

- `npx prettier --check packages/editor/src/create-editor.ts packages/editor/src/history-commands.test.ts packages/react/src/phone-toolbar.tsx packages/react/src/phone.test.tsx docs/tasks/reports/TASK-43-antigravity.md`: **passed**.
- `npx vitest run packages/editor/src packages/react/src`: **14 test files, 126 tests passed**.
- `npm run typecheck -w @blanco/editor -w @blanco/react`: **exited 0**.
- `npx eslint packages/editor/src packages/react/src --max-warnings 0`: **exited 0, zero warnings**.

## Pan Performance (`pan.perf.ts`)

Command: `npx playwright test -c tools/perf/playwright.config.ts pan.perf.ts`

| Metric                               | Before                                                           | After                                                        |
| ------------------------------------ | ---------------------------------------------------------------- | ------------------------------------------------------------ |
| Desktop (`1440x900`, 1x CPU, p95)    | `33.40 ms` (p50 `16.70 ms`, min `16.50 ms`, max `66.70 ms`)      | `33.30 ms` (p50 `16.70 ms`, min `16.50 ms`, max `50.10 ms`)  |
| Phone proxy (`390x844`, 4x CPU, p95) | Aborted at 3.0 m (`Execution context was destroyed` in `runPan`) | `83.30 ms` (p50 `50.00 ms`, min `33.20 ms`, max `150.00 ms`) |

## Fixes

- **`RV43-02` & `RV43-03` (`packages/editor/src/create-editor.ts`)**:
  - Replaced the editor-wide `readsCamera` / `readsViewport` flags with per-evaluation dependency tracking (`ViewDep`: `cameraZoom`, `cameraTranslate`, `viewport`, `selection`, `groupPath`, `tool`, `focus`, `following`, `previousCamera`) and per-`(commandId, canonicalInputKey(input))` result caching (`availabilityCache`).
  - Non-view input changes (role/lease/status including `opening` and `closed`, scene, selection, history, registration) clear `availabilityCache` and notify.
  - View changes clear only entries whose recorded dependencies changed and notify only if at least one entry was cleared; `previousCamera` presence transitions (`null <-> non-null`) invalidate only `previousCamera` readers, so subsequent pans do not notify.
  - Unregistering a command deletes its cache entries.
- **`RV43-04` (`packages/editor/src/registry.ts`)**:
  - Added `onChange` notifications at the mutation sites on `registerShape`, `registerCommand`, `registerRules`, `registerPainter`, and their cleanup functions (passing `definition.id` on command unregister).
- **`RV43-01` & `RV43-05` (`packages/react/src/phone-toolbar.tsx`, `packages/react/src/board-chrome.tsx`)**:
  - Added `useAvailabilityVersion(editor)` (incrementing a ref counter inside `subscribeAvailability` so `getSnapshot` never calls `editor.availability`).
  - `PhoneTools`, `Menu`, and desktop `BoardToolbar` compute displayed availability via `useMemo` keyed on `availVersion` (and independent of `shapeOpen`), updating `More` menu items (`Undo`, `Redo`, `Fit board`) live on history/viewport changes and eliminating repeated/render-time preflight calls.
- **`RV43-06` (`packages/editor/src/create-editor.ts`, `packages/react/src/phone-toolbar.tsx`)**:
  - Included `opening` and `closed` session statuses in `isReadOnlyView`.
  - Added `PhoneActionButton` so every disabled write control on phone (`Undo`, `Redo`, `Fit board`, `Duplicate`, `Delete`, `Insert` shapes/connector) displays the editor's reason via both `title` and `aria-describedby`.
- **Verification**:
  - `npx prettier --check` on all touched files + report: **passed**.
  - `npx vitest run packages/editor/src packages/react/src`: **14 test files, 130 tests passed** (added failing-first tests for `RV43-01`..`RV43-06`).
  - `npm run typecheck -w @blanco/editor -w @blanco/react`: **exited 0**.
  - `npx eslint packages/editor/src packages/react/src --max-warnings 0`: **exited 0, zero warnings**.
  - `npx playwright test -c tools/perf/playwright.config.ts pan.perf.ts`: **1 passed (5.1m)** — Desktop (`1440x900`, 1× CPU): **p95 `33.30 ms`** (`p50 16.70 ms`, `min 16.50 ms`, `max 50.10 ms`); Phone proxy (`390x844`, 4× CPU): **p95 `66.70 ms`** (`p50 50.00 ms`, `min 33.20 ms`, `max 100.10 ms`, down from `83.30 ms` at `5ca40d0` and `100.00 ms` at `a431f36`).

## Fixes (Codex)

- **RV43-05.** Phone and desktop toolbars read availability snapshots populated after render and refreshed by the editor's availability subscription. The phone snapshot reads the current selection before evaluating Duplicate, Delete, Align left, and Group. Opening or closing Arrange does no preflight, and opening desktop Shapes reads the existing snapshot. Phone More subscribes while open, so its Fit board command does no bounds scan while the menu is closed. The editor's invalidation rules and command validation stayed in place.
- **RV43-06.** Align left and Group use the phone action button and expose each command's disabled reason in both `title` and `aria-describedby`. The Arrange entry explains its two-object minimum. The open menu updates as the selected objects' locks change.
- **Failing tests first.** At `7e0cb85`, the phone Arrange test recorded calls to Duplicate, Delete, Align, and Group on opening. The reason test found an empty title on the disabled Arrange entry. The inherited Arrange probe also reproduced missing reasons on Align and Group. The extended desktop test recorded three preflights on opening Shapes. The final tests pass, including the existing camera-only render-count and viewer/lease-loss checks.

### Scoped done-check

| Command                                                                                                 | Output                                    |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `npx vitest run packages/editor/src packages/react/src`                                                 | 14 files passed, 132 tests passed         |
| `npm run typecheck -w @blanco/editor -w @blanco/react`                                                  | Both projects exited 0                    |
| `npx eslint packages/editor/src packages/react/src --max-warnings 0`                                    | Exit 0, no diagnostics                    |
| `npx prettier --check packages/editor/src packages/react/src docs/tasks/reports/TASK-43-antigravity.md` | All matched files use Prettier code style |
| `git diff --check`                                                                                      | Exit 0, no diagnostics                    |

### Pan measurement

Port 4273 was free before binding. `npx playwright test -c tools/perf/playwright.config.ts pan.perf.ts` ran against a temporary copy of the final code and passed in 5.1 minutes. The harness panned the 10,000-object board for five 30-second runs per viewport.

| Viewport                      | Previous p95 (OpenCode at `7e0cb85`) | Final p50 | Final p95 | Final per-run p95 (ms)       |
| ----------------------------- | ------------------------------------ | --------- | --------- | ---------------------------- |
| Desktop 1440 × 900, 1× CPU    | 33.3 ms                              | 16.7 ms   | 33.3 ms   | 33.3, 33.3, 33.3, 33.3, 33.4 |
| Phone proxy 390 × 844, 4× CPU | 83.3 ms                              | 50.0 ms   | 66.7 ms   | 66.7, 66.7, 66.7, 66.7, 66.7 |

The baseline and final run used different host loads. The readings establish the observed frame intervals. Both p95 values still exceed the A-09 targets.
