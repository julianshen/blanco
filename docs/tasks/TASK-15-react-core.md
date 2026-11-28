# TASK-15: `BoardProvider` and hooks in `packages/react`

Write directory: `packages/react/src/`. Add dev dependencies `jsdom` and `@testing-library/react`
to `packages/react` and run `npm install` once (coordinator decision for DOM unit tests; real
browser checks use Playwright later, OD-11). Configure jsdom per test file with the
`// @vitest-environment jsdom` docblock, not globally. Also add `react` and `react-dom` as dev
dependencies at the version range of the peer dependency.

Read: `docs/specs/architecture.md` "Instance lifecycle" and "SDK contract" (useShape, useSelection,
stable snapshots, `useSyncExternalStore`); `docs/specs/product.md` "Embedding"; `CLAUDE.md` hard
rules 3, 4, 7; `packages/react/src/contracts.ts` (note the new `[draft]` `newId` prop);
`packages/editor/src/contracts.ts`.

Not in this task: `Board.Canvas` (needs the Konva binding), Toolbar, Inspector, ObjectList,
`Whiteboard`, the presentation registry.

## Build

- `BoardProvider`: creates one editor per mount with `createEditor(session, { plugins, newId })`
  (default `newId` is `crypto.randomUUID`), disposes it on unmount, never closes the session
  (arch p4). Changing `session` or `plugins` identity disposes and recreates the editor. React
  Strict Mode double mounting must leave exactly one live editor and no leaked subscription.
- `role` narrows: if it is lower than `session.role`, write commands are unavailable; it can
  never raise the role (arch p11). Implement by wrapping availability, not by changing the session.
- `useEditor`, `useSelection`, `useShape(id)` with `useSyncExternalStore`. `useShape` returns the
  same object reference while that node is unchanged, and a component using it does not re-render
  when another node changes (arch p8 "Subscribe to a single object ID to avoid repainting").
- `onProblem` receives every problem from `editor.execute` called through a provided
  `useCommand(id)` helper `[draft]` that returns `(input, source) => Result<CommandOutcome>`.
- No module-level mutable state (two providers on one page are independent, D-05).

## Tests (jsdom)

- D-05: two providers on one session have independent selection; unmounting one leaves the other.
- arch p4: unmount disposes the editor and does not close the session; Strict Mode leaves one
  editor.
- arch p8: a `useShape("a")` component renders once on mount and not again when node `b` changes;
  it re-renders once when `a` changes; the reference is stable between unrelated changes.
- `useSelection` re-renders on selection change only.
- arch p11: `role="viewer"` on an editor session makes write commands unavailable; `role="owner"`
  on a viewer session does not make them available.

## Review ruling (coordinator)

From `reports/TASK-15-opencode.md`. `CreateEditor` options now have `role?: Role` (committed).

1. In `packages/editor/src/create-editor.ts` (this one file outside your directory), make the
   editor treat its role as the lower of `session.role` and `options.role` wherever it decides
   that a view is read-only, with a test in the editor package.
2. `BoardProvider` passes `role` to `createEditor` and drops its own view-command heuristic.
3. Removed ids: accepted as you handled them.

## Review ruling 2 (after verification)

From `reports/TASK-15-verify-antigravity.md`: fix R15-01 (create and dispose the editor in an
effect so Strict Mode leaves exactly one live editor and the context never holds a disposed one),
R15-02 (memoized subscribe; selection read from the current editor when it changes) and R15-03
(the three surviving mutants must be killed by new or sharper tests).
