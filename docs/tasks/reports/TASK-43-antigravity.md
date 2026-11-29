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
