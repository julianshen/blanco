# TASK-25 Report (opencode)

## Scope

- Implemented `Board.Inspector` and `Board.ObjectList` in `packages/react/src/`.
- Did not modify `packages/react/src/contracts.ts`, `apps/demo`, or `packages/export`.

## Changes

- `packages/react/src/panels.tsx`: added `PanelStore`/`createPanelStore` with `registerPanel`, cleanup-safe removal (hard rule 4), panel snapshot subscription, and inert `registerView` `[draft]`. Implemented `Inspector` with selection-driven default inspector, plugin panel replacement via `appliesTo`, read-only view behavior, lock/unlock via `core.lock.set` (E-02), unknown-type named placeholder + raw read-only data (P-05), pose fields (X/Y/W/H/Rotation) with invalid-input rejection + field error (hard rule 12), text fields bound through `bindTextInput` keyed by object id+field (hard rule 7), and writable scalar prop editing via `core.field.set`.
- `packages/react/src/presentation.ts`: exported presentation helpers.
- `packages/react/src/board-provider.tsx`: created/disposed panel store, exposed it through board context, wired `PresentationPlugin.present` cleanups on mount/unmount.
- `packages/react/src/board.tsx`: exported `Board.Inspector` and `Board.ObjectList`.
- `packages/react/src/inspector.test.tsx`, `packages/react/src/object-list.test.tsx`: added jsdom tests covering required TASK-25 cases.

## Requirement Notes

- Pose edits submit one `node.place` op through `session.submit` with full pose/parent/order `[draft: core.node.place command currently handles delta moves; inspector needs full pose edit]`. Invalid number/empty input is not submitted and shows `Invalid number`.
- Text inputs reuse TASK-22 `bindTextInput`, keyed by node id+field address, so DOM node stays stable across remote scene updates.
- Plugin panel replacement uses `PresentationRegistry.registerPanel`; cleanup removes panel and restores default inspector.
- Object list renders sections then objects in paint order, keyboard navigable (Arrow keys, Enter selects), focus-visible outline, accessible names from `shape.accessibleName`.
- Viewer/read-only role shows values without inputs.
- Styling uses `@blanco/theme` tokens only.

## Done Check

- `npx vitest run packages/react` — pass (5 files, 33 tests)
- `npm run typecheck -w @blanco/react` — pass
- `npx eslint packages/react --max-warnings 0` — pass
- `npx prettier --check packages/react` — pass

## Risks / Follow-ups

- Inspector pose submit uses direct `session.submit` with `node.place` op `[draft]` because `core.node.place` command currently accepts delta moves; if command API expands to pose edits, inspector should switch to `editor.execute`.
- Prop editing currently covers writable scalar string/number/boolean props; complex/unknown writable fields remain read-only except raw unknown placeholder.
