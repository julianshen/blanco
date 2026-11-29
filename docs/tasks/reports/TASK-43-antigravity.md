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
