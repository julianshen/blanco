# TASK-38 re-verification 2: RV38-07 to RV38-10

## Verdict

**Pass.** The four defects in the Fixes 6 scope are fixed. Each original reproduction now passes,
the React focus bridge is editor-scoped, the stated public-API boundary holds, and no module-level
mutable state remains in the reviewed files.

The verification used a snapshot copy at `/tmp/blanco-task38-reverify2.19BxWO`; mutations ran in
`/tmp/blanco-task38-rv38-mut{1,2,3,4}.*`. No repository file was written; only this report was
added. The reviewed files matched the shared checkout by SHA-256 at 19:41 CST on 2026-11-29.

## Done-check output

| Command                                                                                                  | Observed output                                                       |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `npx vitest run packages/react/src plugins/kanban/src`                                                   | 10 files passed, 83 tests passed                                      |
| `npx vitest run plugins/kanban/src/kanban-ui.test.tsx -t "RV38-07\|RV38-08\|RV38-09\|RV38-10"`           | 7 passed, 8 skipped                                                   |
| `npm run typecheck -w @blanco/react -w @blanco/plugin-kanban -w @blanco/demo`                            | all three workspaces exited 0                                         |
| `npx eslint packages/react/src plugins/kanban/src apps/demo/e2e/a11y.test.ts --max-warnings 0`           | exit 0, no warnings                                                   |
| `npx prettier --check packages/react/src plugins/kanban/src apps/demo/e2e/a11y.test.ts`                  | all matched files use Prettier code style                             |
| `npm run e2e -w @blanco/demo -- e2e/a11y.test.ts e2e/kanban.test.ts e2e/phone.test.ts e2e/start.test.ts` | 17 passed (14.5s)                                                     |
| Independent `RV38-10 probe: an ambient inspector for a foreign editor cannot focus the ambient port`     | 1 passed in the temporary copy; fails against the editor-check mutant |

The Fixes 6 report also mentions 11 supplementary browser probes. Those are not in the repository
and were not recreated here; the 17 shipped browser cases passed.

## Invariant coverage

