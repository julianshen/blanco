# TASK-15 Re-verification (opencode)

## Verdict

**Pass.** R15-01, R15-02, and R15-03 are fixed in `packages/react/src/`. Antigravity reproductions are covered by new/sharper tests and targeted mutant probes are killed. No code changes made during re-verification.

## Commands

- `npx vitest run packages/react/src` — PASS (1 file, 10 tests)
- `npm run typecheck -w @blanco/react` — PASS
- `npx eslint packages/react/src --max-warnings 0` — PASS
- `npx prettier --check packages/react/src` — PASS

## Review ruling 2

| Item                                                                                          | Status | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R15-01 Strict Mode: exactly one live editor, none leaked, context never holds disposed editor | Fixed  | `packages/react/src/board-provider.tsx` creates/disposes instance in `useEffect([session,plugins,newId,role])`; context provided only when `active` matches current props (`ready` gate), otherwise returns `null`. `react.test.tsx` “R15-01: StrictMode leaves exactly one live editor/shapeStore and disposes cleanly on unmount”: active plugin count becomes 1, scene update drives `useShape` to see `v=2`, unmount returns active count to 0. Temp mutant probe (M1: remove effect cleanup) in `/tmp/task15-rv` caused R15-01 to fail (`activeCount` 2!=1).                                                                       |
| R15-02 memoized subscribe; selection resets/reads from current editor on editor change        | Fixed  | `packages/react/src/hooks.ts` `useSelection` keeps cache `{editor,selection}`, resets when editor changes, memoizes `subscribe` with `[editor]` and `getSnapshot` with `[]`; ignores same-content selection. `react.test.tsx` “R15-02: useSelection resets to the new editor selection when session changes”: select `["a"]`, rerender with new session -> `[]`.                                                                                                                                                                                                                                                                        |
| R15-03 surviving mutants killed by new/sharper tests                                          | Fixed  | `react.test.tsx` arch p4 now asserts plugin dispose spy called on unmount (M1-class). “R15-03: createShapeStore isolates per-id listeners and BoardProvider forwards role to createEditor” asserts per-id listener isolation (unrelated node change no call, related change called once) and role forwarding (`role="viewer"` on editor session blocks write with `RULE_VIOLATION`; same command succeeds without narrowed role). Temp mutant probes in `/tmp/task15-rv`: M1 (no effect dispose) killed by R15-01; M2 (notify all listeners on any scene change) killed by R15-03; M5 (drop role from `createEditor`) killed by R15-03. |

## Focused checks

- **Strict Mode / lifecycle:** No live-instance leak observed in covered path; effect-managed create/dispose leaves one active plugin/editor instance and disposes on unmount. Context is gated by `ready`, so disposed/stale instance is not exposed during prop transitions.
- **Selection across session/editor change:** R15-02 regression covers reset to new editor selection and memoized subscription.
- **Role forwarding/narrowing:** arch p11 and R15-03 cover provider role passed to `createEditor`; narrowed viewer cannot write, owner on viewer session cannot raise.

## Mutants

Targeted mutants were applied in a temporary copy outside the repo (`/tmp/task15-rv`, symlinked `node_modules` only in temp dir):

| Mutant | Change                                                               | Result                                                                           |
| ------ | -------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| M1     | Removed `disposeInstance(created)` from BoardProvider effect cleanup | Killed by R15-01 (`activeCount` expected 1, received 2)                          |
| M2     | `createShapeStore` notified all listener ids on any scene change     | Killed by R15-03 (`aListener` called once unexpectedly on unrelated node change) |
| M5     | Dropped `role` from `createEditor(session, ...)`                     | Killed by R15-03 (narrowed write command unexpectedly succeeded)                 |

## Defects

None found in the re-verified scope.

## Not checked

- Real browser/Playwright behavior.
- Full `packages/editor` or repo-wide test suites beyond scoped react checks and targeted tests above.
- `tools/repo/no-symlinks.test.js`.
- Out-of-scope TASK-15 components: `Board.Canvas`, Toolbar, Inspector, ObjectList, `Whiteboard`, presentation registry.
