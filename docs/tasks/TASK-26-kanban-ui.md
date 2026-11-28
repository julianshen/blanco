# TASK-26: Kanban plugin UI (U-03)

Write directory: `plugins/kanban/src/` outside `src/rules/` (the rules are committed and must not
change). The plugin's `src/index.ts` exports a `PresentationPlugin` whose `activate` registers the
shapes and rules from `./rules` and whose `present` registers views and panels.

Read: `docs/specs/domains.md` U-03 (desktop and phone flows); `docs/design/screens.md` "Plugin
screens" and the Kanban mockup page (`docs/design/*p16*.png`); `packages/react/src/contracts.ts`
(`PresentationRegistry`, `ShapeViewProps`, `PanelProps`); `packages/konva` painters for how a
plugin draws when it has no React view; `CLAUDE.md` hard rules 6, 7, 12. Values from
`@blanco/theme`.

- Painting for board, column (header with title and WIP "n / limit", warning colour when over a
  soft limit, paired with a text label, never colour alone) and card (title, task id, assignee,
  deadline, tags) through the konva painter extension point; if none exists, report it as a
  contract problem (`PaintPort`, docs/specs/contracts.md) and use a registered React view instead.
- Desktop: dragging a card between or within columns previews an insertion line and commits one
  `blanco.kanban.move` on release (hard rule 6).
- Non-drag alternative (hard rule 12): a "Move to" panel action: choose a column, then first or last
  (the phone flow of U-03), available on desktop too.
- Inspector panel for a card: title and acceptance text (TASK-22 text pattern), assignee, deadline,
  tags, checklist items keyed by id.

Tests: jsdom for the panel and Move to; Playwright in a temporary demo route or test page under
`apps/demo/e2e/`: create a board with three columns, move a card by drag and by Move to, each one
transaction; WIP warning label appears over a soft limit. Screenshot to `.claude/evidence/TASK-26/`.
