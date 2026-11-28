# TASK-35: PaintPort, how plugins paint (arch p10)

First apply the coordinator's declarations: `git apply docs/tasks/TASK-35-paintport.patch` (adds
`PaintItem`, `ShapePainter`, `Registry.registerPainter` and `Editor.painter` to
`packages/editor/src/contracts.ts`). Then implement them.

Write directories: `packages/editor/src/` (registry and editor; not `contracts.ts` beyond the patch),
`packages/konva/src/` (consume painters), `plugins/kanban/src/` and `plugins/org/src/` outside
`src/rules/` (migrate them to painters), and their e2e pages.

- Registry: `registerPainter` follows the same rules as the other registrations (manifest type,
  namespace, `CONFLICT`, cleanup safe twice, removed when the plugin unloads or fails).
- Konva: for each item, use `editor.painter(type)` when registered, else the core painters, else
  the placeholder. Map `PaintItem` to Konva shapes in the node's world transform; resolve colour and
  type tokens through `@blanco/theme` and fall back to `text.primary` and `body` for unknown tokens;
  images through the asset port as for `core.image`. A painter that throws draws the placeholder
  and is reported once (P-05: the failing object is identified, the rest stays editable).
- Kanban and org: replace their React board surfaces with painters, so their boards draw on the
  canvas like every other object (RV34-ORG-05).

Tests: registry rules; painter output mapped to Konva nodes with resolved tokens (unit, without a
canvas, through the existing portable paint layer); a throwing painter yields a placeholder and the
next object still draws; Playwright: a Kanban board and an org chart render on the canvas, with a
screenshot to `.claude/evidence/TASK-35/`.
