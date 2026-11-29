# TASK-34 U-07 Rack Layout UI — Implementation Report

## Summary

Implemented the U-07 Data center and rack layout presentation plugin in `plugins/rack/` (outside `src/rules/`) using PaintPort (`ShapePainter` via `registry.registerPainter` on `<Board.Canvas />`) and the TASK-36 bound interaction primitives (`useBoundText`, `useBoundField`, `useBoundConfirmation`, `useGesture`, `resolveBoundTarget`), along with jsdom unit tests and a Playwright E2E page and test under `apps/demo/e2e/`.

## Changes

- [package.json](file:///Users/julianshen/prj/blanco/plugins/rack/package.json): Added `@blanco/theme` dependency, `react` peerDependency, and React devDependencies.
- [rack-data.ts](file:///Users/julianshen/prj/blanco/plugins/rack/src/rack-data.ts): Pure helpers for U-07 type constants (`ROOM`, `RACK`, `EQUIPMENT`, `MOUNT`), rack/equipment sorting, `availableContiguousSlots`, `hasDualFaceOccupancy`, `mountInput` / `unmountInput`, and edit/mount availability checks.
- [scene-hooks.ts](file:///Users/julianshen/prj/blanco/plugins/rack/src/scene-hooks.ts): Reactive subscriptions to `editor.session` (`useScene`, `useStatus`).
- [styles.ts](file:///Users/julianshen/prj/blanco/plugins/rack/src/styles.ts): Shared control styles enforcing 44 px minimum touch targets and `:focus-visible` focus rings.
- [painters.ts](file:///Users/julianshen/prj/blanco/plugins/rack/src/painters.ts): PaintPort `ShapePainter` implementations (`paintRoom`, `paintRack`, `paintEquipment`) rendered directly on `<Board.Canvas />` without any React overlay.
- [inspector.tsx](file:///Users/julianshen/prj/blanco/plugins/rack/src/inspector.tsx): Shared `RackInspector` (`sidebar` and `sheet`) using `useBoundText` for `Title`, `useBoundField` for `Capacity (U)` and `Equipment asset ID`, `useBoundConfirmation` for `Unmount`, `useGesture` for dragging unassigned equipment onto available slots with occupancy preview and lost-capture cleanup, `resolveBoundTarget` for rack resolution, utilization (`rackUtilization`) with explicit dual-face occupancy indicator, contiguous available slot list, `Add equipment`, photo attachments (`props.photos` with retry), and annotations (`props.annotations`).
- [index.ts](file:///Users/julianshen/prj/blanco/plugins/rack/src/index.ts): `createRackPlugin` and `rackPlugin` registering `rackShapes`, `createRackRules()`, `blanco.rack.mount`, all three PaintPort painters, and the `blanco.rack.details` panel (`sidebar` and `sheet`).
- [rack-ui.test.tsx](file:///Users/julianshen/prj/blanco/plugins/rack/src/rack-ui.test.tsx): Jsdom tests verifying PaintPort painter registration, `19 of 42U · 45%` utilization with dual-face occupancy, conflicting slot rejection leaving contenders Unassigned, mounting via slot tap, annotations, bound inputs, and `Unmount` confirmation.
- [rack.html](file:///Users/julianshen/prj/blanco/apps/demo/e2e/rack.html), [rack-page.tsx](file:///Users/julianshen/prj/blanco/apps/demo/e2e/rack-page.tsx), [rack.test.ts](file:///Users/julianshen/prj/blanco/apps/demo/e2e/rack.test.ts): Playwright E2E harness mounting `<Board.Canvas />`, `<Board.Inspector />`, and `<Board.Phone followSelection />` on the `Data Center Layout` fixture, verifying `19 of 42U · 45%`, conflict rejection, slot-tap mounting (`21 of 42U · 50%`), and dragging `R02` on the floor plan while preserving equipment slots.

## Verification

- `npx prettier --check` on all touched files
- `npx vitest run plugins/rack/src`
- `npm run typecheck -w @blanco/plugin-rack`
- `npx eslint plugins/rack/src apps/demo/e2e/rack-page.tsx apps/demo/e2e/rack.test.ts --max-warnings 0`
- `npm run e2e -w @blanco/demo -- e2e/rack.test.ts`
- Screenshot evidence: `.claude/evidence/TASK-34-rack/rack-board.png`
