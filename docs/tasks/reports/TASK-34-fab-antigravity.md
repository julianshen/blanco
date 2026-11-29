# TASK-34 U-08 Semiconductor Fab Layout UI — Implementation Report

## Summary

Implemented the U-08 Semiconductor fab layout presentation plugin in `plugins/fab/` (outside `src/rules/`) using PaintPort (`ShapePainter` via `registry.registerPainter` on `<Board.Canvas />`) and the TASK-36 bound interaction primitives (`useBoundText`, `useBoundField`, `useBoundConfirmation`, `useGesture`, `resolveBoundTarget`), along with jsdom unit tests and a Playwright E2E page and test under `apps/demo/e2e/`.

## Changes

- [package.json](file:///Users/julianshen/prj/blanco/plugins/fab/package.json): Added `@blanco/theme` dependency, `react` peerDependency, and React devDependencies.
- [fab-data.ts](file:///Users/julianshen/prj/blanco/plugins/fab/src/fab-data.ts): Pure helpers for U-08 type constants (`PLAN`, `AREA`, `EQUIPMENT`, `OBSTACLE`, `PATH`, `PLACE_EQUIPMENT`), plan/equipment filtering, model unit & rotation formatting, `affectedByEnvelope` clearance/route analysis, `findSourceCounterpart` for comparing alternatives, and edit/placement availability checks.
- [scene-hooks.ts](file:///Users/julianshen/prj/blanco/plugins/fab/src/scene-hooks.ts): Reactive subscriptions to `editor.session` (`useScene`, `useStatus`).
- [styles.ts](file:///Users/julianshen/prj/blanco/plugins/fab/src/styles.ts): Shared control styles enforcing 44 px minimum touch targets and `:focus-visible` focus rings.
- [painters.ts](file:///Users/julianshen/prj/blanco/plugins/fab/src/painters.ts): PaintPort `ShapePainter` implementations (`paintPlan`, `paintArea`, `paintEquipment`, `paintObstacle`, `paintPath`) rendered directly on `<Board.Canvas />` without any React overlay, including dashed maintenance clearance envelopes and material route arrows.
- [inspector.tsx](file:///Users/julianshen/prj/blanco/plugins/fab/src/inspector.tsx): Shared `FabInspector` (`sidebar` and `sheet`) using `useBoundText` for `Asset`/`Plan`/`Name`, `useBoundField` for `Maintenance clearance` and `Plan version`, `useBoundConfirmation` for `Confirm clearance review` before placing equipment with affected envelopes/routes, `useGesture` for `Drag to shift X` with live-scene commit and lost-capture cleanup, `resolveBoundTarget` for `Compare with` plan selection, `Rotate 90°`, coordinate/rotation inputs with `Snap to 10 mm grid`, `Layers` toggles, `Find equipment`, site photo attachments (`props.photos` with retry), and location comments (`props.comments`).
- [index.ts](file:///Users/julianshen/prj/blanco/plugins/fab/src/index.ts): `createFabPlugin` and `fabPlugin` registering `fabShapes`, `createFabRules()`, `blanco.fab.placeEquipment`, all five PaintPort painters, and the `blanco.fab.details` panel (`sidebar` and `sheet`).
- [fab-ui.test.tsx](file:///Users/julianshen/prj/blanco/plugins/fab/src/fab-ui.test.tsx): Jsdom tests verifying PaintPort painter registration, rotating `EQ-L07` in Plan B to 90° with maintenance envelope/route review confirmation, Plan A retaining its original 0° placement, location comments, and Plan B equipment search.
- [fab.html](file:///Users/julianshen/prj/blanco/apps/demo/e2e/fab.html), [fab-page.tsx](file:///Users/julianshen/prj/blanco/apps/demo/e2e/fab-page.tsx), [fab.test.ts](file:///Users/julianshen/prj/blanco/apps/demo/e2e/fab.test.ts): Playwright E2E harness mounting `<Board.Canvas />`, `<Board.Inspector />`, and `<Board.Phone followSelection />` on the `Fab Layout Alternatives` fixture, verifying `Compare with` Plan A, rotating `EQ-L07` in Plan B with clearance confirmation, and dragging `EQ-L07` in Plan B while Plan A remains unchanged.

## Verification

- `npx prettier --check` on all touched files
- `npx vitest run plugins/fab/src`
- `npm run typecheck -w @blanco/plugin-fab`
- `npx eslint plugins/fab/src apps/demo/e2e/fab-page.tsx apps/demo/e2e/fab.test.ts --max-warnings 0`
- `npm run e2e -w @blanco/demo -- e2e/fab.test.ts`
- Screenshot evidence: `.claude/evidence/TASK-34-fab/fab-board.png`
