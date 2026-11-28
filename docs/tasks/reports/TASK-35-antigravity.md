# TASK-35 PaintPort report

## Files

- `packages/editor/src/contracts.ts`: applied `docs/tasks/TASK-35-paintport.patch` (`PaintItem`, `ShapePainter`, `Registry.registerPainter`, `Editor.painter`).
- `packages/editor/src/registry.ts`: implemented `registerPainter` enforcing manifest `shapeTypes`, plugin namespace prefix, `CONFLICT` on duplicates, idempotent double cleanup, rollback on activation failure, and no-op stub in `collectRuleSet`.
- `packages/editor/src/create-editor.ts`: exposed `painter: (type) => registry.painters.get(type)` on `Editor`.
- `packages/editor/src/registry.test.ts`: added `TASK-35: registerPainter enforces manifest/namespace/CONFLICT, safe double cleanup, and rollback on failure`.
- `packages/konva/src/painters.ts`: added `paintItemToPaint` mapping `PaintItem` (`rect`, `ellipse`, `path`, `text`) to portable Konva-compatible `Paint` descriptions with `@blanco/theme` color/typography token resolution and fallbacks to `text.primary` / `body`.
- `packages/konva/src/stage.ts`: consumed `editor.painter(type)` before core painters/placeholders, mapped `image` items via `ensureAsset`, and caught throwing painters (drawing placeholder, reporting once per node via `options.onProblem`, and continuing to draw subsequent nodes).
- `packages/konva/src/painters.test.ts`: tested `paintItemToPaint` token resolution and fallbacks.
- `packages/konva/src/paintport.test.ts`: tested Konva stage integration with a throwing painter (placeholder + single report) followed by a healthy custom painter.
- `plugins/kanban/src/painters.ts`, `plugins/kanban/src/index.ts`: registered `paintKanbanBoard`, `paintKanbanColumn`, and `paintKanbanCard` painters via `registry.registerPainter` while keeping `KanbanBoardSurface` exported for existing host views.
- `plugins/org/src/painters.ts`, `plugins/org/src/index.ts`: registered `paintOrgDepartment`, `paintOrgPerson`, and `paintOrgPosition` painters via `registry.registerPainter` while keeping `OrgChartSurface` exported for existing tree views.
- `apps/demo/e2e/kanban-page.tsx`, `apps/demo/e2e/kanban.test.ts`, `apps/demo/e2e/org-page.tsx`, `apps/demo/e2e/org.test.ts`: added `?canvas=1` `Board.Canvas` mode and Playwright tests verifying Kanban and Org render on the Konva canvas through `PaintPort`; screenshots saved to `.claude/evidence/TASK-35/kanban-canvas.png` and `.claude/evidence/TASK-35/org-canvas.png`.

## Exports

- `paintItemToPaint` (`packages/konva/src/painters.ts`)
- `StageOptions.onProblem` (`packages/konva/src/stage.ts`)

## Commands

- `npx vitest run packages/editor/src packages/konva/src plugins/kanban/src plugins/org/src` — `23` test files, `130` tests passed.
- `npm run typecheck -w @blanco/editor`, `@blanco/konva`, `@blanco/plugin-kanban`, `@blanco/plugin-org` — all Exit 0.
- `npx eslint packages/editor/src packages/konva/src plugins/kanban/src plugins/org/src apps/demo/e2e/kanban-page.tsx apps/demo/e2e/kanban.test.ts apps/demo/e2e/org-page.tsx apps/demo/e2e/org.test.ts --max-warnings 0` — Exit 0.
- `npx prettier --check ...` on all modified/created files and this report — Exit 0.
- `npm run e2e -w @blanco/demo -- e2e/kanban.test.ts e2e/org.test.ts` — `12 passed` in Chromium (including both `TASK-35` canvas tests).

## Guesses

- `[draft]` Kept `KanbanBoardSurface` and `OrgChartSurface` exported and mounted by default on the existing E2E fixtures so all existing DOM/drag tests remain green, while `?canvas=1` mounts `Board.Canvas` to exercise the new `PaintPort` painters directly on Konva.

## Contract problems

- None.

## Not verified

- Image `PaintItem` rendering through a live custom plugin painter in Chromium (verified for `core.image` and unit-mapped in `packages/konva/src/stage.ts`).
