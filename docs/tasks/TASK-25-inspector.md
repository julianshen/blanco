# TASK-25: `Board.Inspector` and `Board.ObjectList` (desktop) in `packages/react`

Write directory: `packages/react/src/` only (not `contracts.ts`; Codex is in `apps/demo` and
`packages/export`, so do not touch them; the demo will mount these later).

Read: `docs/design/screens.md` `board.inspector`, `board.sections`, "State coverage";
`docs/design/design-system.md` (inspector width, fields, Copy table, focus); `docs/specs/product.md`
E-02 (locked objects can be inspected and unlocked), Q-03 (keyboard-navigable object list by
section, readable content views) and "Plugin contract" P-04/P-05 (forms, named placeholder for a
missing plugin); `packages/react/src/contracts.ts` (`PanelProps`, `PresentationRegistry`,
`BoardComponents`); `CLAUDE.md` hard rules 7 and 12. Values from `@blanco/theme` only.

## Build

- `Board.Inspector`: for the selection, the fields its shapes mark writable, edited through the
  core field commands (`core.field.set`), with text fields using the TASK-22 text input pattern
  (key by object id and field, hard rule 7). Pose (x, y, w, h, rotation) as number inputs: the
  non-drag alternative to moving and resizing (hard rule 12). Lock and unlock (E-02). A node of an
  unknown type shows the named placeholder and its raw data read-only (P-05). Plugin panels
  registered through `PresentationRegistry.registerPanel` replace the default form when
  `appliesTo` matches (implement the registry if it is missing, returning cleanups, hard rule 4).
  Read-only views show values without inputs.
- `Board.ObjectList`: sections, then objects in paint order, keyboard navigable (arrow keys,
  Enter selects, focus visible), each with its accessible name from the shape (Q-03).

## Tests (jsdom)

- Editing x in the inspector submits one `node.place`; invalid input is not submitted and shows
  the field error.
- A text field's input keeps its DOM node across a remote change to the node.
- Unknown type shows the placeholder with the type name and no inputs.
- A registered plugin panel replaces the form; its cleanup removes it.
- Object list: arrow keys move focus, Enter selects, names come from `accessibleName`.
- Viewer sees no inputs.

## Review ruling (after verification)

From `reports/TASK-25-verify-codex.md`. Fix RV25-01 to RV25-03 and RV25-06 to RV25-16, each
reproduction first as a failing test. RV25-04 is fixed in the model by TASK-27 (inherited
locks, R-24); the inspector shows a node with a locked ancestor as read-only and, once TASK-27
lands, writes pose only through `core.node.setPose`, never raw ops. Show submit and settlement
problems next to the field (RV25-03, RV25-14). Sort siblings with `compareOrder` (RV25-09) and
track list focus by object id, never index (RV25-10, hard rule 5). Run every presentation cleanup
even if one throws (RV25-11, hard rule 4). Call `present` only after a plugin activated
successfully (RV25-16).
