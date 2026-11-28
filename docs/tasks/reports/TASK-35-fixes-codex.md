# TASK-35 PaintPort fixes

## Fixes

- **RV35-01.** `Board.Canvas` forwards a structured painter error to the current provider callback, with the affected node ID. Updating the callback can happen without remounting the stage.
- **RV35-02.** The default Kanban and Org fixture routes now open Canvas. Kanban paints separately positioned columns and card rows. Org paints spaced positions and projects reporting connectors from current manager relationships. The HTML interaction suites opt into `?surface=dom`. Canvas tests assert domain text at distinct coordinates, and the Org test checks the actual pixel on a reporting connector. Placeholder pixels alone cannot pass.
- **RV35-03.** A scoped registry requires an owned, registered shape before registering its painter. Removing the shape also removes the painter through its tracked cleanup.
- **RV35-04.** A registry seals at failed activation or disposal before any plugin cleanup runs. Previously captured registry methods reject new registrations after sealing. The existing teardown order and idempotent cleanup remain in use.
- **RV35-05.** The stage delivers painter diagnostics after painting the frame. A throwing host reporter cannot prevent a placeholder, a later shape, or delivery of another node's diagnostic.
- **RV35-06.** The stage clears partially mapped items before drawing the failing node's placeholder.

## Files

- `packages/editor/src/registry.ts` handles ownership, shape cleanup and registry lifetime.
- `packages/editor/src/registry.test.ts` covers orphan registration, failed activation rollback and late registration.
- `packages/konva/src/stage.ts` contains fault handling and diagnostic delivery.
- `packages/konva/src/paintport.test.ts` checks the throw, partial-item and reporting paths across two frames.
- `packages/react/src/board.tsx` and `packages/react/src/canvas.test.tsx` wire and test provider reporting.
- `apps/demo/e2e/kanban-page.tsx` and `apps/demo/e2e/kanban.test.ts` provide and verify the Canvas board layout.
- `apps/demo/e2e/org-page.tsx` and `apps/demo/e2e/org.test.ts` provide and verify the Canvas org chart.

## Checks

- The fail-first registry tests accepted the orphan painter and restored a painter after disposal. The React test saw no host notification. The stage test caught an uncaught reporter error and saw leaked partial text. Both browser layout tests measured zero horizontal separation before the fix.
- `npx vitest run packages/editor/src packages/konva/src packages/react/src plugins/kanban/src plugins/org/src` passed 187 tests across 30 files.
- Typechecks passed for editor, Konva, React, Kanban, Org and the demo. Scoped ESLint with zero warnings and Prettier passed, including both fixture pages and tests.
- `npm run e2e -w @blanco/demo` passed all 54 Chromium tests on the final run. The first full run passed 53 and failed the native-import case at the post-navigation snapshot comparison, where the snapshot still had the imported board ID. The failure did not repeat on the full rerun or in three focused runs on the pre-fix React canvas. Its cause was not established.

## Evidence and scope

- [Kanban canvas](/tmp/blanco-35fix-seq.088VBo/.claude/evidence/TASK-35/kanban-canvas.png)
- [Org canvas](/tmp/blanco-35fix-seq.088VBo/.claude/evidence/TASK-35/org-canvas.png)

The Org fixture's reporting lines are derived presentation data. The persisted relationship remains the position's manager ID. The older demo host outside the fixture paths retains its existing Kanban HTML surface. Contracts, plugin rules, and Sequence sources were outside the fix scope. No repository screenshots were overwritten.
