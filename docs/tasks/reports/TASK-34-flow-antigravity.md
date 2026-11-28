# TASK-34 U-05 Swimlane flowchart UI report

## Files

- `plugins/flow/package.json`: declared `@blanco/theme`, `react` peerDependency, and React/dom devDependencies matching `@blanco/plugin-kanban`.
- `plugins/flow/src/index.ts`: exported `createFlowPlugin`, `flowPlugin` (`PresentationPlugin`), `FlowChartSurface`, and `FlowStepInspector`; registered `flowShapes`, `createFlowRules()`, `blanco.flow.insertStep` and `blanco.flow.setLane` commands, shape views, and `blanco.flow.step-details` inspector/sheet panel.
- `plugins/flow/src/flow-data.ts`: pure helpers for lanes, steps (`activity`, `decision`, `end`), edges, condition labels, decision warnings (`Decision has unconnected branch`, `Decision branch label is missing`), and command inputs.
- `plugins/flow/src/scene-hooks.ts`: React `useSyncExternalStore` hooks (`useScene`, `useView`, `useStatus`).
- `plugins/flow/src/styles.ts`: accessible target sizes and `:focus-visible` ring styles.
- `plugins/flow/src/views.tsx`: shape views (`FlowLaneView`, `FlowStepView`) pairing shape/role badges with labels.
- `plugins/flow/src/inspector.tsx`: `FlowStepInspector` (shared by desktop sidebar and phone sheet) with `StepTextInput` keyed by `${step.id}:label` (preventing cross-node IME/stale writes), `Lane` selector executing `blanco.flow.setLane`, read-only `Responsible role`, decision branch counts/warnings, `Insert step on ...` (`blanco.flow.insertStep`), and non-drag `Connect branch` bound to the opened `capturedSourceId`.
- `plugins/flow/src/flow-surface.tsx`: `FlowChartSurface` rendering swimlanes, step cards, decision warnings, transitions list, lane drag preview (cleared on `Escape`, `onPointerCancel`, and `onLostPointerCapture`, committing `blanco.flow.setLane` on release), and `out →` port-to-step drag (`edge.put` on release).
- `plugins/flow/src/flow-ui.test.tsx`: jsdom unit tests covering `blanco.flow.setLane` role updates, `blanco.flow.insertStep` condition preservation, missing branch label warnings, and keyed text input isolation across selection changes.
- `apps/demo/e2e/flow.html`, `apps/demo/e2e/flow-page.tsx`, `apps/demo/e2e/flow.test.ts`: Playwright E2E page and test covering dragging `Review copy` across lanes, inspecting `Approved?` branches, and splitting the `Yes` branch with `blanco.flow.insertStep`; screenshot saved to `.claude/evidence/TASK-34-flow/flow-chart.png`.

## Exports

- `createFlowPlugin()`, `flowPlugin` (`plugins/flow/src/index.ts`)
- `FlowChartSurface` (`plugins/flow/src/flow-surface.tsx`)
- `FlowStepInspector` (`plugins/flow/src/inspector.tsx`)

## Commands

- `npx vitest run plugins/flow/src` — `3` test files, `28` tests passed (`namespace.test.ts`: 6, `rules.test.ts`: 21, `flow-ui.test.tsx`: 1).
- `npm run typecheck -w @blanco/plugin-flow` — Exit 0.
- `npx eslint plugins/flow/src apps/demo/e2e/flow-page.tsx apps/demo/e2e/flow.test.ts --max-warnings 0` — Exit 0.
- `npx prettier --check plugins/flow/src apps/demo/e2e/flow-page.tsx apps/demo/e2e/flow.test.ts apps/demo/e2e/flow.html docs/tasks/reports/TASK-34-flow-antigravity.md` — Exit 0.
- `npm run e2e -w @blanco/demo -- e2e/flow.test.ts` — `1 passed (1.2s)` in Chromium.

## Guesses

- `[draft]` `FlowChartSurface` renders swimlanes, step cards, and transitions using HTML/CSS grid layout (mirroring `KanbanBoardSurface`) while registering `FlowLaneView` and `FlowStepView` on `registry.registerView`.

## Contract problems

- None.

## Not verified

- Physical phone touch behavior and non-Chromium browsers.
