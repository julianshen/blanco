# TASK-69 — Drag alternatives

## Findings resolved

| Finding   | Behavior and regression evidence                                                                                                                                                                                                                                                       |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TASK69-01 | X, Y, W, H, and Rotation stage together. Apply or Enter sends one placement. Leaving the inspector discards staged values. The red test detected an early commit as soon as focus moved from X to Y. The passing test matches a two-axis drag and checks discard on desktop and phone. |
| TASK69-02 | On the phone, tapping empty canvas places a free endpoint and the connector prompt describes it. Two taps persist the same free points as the desktop case. The red run found the old prompt and the task's existing desktop regression verifies the endpoint pair.                    |
| TASK69-03 | Phone Camera offers Zoom in and Zoom out. Desktop accepts `+` and `-` outside editable controls. Both use the viewport center and leave document submissions and commits unchanged. The red desktop zoom stayed at its initial value.                                                  |
| TASK69-04 | Kanban Move to lists Before followed by the particular card's name, and Last. Each Before action targets the live card's stable ID. The test places a card between two existing cards on desktop and phone. The requested Before action was absent in the red run.                     |
| TASK69-05 | Desktop Connector uses registered directional ports within mouse hit tolerance. Drag and clicks both retain the Table field IDs. The red drag produced point endpoints where the test expected `customer-email:right` and `order-id:left`.                                             |
| TASK69-06 | Phone selection has Move by. Applying the X and Y offsets submits one transaction for the selected objects. The action was absent in the red run.                                                                                                                                      |
| TASK69-07 | Done clears the followed selection and restores focus. The same Kanban card can reopen its actions immediately and closing or reopening writes nothing. The second opening failed in the red run.                                                                                      |
| TASK69-08 | The inspector can reattach to a registered object port or enter a free point. One edge update preserves ID, type, order, props, and text. The test edits both endpoints in one transaction on desktop and phone. The endpoint controls were absent in the red run.                     |

The browser tests check tappable control bounds against 44 × 44 CSS pixels at 390 × 844. The
inspector keeps accessible names aligned with visible labels. The existing Kanban focus and
confirmation paths still use the shared primitives.

## Files

- `packages/editor/src/commands.ts`
- `packages/editor/src/object-commands.ts`
- `packages/react/src/board-chrome.tsx`
- `packages/react/src/board-provider.tsx`
- `packages/react/src/board.tsx`
- `packages/react/src/chrome-actions.ts`
- `packages/react/src/connection-inspector.tsx`
- `packages/react/src/inspector.test.tsx`
- `packages/react/src/panels.tsx`
- `packages/react/src/phone-geometry.ts`
- `packages/react/src/phone-interaction.ts`
- `packages/react/src/phone-sheet.tsx`
- `packages/react/src/phone-toolbar.tsx`
- `plugins/kanban/src/inspector.tsx`
- `apps/demo/e2e/drag-alternatives.test.ts`
- `docs/tasks/reports/TASK-69-codex.md`

## Exports

- `core.edge.reattach` is a registered editor command. It submits one `edge.put` through the
  existing rules pipeline and keeps the other edge fields.
- `ConnectionInspector` and `connectionName` are internal React module exports for the shared
  sidebar and sheet UI. The package entry point is unchanged.
- `connectorEndpoint`, `jsonEndpoint`, and `zoomInFactor` are internal React module exports
  shared by the interaction paths.

## Commands

```text
$ npm run e2e -w @blanco/demo -- drag-alternatives.test.ts --grep TASK69 --output /tmp/blanco-task69-red --reporter=line
  8 failed (before implementation)

$ npm run e2e -w @blanco/demo -- drag-alternatives.test.ts --output /tmp/blanco-task69-final --reporter=line
  31 passed (26.9s)

$ npm run e2e -w @blanco/demo -- --output /tmp/blanco-task69-clean-e2e --reporter=line
  178 passed (1.6m) in a refreshed copy outside the checkout

$ npx --no-install vitest run packages/editor packages/react plugins/kanban plugins/table apps/demo --no-color
  Test Files  24 passed (24)
       Tests  216 passed (216)

$ npm run typecheck
  > @blanco/contracts-draft@0.0.0 typecheck
  > tsc --noEmit -p tsconfig.json
  (exit 0 for all workspaces)

$ npx --no-install eslint packages/editor packages/react plugins/kanban plugins/table apps/demo --max-warnings 0
  (exit 0, no diagnostics)

$ npx --no-install prettier --check packages/editor packages/react plugins/kanban plugins/table apps/demo
  All matched files use Prettier code style!
```

## New copy

- Pose inspector adds “Apply” and names the form “Object pose.”
- Connector adds “Tap the source or place a free endpoint” and “Tap the target or place a free endpoint.”
- Camera adds “Zoom in” and “Zoom out.” Zoom validation reports “core.view.zoom requires a positive
  factor” or “core.view.zoom requires a finite anchor.”
- Kanban adds “Before {card}” and “The chosen card is unavailable. Choose it again.”
- Phone selection adds “Move by,” “X offset,” “Y offset,” “Apply,” “Select an object to move,” and
  “Selection changed. Open Move by again.”
- Connection inspector adds “Connection endpoints,” “Start endpoint,” “End endpoint,” “Start
  endpoint type,” “End endpoint type,” “Free point,” “Object port,” “Start object,” “End object,”
  “Start port,” “End port,” “Choose an object,” “Choose a port,” “Start X,” “Start Y,” “End X,”
  “End Y,” “Apply endpoints,” “Choose an object and port or enter finite coordinates,” and
  the unnamed-edge title “Connection.” The command description is “Reattach connection endpoints.”

## Guesses

- `[draft]` Endpoint edits use one staged form on both surfaces. The desktop demo's custom
  drag tool selects nodes; its existing canvas double-click hit path now selects edges for the
  inspector. On the phone a selection tap opens the sheet. A future interaction spec can set an
  explicit edge-selection gesture for hosts with custom tools.
- `[draft]` Camera buttons and keys use a 1.25× step and its inverse around the viewport center.
  An explicit anchor from wheel or pinch keeps its original behavior. The design system can
  specify a canonical step.
- `[draft]` Desktop Connector resolves a registered port within the mouse hit tolerance on a
  renderer hit target. A future renderer contract can return the port hit directly.

## Contract problems

None.

## Not verified

Physical phone input and assistive-technology announcements were outside this Chromium run.
