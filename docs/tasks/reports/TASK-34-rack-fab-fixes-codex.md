# TASK-34 Rack and Fab UI fixes

Fixed RV34-RACK-01 through RV34-RACK-05 and RV34-FAB-01 through RV34-FAB-11. Before changing the implementation, the verification reproductions gave 15 failing Chromium tests and two failing Vitest cases. The browser failures covered the user-facing defects and the unit failures covered the slot scan and model-size envelope. The exact-operation Rack checks separately caught the old raw `node.place` before the domain command was implemented.

## Findings and regressions

| Finding      | Fix and checked behavior                                                                                                                                                                                                                                                                                                                                   |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RV34-RACK-01 | Bind the equipment choice by ID, including the initial default. A removed choice disables Mount and asks the user to choose again. A slot drag also refuses to reuse an equipment record that is no longer unassigned.                                                                                                                                     |
| RV34-RACK-02 | Commit `asset.attach`, `node.assets` and photo metadata in one transaction. The real PNG test checks the asset relation and reads the exact original bytes after closing and reopening the board.                                                                                                                                                          |
| RV34-RACK-03 | Create annotations through an editor command that uses the host ID allocator. Two notes in the same millisecond survive as separate records.                                                                                                                                                                                                               |
| RV34-RACK-04 | The inspector and phone sheet provide X/Y rack placement. Those controls and the plan drag issue one `blanco.rack.move` for the rack alone. Tests compare equipment placement before and after, verify the exact submitted operation and check that the drag submits nothing before release.                                                               |
| RV34-RACK-05 | Derive free ranges and dual-face occupancy from intervals. The unit regression checks a 100,000U rack while measuring that the slot calculation avoids per-U lookups.                                                                                                                                                                                      |
| RV34-FAB-01  | Follow live coordinates while fields are clean. The compound pose draft is bound to equipment, epoch and the original pose. Untouched Apply sends nothing, and a dirty draft conflicts when a newer pose arrives.                                                                                                                                          |
| RV34-FAB-02  | Capture an immutable candidate and use `useBoundConfirmation` for the equipment and its plan records. Rotation reviews and commits the live X/Y and the requested angle. Editing the draft or changing a reviewed scene record invalidates the open review.                                                                                                |
| RV34-FAB-03  | Parse edited coordinates and rotation as explicit finite decimal values. Blank X reports a validation error before opening review or submitting anything.                                                                                                                                                                                                  |
| RV34-FAB-04  | The Fab pointer tool reads live placement and writes only on release. Safe placements issue one `fab.placeEquipment`. Warnings go to the same bound review as the panel controls, and only confirmation submits. The browser asserts the exact domain request after a snapped move. The inspector gesture also checks cancellation and live-pose rebasing. |
| RV34-FAB-05  | The authority and UI share the oriented, unit-normalized classification. The verified hard overlap reports an error and submits nothing. A reviewable clearance intrusion identifies the affected route.                                                                                                                                                   |
| RV34-FAB-06  | The site-photo command commits the attachment, owner link and metadata in one asset write group. The PNG test reopens the board and compares the complete original bytes.                                                                                                                                                                                  |
| RV34-FAB-07  | Compare by stable source relationships. Replacing a missing source record with an unrelated namesake leaves the comparison without a match.                                                                                                                                                                                                                |
| RV34-FAB-08  | Scope the comment draft by node ID. Save with the editor's ID allocator and current node coordinates. The tests discard an Area A draft on Area B and preserve two same-millisecond comments.                                                                                                                                                              |
| RV34-FAB-09  | Move visibility into the canvas view and feed it to PaintPort. Independently toggling material routes and maintenance clearance changes the rendered bitmap without a scene submission.                                                                                                                                                                    |
| RV34-FAB-10  | Paint and bound the full clearance in model units using the configured default where appropriate. The painter regression checks `(-60, -60, 240, 190)` for a 120 × 70 mm footprint with 60 mm clearance.                                                                                                                                                   |
| RV34-FAB-11  | Register SVG exporters using the same PaintPort geometry and theme tokens. The public SVG regression verifies the plan name, units, legend and route path with zero missing shapes.                                                                                                                                                                        |

