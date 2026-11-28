# TASK-34 U-01 Organization chart UI report

## Files

- `plugins/org/package.json`: declared `@blanco/theme`, `react` peerDependency, and React/dom devDependencies matching `@blanco/plugin-kanban`.
- `plugins/org/src/index.ts`: exported `createOrgPlugin`, `orgPlugin` (`PresentationPlugin`), `OrgChartSurface`, and `OrgPositionInspector`; registered shapes, rules, `blanco.org.reparent` command, shape views, and `blanco.org.position-details` inspector/sheet panel.
- `plugins/org/src/org-data.ts`: pure helpers for org positions, departments, people, direct reports, subtree traversal, cycle detection, and command inputs.
- `plugins/org/src/scene-hooks.ts`: React `useSyncExternalStore` hooks (`useScene`, `useView`, `useStatus`).
- `plugins/org/src/views.tsx`: shape views (`OrgDepartmentView`, `OrgPersonView`, `OrgPositionView`) pairing status/department/vacant indicators with text labels.
- `plugins/org/src/styles.ts`: accessible target sizes and `:focus-visible` ring styles.
- `plugins/org/src/inspector.tsx`: `OrgPositionInspector` (shared by desktop sidebar and phone sheet) editing writable `title`, `departmentId`, and `personId` (`Vacant` -> `null`), showing read-only `Reports to` and `Direct teams`, and providing the non-drag `Change manager` search flow with cross-department dual-manager confirmation and rule-violation alerts.
- `plugins/org/src/org-surface.tsx`: `OrgChartSurface` rendering the reporting tree with per-user collapse state (never stored in `Scene`), subtree drag preview (`Escape` cancels without committing), and single `blanco.org.reparent` commit on release.
- `plugins/org/src/org-ui.test.tsx`: jsdom unit tests covering writable field edits, per-user collapse, cycle rejection alerts, and cross-department confirmation.
- `apps/demo/e2e/org.html`, `apps/demo/e2e/org-page.tsx`, `apps/demo/e2e/org.test.ts`: Playwright E2E test page and tests for subtree drag preview, single-transaction reparent, `Escape` cancellation, and `Change manager` cross-department confirmation; screenshot saved to `.claude/evidence/TASK-34-org/org-chart.png`.

## Exports

- `createOrgPlugin()`, `orgPlugin` (`plugins/org/src/index.ts`)
- `OrgChartSurface` (`plugins/org/src/org-surface.tsx`)
- `OrgPositionInspector` (`plugins/org/src/inspector.tsx`)

## Commands

- `npx vitest run plugins/org/src` — `3` test files, `17` tests passed (`namespace.test.ts`: 5, `rules.test.ts`: 11, `org-ui.test.tsx`: 1).
- `npm run typecheck -w @blanco/plugin-org` — Exit 0.
- `npx eslint plugins/org/src apps/demo/e2e/org-page.tsx apps/demo/e2e/org.test.ts --max-warnings 0` — Exit 0.
- `npx prettier --check plugins/org/src apps/demo/e2e/org-page.tsx apps/demo/e2e/org.test.ts apps/demo/e2e/org.html` — Exit 0.
- `npm run e2e -w @blanco/demo -- e2e/org.test.ts` — `2 passed` in Chromium.

## Guesses

- `[draft]` `OrgChartSurface` renders the reporting tree using HTML buttons and CSS flex/grid layout (mirroring `KanbanBoardSurface`) while registering `OrgDepartmentView`, `OrgPersonView`, and `OrgPositionView` on `registry.registerView`.

## Contract problems

- None. `blanco.org.position` marks `managerId` as `"command-only"`, so initial fixture seeding in `apps/demo/e2e/org-page.tsx` adds positions with `managerId: null` and applies `blanco.org.reparent` in the same transaction.

## Not verified

- Physical phone devices and non-Chromium browsers.
