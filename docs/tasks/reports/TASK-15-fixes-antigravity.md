# TASK-15 Fixes Report (Antigravity)

## Summary

Fixed `R15-01`, `R15-02`, and `R15-03` in `packages/react/src/` per "Review ruling 2 (after verification)" in `docs/tasks/TASK-15-react-core.md`.

## Changes

- **`R15-01` (`packages/react/src/board-provider.tsx` `BoardProvider`):**
  - Replaced `useState` initializer + unmount-only `useEffect` with effect-managed instance creation and cleanup keyed by `[session, plugins, newId, role]`.
  - Context is only provided once `active` matches the current props, ensuring React `StrictMode` leaves exactly one live `Editor`/`ShapeStore`, disposes every replaced/unmounted instance, and never exposes a disposed instance in context.
  - Regression test: `R15-01: StrictMode leaves exactly one live editor/shapeStore and disposes cleanly on unmount` in `packages/react/src/react.test.tsx`.
- **`R15-02` (`packages/react/src/hooks.ts` `useSelection`):**
  - Memoized `subscribe` and `getSnapshot` with `useCallback` and reset `cache.current` to `editor.view().selection` whenever `editor` changes.
  - Regression test: `R15-02: useSelection resets to the new editor selection when session changes` in `packages/react/src/react.test.tsx`.
- **`R15-03` (`packages/react/src/board-provider.tsx` `createShapeStore`, `packages/react/src/react.test.tsx`):**
  - Seeded `cache` on `createShapeStore.subscribe(id, listener)` and notified only tracked `cache` entries whose node reference changed.
  - Updated `arch p4: unmount disposes editor and does not close session` to assert plugin cleanup `disposeSpy` invocation on unmount, and added `R15-03: createShapeStore isolates per-id listeners and BoardProvider forwards role to createEditor`.
  - Re-ran the three previously surviving mutants (`M1` unmount `disposeInstance`, `M2` per-ID `createShapeStore` notifications, `M5` `BoardProvider` `role` forwarding) in a temporary copy outside the repo: all three are now **KILLED**.

## Scoped Done-Check

- `npx vitest run packages/react/src`: 1 file passed, 10 tests passed (`react.test.tsx`: 10)
- `npm run typecheck -w @blanco/react`: passed
- `npx eslint packages/react/src --max-warnings 0`: passed
- `npx prettier --check packages/react/src`: passed