## Files

- `plugins/rack/src/index.ts`
- `plugins/rack/src/inspector.tsx`
- `plugins/rack/src/rack-data.ts`
- `plugins/rack/src/rack-plan-tool.ts`
- `plugins/rack/src/rack-position.tsx`
- `plugins/rack/src/rack-ui.test.tsx`
- `plugins/rack/src/record-commands.ts`
- `plugins/rack/src/rules/index.ts`
- `plugins/rack/src/rules/rules.ts`
- `plugins/fab/src/canvas-view.ts`
- `plugins/fab/src/fab-data.ts`
- `plugins/fab/src/fab-svg.ts`
- `plugins/fab/src/fab-tool.ts`
- `plugins/fab/src/fab-ui.test.tsx`
- `plugins/fab/src/index.ts`
- `plugins/fab/src/inspector.tsx`
- `plugins/fab/src/painters.ts`
- `plugins/fab/src/record-commands.ts`
- `plugins/fab/src/rules/rules.ts`
- `plugins/fab/src/use-placement.ts`
- `apps/demo/e2e/fab-page.tsx`
- `apps/demo/e2e/fab.test.ts`
- `apps/demo/e2e/rack-fab-regressions.test.ts`
- `apps/demo/e2e/rack-page.tsx`
- `apps/demo/e2e/rack.test.ts`
- `docs/tasks/reports/TASK-34-rack-fab-fixes-codex.md`

## Exports

- `rackPlanTool` and `fabPlacementTool` are the IDs of the registered pointer tools.
- `createFabCanvasSession` creates one presentation session per canvas/editor mount. It carries per-view layer settings and the review handoff from the tool to the inspector. Canvas hosts use this session with BoardProvider and use the backing session for persistence and SVG export.
- Rack declares `blanco.rack.move` in the domain manifest so the same command can be checked by a local or remote authority. It updates X/Y alone and preserves the rack's identity, parent, order, and equipment placement.
- Rack/Fab presentation commands attach staged photos, add notes and add location comments through the editor's scoped command context.

## Rules changes

RV34-RACK-04 required a Rack rules entry to give the pointer and non-pointer routes an authoritative operation. RV34-FAB-05 and RV34-FAB-10 required factoring the existing Fab classification and clearance resolution out of the authority callback. The Fab authority still returns the same issue fields and applies the same oriented collision and unit checks. The UI now uses their shared implementation.

## Commands

| Command                                                                                               | Observed output                             |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `npx vitest run plugins/rack/src plugins/fab/src`                                                     | 6 test files passed, 52 tests passed        |
| `npm run typecheck -w @blanco/plugin-rack -w @blanco/plugin-fab -w @blanco/demo`                      | All three workspaces exited 0               |
| `npx eslint plugins/rack plugins/fab apps/demo/e2e/rack*.ts* apps/demo/e2e/fab*.ts* --max-warnings 0` | Exit 0                                      |
| `npx prettier --check plugins/rack plugins/fab apps/demo/e2e/rack* apps/demo/e2e/fab*`                | All matched files use Prettier code style   |
| `npm run e2e -w @blanco/demo -- e2e/rack.test.ts e2e/fab.test.ts e2e/rack-fab-regressions.test.ts`    | 29 passed in 12.1s in the isolated checkout |
| `git diff --check`                                                                                    | Exit 0                                      |

## Guesses

- **[draft]** Rack coordinates refer to its current parent's coordinate system. A rack move holds the mounting records fixed.
- **[draft]** Fab snaps drag displacement in 10-unit increments and snaps explicitly edited X/Y on Apply. Warning placements require the same review whether initiated from the canvas or the inspector.

## Contract problems

PaintPort is node-local and BoardProvider has no renderer-specific view-state input. The Fab mount uses an explicit presentation session with per-view layer flags. Those flags do not enter document properties, collision validation or the backing export scene. A renderer view-state input would let Fab register those controls without supplying a presentation session.

## Not verified

Physical device and IME behavior, network-room settlement and server-side upload retries, and PNG export. Photo reopen tests used the same real local adapter and memory backend before and after closing the session. The browser suite was scoped to Rack and Fab.
