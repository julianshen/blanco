# TASK-15 Verification Report (Antigravity)

## Verdict

**fail**

Scoped `vitest` (7 tests), `typecheck`, `eslint`, and `prettier` pass on `packages/react`, and `packages/editor/src/create-editor.ts` role narrowing is implemented, but `BoardProvider` fails under React `StrictMode` (disposes its own live instance and leaks the first `useState` instance), `useSelection` returns stale selection when the `session` prop changes, and 3 of 6 mutations survive the 7-test suite (`M1` unmount dispose, `M2` per-ID store notification, `M5` provider `role` forwarding).

## Done-check output

```text
$ git status --short packages/react packages/editor/src/create-editor.ts
 M packages/editor/src/create-editor.ts
 M packages/react/package.json
 M packages/react/src/index.ts
?? packages/react/src/board-provider.tsx
?? packages/react/src/hooks.ts
?? packages/react/src/react.test.tsx
?? packages/react/src/test-fake-session.ts

$ npx vitest run packages/react/src
 ✓ packages/react/src/react.test.tsx (7 tests) 18ms
 Test Files  1 passed (1)
      Tests  7 passed (7)

$ npm run typecheck -w @blanco/react
> tsc --noEmit -p tsconfig.json (exit 0)

$ npx eslint packages/react/src --max-warnings 0
(exit 0)

$ npx prettier --check packages/react/src
All matched files use Prettier code style!
```

## Invariant coverage

| Invariant                                                                                  | Test                                                                                                                                                                                | Can it fail                                                                                                                |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| D-05: two providers on one session have independent selection; unmounting one leaves other | `react.test.tsx`: `D-05: two providers on one session have independent selection; unmounting one leaves other`                                                                      | Yes                                                                                                                        |
| arch p4: unmount disposes editor and does not close session                                | `react.test.tsx`: `arch p4: unmount disposes editor and does not close session`                                                                                                     | **No** for dispose (`M1` survived; only checks `editor.dispose()` does not throw); Yes for session close (`M6` killed)     |
| arch p4: Strict Mode leaves one live editor and no leaked subscription                     | `react.test.tsx`: `arch p4: Strict Mode leaves one live editor and no leaked subscription`                                                                                          | **No** (uses `expect(renders.length).toBeGreaterThanOrEqual(before)` and never checks live updates or active editor count) |
| arch p8: `useShape` renders once on mount, not on unrelated node change, stable ref        | `react.test.tsx`: `arch p8: useShape renders once on mount, not on other node change, rerenders once on own change, stable ref`                                                     | Yes for ref stability (`M3` killed); **No** at store level (`M2` survived because `useSyncExternalStore` bails out)        |
| `useSelection` re-renders on selection change only                                         | `react.test.tsx`: `useSelection rerenders on selection change only`                                                                                                                 | Yes (`M4` killed); does not test `session`/`editor` prop changes                                                           |
| arch p11: `role="viewer"` narrows writes; `role="owner"` on viewer does not raise          | `react.test.tsx`: `arch p11: role='viewer' on editor session makes write commands unavailable; role='owner' on viewer session does not raise`; `canWriteWithRole never raises role` | **No** for `BoardProvider` `role` forwarding (`M5` survived)                                                               |
| Changing `session` or `plugins` identity disposes and recreates editor                     | None                                                                                                                                                                                | N/A                                                                                                                        |
| `useCommand` forwards problems to `onProblem`                                              | Covered inside `arch p11` test (`problems.length > 0`)                                                                                                                              | Yes                                                                                                                        |

## Mutants

Tested against a temporary copy of `packages/react/src/` outside the workspace:

- `M1`: `board-provider.tsx` removed `disposeInstance(prev)` -> **SURVIVED**
- `M2`: `board-provider.tsx` `createShapeStore` notified `listenersById.keys()` on every scene change -> **SURVIVED**
- `M3`: `board-provider.tsx` `createShapeStore.get` returned `{ ...v }` clone -> **KILLED**
- `M4`: `hooks.ts` `useSelection` dropped equality guard -> **KILLED**
- `M5`: `board-provider.tsx` dropped `role` when calling `createEditor(session, { plugins, newId })` -> **SURVIVED**
- `M6`: `board-provider.tsx` `disposeInstance` called `instance.editor.session.close()` -> **KILLED**

## Defects

- **R15-01 (high):** Under React `StrictMode`, `BoardProvider` leaks an editor instance and leaves a disposed `editor`/`shapeStore` as the live context value.
  - **Location:** `packages/react/src/board-provider.tsx:130-160`.
  - **Reproduction:** Mount `<StrictMode><BoardProvider session={fake.session} plugins={[plugin]}><C /></BoardProvider></StrictMode>` where `C` calls `useShape("a")` and `plugin` tracks active/disposed count.
  - **Observed:** `useState` initializer runs twice in `StrictMode`, creating `editor_1` (leaked; `activeCount === 2` after mount and `1` after unmount) and `editor_2`. Simulated unmount in `StrictMode` runs the `[]` `useEffect` cleanup and disposes `editor_2` + `shapeStore_2` without recreating them on remount, so emitting a scene update to node `"a"` never updates `useShape("a")` (`seenValues` stays `[1]` instead of `[1, 2]`).
  - **Suggested fix:** Create/dispose the `Editor` and `ShapeStore` inside `useEffect` (or recreate in `useEffect` whenever no live instance exists for the current `session`/`plugins`/`newId`/`role`), without calling `createInstance` inside `useState` initializer or `setInstance` inside unmount cleanup.
- **R15-02 (medium):** `useSelection` returns stale selection when `BoardProvider`'s `session` (or `editor`) changes, and passes an unmemoized `subscribe` callback to `useSyncExternalStore`.
  - **Location:** `packages/react/src/hooks.ts:12-27`.
  - **Reproduction:** Mount `<BoardProvider session={f1.session} plugins={[]}><C /></BoardProvider>`, select `["a"]`, then rerender with `session={f2.session}` (whose selection is `[]`).
  - **Observed:** `useSelection()` still returns `["a"]` instead of `[]` because `cache.current` is never reset when `editor` changes.
  - **Suggested fix:** Memoize the `subscribe` callback with `useCallback(..., [editor])` and reset/read `editor.view().selection` when `editor` changes.
- **R15-03 (low / test gaps):** Three invariants in `react.test.tsx` do not fail under targeted mutations (`M1` unmount dispose, `M2` per-ID store notification, `M5` provider `role` forwarding).
  - **Suggested fix:** Assert plugin `dispose` callback invocation on unmount, test `createShapeStore.subscribe` isolation directly, and ensure the `arch p11` test fails if `BoardProvider` omits `role`.

## Rule violations

None. Only `packages/react/package.json`, `packages/react/src/`, and `packages/editor/src/create-editor.ts` (authorized by the coordinator's Review ruling) were modified; no module-level mutable state, no array index as identity, and no Konva/Yjs/DOM/Node APIs in non-test code.

## Not checked

- `Board.Canvas`, `Toolbar`, `Inspector`, `ObjectList`, `Whiteboard`, and presentation registry (out of scope for TASK-15).
- Real-browser / Playwright behavior.
