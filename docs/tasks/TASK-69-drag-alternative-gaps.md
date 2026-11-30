# TASK-69: close the drag-alternative gaps found in TASK-67 (hard rule 12, Q-02, Q-06)

Write directories: `packages/editor/src/` (commands only, not `contracts.ts` unless a declaration is
missing: then stop and report), `packages/react/src/`, `plugins/kanban/src/`, `plugins/table/src/`,
and `apps/demo/e2e/drag-alternatives.test.ts` (turn each finding's reproduction into a passing
test). Never check out, restore or stash any file. OpenCode is editing `apps/server` and
`contracts-draft`.

Read: `docs/tasks/reports/TASK-67-codex.md` (inventory and TASK67-01 to 08); CLAUDE.md hard rules 5,
6, 7, 12; `docs/design/design-system.md` (Copy table, rules for new copy, phone sheet, 44 px).

## Rulings

- **01:** pose fields commit together: editing X, Y, W, H or rotation stages the values and one
  "Apply" (and Enter) submits one `node.place`; leaving the panel without applying discards.
  Single-field blur no longer writes.
- **02:** in phone connection mode a tap on empty canvas places a free endpoint; feedback copy says
  so.
- **03:** Camera gains Zoom in and Zoom out (and keyboard `+`/`-` on desktop), 44 px targets, each a
  camera change only (no document write).
- **04:** Kanban "Move to" offers a position list by card (Before {card}, Last) using the same
  stable before-card id as the drag; one transaction.
- **05:** the desktop Connector tool keeps a Table field's port id when a click lands on a painted
  field port (stable id, hard rule 5), matching the drag.
- **06:** phone "Move by" for a selection with X and Y offsets, one transaction for the whole
  selection.
- **07:** fix Done leaving a Kanban card unable to reopen its phone actions; regression first.
- **08:** an edge's inspector offers endpoint reattachment (choose object and port, or free point)
  without dragging, one transaction.

Each change: test first, one transaction per gesture equivalent, 44 × 44 phone targets, accessible
names starting with visible text, new strings listed.

## Report

`docs/tasks/reports/TASK-69-codex.md`, Prettier-formatted, with scoped done-check output including
the full `drag-alternatives.test.ts` passing.