| Invariant                                                       | Test or evidence                                                                                                                                                                                                                                                                          | Can it fail?                                                                                                                              |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| RV38-07: a stale cleanup must not remove a newer registration   | `RV38-07: stale cleanup cannot remove a newer registration for the same callback`: register `f`, clean up, register `f` again, call the old cleanup again, and assert `focus` still reaches the new registration.                                                                         | Yes. Clearing the whole target set in the cleanup makes the test fail with `expected false to be true`.                                   |
| RV38-07: two registrations of the same callback are independent | `RV38-07: registering the same callback twice yields two independent cleanups`: the first cleanup leaves the second registration active.                                                                                                                                                  | Yes. The same target-set-clearing mutant kills this test.                                                                                 |
| RV38-08: a disposed provider cannot register or dispatch        | `RV38-08: retained ports from an unmounted provider cannot dispatch or register again`: captures the port, registers before unmount, then asserts `focus` is false and later registration is inert; both cleanups remain safe to call twice.                                              | Yes. Making `disposeFocusTargets` a no-op makes `focus` return true after unmount and fails the test.                                     |
| RV38-09: a connected card ref is removed on cleanup             | `RV38-09: card ref cleanup removes a connected button and preserves replacements`: `register`, clean up while the button is connected, assert `focus` false; register a replacement and call the old cleanup to confirm the replacement survives.                                         | Yes. Deleting only disconnected buttons in the cleanup makes both RV38-09 assertions fail.                                                |
| RV38-09: unmounting releases the real React ref                 | `RV38-09: unmounting a surface releases its card refs from a registry that stays live`: uses a live `focusRegistry`, unmounts the surface, reattaches the original DOM button outside the view, and asserts the registry no longer focuses it.                                            | Yes. The same connected-only cleanup mutant leaves the entry and the test fails.                                                          |
| RV38-10: an ambient provider rejects a foreign editor's surface | `RV38-10: a foreign editor's DOM surface cannot register into the enclosing board`: ambient provider B, surface editor A; B's port returns false for A, and a target registered for A cannot be reached through B.                                                                        | Yes. Removing the editor check in `register`/`focus` makes `port.focus(editor, "card")` true and fails the test.                          |
| RV38-10: the inspector uses the inspector's own editor          | Independent probe appended only to the temporary copy: ambient provider A with a target spy, a `KanbanCardInspector` for foreign editor B; moving a card must not call A's spy. The current inspector resolves through `port.focus(editor, id)` where `editor` is the inspector's editor. | Yes. Against the editor-check mutant the spy is called once with `"card"`, and the probe fails.                                           |
| RV38-10: an embedded editor can use its own Kanban provider     | `RV38-10: an embedded editor can still restore focus through its own KanbanFocusProvider`: ambient provider A, `KanbanFocusProvider` around embedded editor B's surface and inspector; the moved card is focused.                                                                         | The test passes with the editor-check mutant as well, which is correct: that path is the separate Kanban context, not the ambient bridge. |
| React public API                                                | `packages/react/src/index.ts` adds only `export { useFocusTargets } from "./focus-targets";`. `useOptionalBoardContext` is exported from `board-provider.tsx` but not from the package index; `BoardContextValue` is not exported. `FocusTargets` is not re-exported from the index.      | Static check. A separately exported context or value would violate the stated boundary.                                                   |
| No module-level mutable state                                   | React targets are created inside `createInstance`; Kanban card buttons are inside `createCardFocusRegistry`; the old module-level `WeakMap` in Kanban is gone. The module-level values are React contexts and constants.                                                                  | Static check. A shared map would be caught by the two-provider/two-surface isolation tests; no such sharing remains.                      |
| Hard rule 4 cleanup                                             | Provider registration, card registration, the hook's context, and the Kanban registry all return cleanups; the tests call cleanups twice and after unmount.                                                                                                                               | Yes. The no-op disposal and stale-cleanup mutants fail the tests above.                                                                   |

## Mutants

Every mutation ran in a separate copy outside the repository.

| Change                                                            | Outcome                                                                                                                                                                                                          |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Make the provider registration cleanup clear the whole target set | **Killed.** Both RV38-07 tests fail: `focus` is false after the stale cleanup.                                                                                                                                   |
| Make `disposeFocusTargets` a no-op                                | **Killed.** RV38-08 fails: a retained port still dispatches after unmount and later registration is accepted.                                                                                                    |
| Delete a card target only when the button is disconnected         | **Killed.** Both RV38-09 tests fail: a connected button remains focused, and the unmounted/reattached button remains reachable.                                                                                  |
| Remove the editor check from provider `register`/`focus`          | **Killed.** RV38-10's foreign-surface test fails (`port.focus(editor, "card")` true); the independent foreign-inspector probe also calls the ambient spy. The embedded-provider test remains green, as expected. |

No mutant survived.

## Defects

No defects found in the Fixes 6 scope.

## Rule violations

None in the reviewed files.

- `useOptionalBoardContext` and `BoardContextValue` are not reachable from the package entry point.
  The package's only new React export is `useFocusTargets`.
- The Kanban package does add two new public exports, `KanbanFocusProvider` and
  `createCardFocusRegistry`, required for the explicit-editor wiring and used by the tests. The
  Fixes 6 report describes the React hook as the only new _React_ export; if the "only new public
  export" constraint is intended to cover every package, these two Kanban exports are the
  exceptions to record.
- No module-level mutable target map remains. `BoardContext` and `KanbanFocusContext` are React
  contexts; the sets and maps are per provider or per view.
- No new dependency, no shared declaration change, and no change outside the files named by the
  task.

## Not checked

- The Fixes 6 report's 11 supplementary browser probes are not in the repository and were not
  recreated. The 17 shipped browser cases and the unit suite passed.
- React 18 callback-ref semantics. The package is on React 19, where a returned ref cleanup is
  called on detach; the React ref-unmount case passed under React 19.
- A single `KanbanFocusProvider` wrapping two different explicit editors. The provider is scoped
  by the React tree, not by editor; the tests use one provider per editor and two providers for
  the isolation case.
- A focus callback that throws. The provider does not catch it; the tests use callbacks that
  return true/false normally.
- Physical devices, screen readers, touch and IME. The browser run used Chromium/jsdom.
- The shared checkout was a snapshot while other agents were working; the reviewed files matched
  the temporary copy by SHA-256 at 19:41 CST.
