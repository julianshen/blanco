# TASK-34 U-04 Software architecture diagram UI report

## Files

- `plugins/architecture/package.json`: declared `@blanco/theme`, `react` peerDependency, and React/dom devDependencies matching `@blanco/plugin-kanban`.
- `plugins/architecture/src/index.ts`: exported `createArchitecturePlugin`, `architecturePlugin` (`PresentationPlugin`), `ArchitectureBoardSurface`, and `ArchitectureNodeInspector`; registered `architectureShapes`, `createArchitectureRules()`, `blanco.architecture.connect` command, shape views, and `blanco.architecture.properties` inspector/sheet panel.
- `plugins/architecture/src/arch-data.ts`: pure helpers for architecture components, boundaries, directed links, incoming/outgoing edge queries, and command inputs.
- `plugins/architecture/src/scene-hooks.ts`: React `useSyncExternalStore` hooks (`useScene`, `useView`, `useStatus`).
- `plugins/architecture/src/styles.ts`: accessible target sizes and `:focus-visible` ring styles.
- `plugins/architecture/src/views.tsx`: shape views (`ArchComponentView`, `ArchBoundaryView`) pairing kind/icon labels with node names.
- `plugins/architecture/src/inspector.tsx`: `ArchitectureNodeInspector` (shared by desktop sidebar and phone sheet) providing service search, writable `Name`, `Icon`, `Boundary` move (preserving links), `Inputs` / `Outputs` inspection with inline event renaming, non-drag `Connect endpoints`, and `Delete component` listing affected dependencies with `Remove link` or `Leave unbound` dispositions.
- `plugins/architecture/src/arch-surface.tsx`: `ArchitectureBoardSurface` rendering boundaries, member/top-level components with `in`/`out`/`io` ports, directed dependencies list, boundary drag preview (`Escape` cancels, release commits one `node.place` transaction), and port-to-port drag (`blanco.architecture.connect` on release).
- `plugins/architecture/src/arch-ui.test.tsx`: jsdom unit tests covering boundary move and icon change preserving links, non-drag `Connect endpoints`, and `Delete component` dependency dispositions (`remove-edge` and `free-endpoint` -> `point`).
- `apps/demo/e2e/architecture.html`, `apps/demo/e2e/architecture-page.tsx`, `apps/demo/e2e/architecture.test.ts`: Playwright E2E page and test covering dragging `Image Worker` across boundaries with links preserved, renaming an event, and non-drag `Connect endpoints`; screenshot saved to `.claude/evidence/TASK-34-architecture/architecture-board.png`.

## Exports

- `createArchitecturePlugin()`, `architecturePlugin` (`plugins/architecture/src/index.ts`)
- `ArchitectureBoardSurface` (`plugins/architecture/src/arch-surface.tsx`)
- `ArchitectureNodeInspector` (`plugins/architecture/src/inspector.tsx`)

## Commands

- `npx vitest run plugins/architecture/src` — `2` test files, `26` tests passed (`rules.test.ts`: 25, `arch-ui.test.tsx`: 1).
- `npm run typecheck -w @blanco/plugin-architecture` — Exit 0.
- `npx eslint plugins/architecture/src apps/demo/e2e/architecture-page.tsx apps/demo/e2e/architecture.test.ts --max-warnings 0` — Exit 0.
- `npx prettier --check plugins/architecture/src apps/demo/e2e/architecture-page.tsx apps/demo/e2e/architecture.test.ts apps/demo/e2e/architecture.html docs/tasks/reports/TASK-34-architecture-antigravity.md` — Exit 0.
- `npm run e2e -w @blanco/demo -- e2e/architecture.test.ts` — `1 passed (1.6s)` in Chromium.

## Guesses

- `[draft]` `ArchitectureBoardSurface` renders boundaries, component cards, ports, and directed dependencies using HTML/CSS layout (mirroring `KanbanBoardSurface`) while registering `ArchComponentView` and `ArchBoundaryView` on `registry.registerView`.

## Contract problems

- None.

## Not verified

- SVG export of the architecture diagram and non-Chromium browsers.
