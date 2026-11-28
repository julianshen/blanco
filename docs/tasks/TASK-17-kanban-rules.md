# TASK-17: Kanban domain rules (U-03), pure part

Write directories: `plugins/kanban/src/rules/` (all of the plugin's trusted rules) and one change
in `packages/rules/src/pipeline.ts` described below. No UI in this task.

Read: `docs/specs/domains.md` U-03; `docs/specs/acceptance.md` U-03 and A-04; `docs/specs/revisions.md`
R-10, R-11, R-24; `contracts-draft/src/domains.ts` (`blanco.kanban.move` input and `OrderAnchor`)
and `contracts-draft/examples/kanban.manifest.json` and `scene.json` (the TR-46 board);
`packages/rules/src/contracts.ts` (note the new `FieldIssue.severity`); `packages/rules/src/core/`
for how a plugin's shapes and rules look; `CLAUDE.md` hard rules 5, 10, 11. Files under
`src/rules` may import only `@blanco/model`, `@blanco/geometry` and `@blanco/rules` (they run on
the server).

## Pipeline change (`packages/rules/src/pipeline.ts`)

`validateFinal` issues with `severity: "warning"` do not reject; they are appended to the
output `warnings`. Others reject as now. Add a test in `packages/rules`.

## Shapes (`v: 1`)

- `blanco.kanban.board`: container; text field `title`.
- `blanco.kanban.column`: parent is a board; text field `title`; prop `wipLimit: number | null`
  (writable).
- `blanco.kanban.card`: parent is a column; text fields `title` and `acceptance`; props `taskId`,
  `assignee` (`Id | null`), `deadline` (ISO date string or null), `tags: string[]`, `checklist:
{ [itemId]: { text, done, order } }` keyed by stable item id, never an array (hard rule 5).
  Match the field names used in `contracts-draft/examples/scene.json` where it has them.
- Geometry: rectangles; card ports none; `fieldAccess` all writable `[draft]`.

## Rules: `createKanbanRules({ hardWip: boolean })`

The host passes the same option to the client and to the server (product p16 "A host can make it
a hard limit"). `pluginId: "blanco.kanban"`.

- `blanco.kanban.move` expands to one `node.place` of the card into the column, with the order key
  from `keyBetween` for the anchor, and `between` naming the neighbours (R-11). Unknown card or
  column: `NOT_FOUND`. A card moved to its own position is a no-op plan.
- `validateFinal`:
  - every card's parent is a column, every column's parent is a board (U-03 "exactly one column");
  - a column with more cards than `wipLimit`: a `warning` when `hardWip` is false, an error
    when true. This applies to raw `node.place` as well as the command (hard rule 10).
  - only columns that the transaction affected are checked for WIP (a pre-existing overfull
    column does not block unrelated edits) `[draft]`.
- `onTargetRemoved`: `free-endpoint`.

Export `kanbanShapes`, `createKanbanRules` and `KANBAN_MANIFEST` (equal to the example manifest)
from `src/rules/index.ts`.

## Tests (in `src/rules/`)

- U-03: a raw `node.place` into a full column is rejected with `hardWip` and passes with a warning
  without it; the same through `blanco.kanban.move`.
- U-03: two concurrent moves of one card applied in either order leave it in exactly one column.
- A raw `node.place` of a card onto a board or the root is rejected.
- Moving within a column with each anchor kind produces keys that sort as asked.
- The TR-46 scene from `scene.json` (copy what you need) passes `validateFinal` and a move of TR-46
  to the review column gives the expected parent and order.
- hard rule 11: unknown props on a card survive a move.
