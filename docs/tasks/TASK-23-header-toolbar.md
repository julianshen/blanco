# TASK-23: header, toolbar and shortcuts (desktop) in `packages/react`

Write directories: `packages/react/src/` (not `contracts.ts`) and `apps/demo/` (replace the
temporary toolbar with `Board.Toolbar` and a header).

Read: `docs/design/screens.md` sections `board.header`, `board.toolbar`, `collab.sync-status`,
"Personal undo feedback" and "State coverage"; `docs/design/design-system.md` (tool rail, header,
Copy table, focus, target sizes); `docs/specs/product.md` "Editing" (desktop shortcuts), "Desktop
and phone", save-state wording (p10) and "Embedding" (remappable shortcuts, menus show the active
shortcut); `CLAUDE.md` hard rules 8 and 12; `packages/editor/src/contracts.ts`
(`availability`, `subscribeAvailability`). Values come from `@blanco/theme` only (R-14). Phone
layout is a later task.

## Build

- `Board.Header`: mode (local), board title, save state with the exact wording of the Copy table
  and product p10, driven by `session.status()`; "Saved" only when durable, "This tab only" when
  `tabOnly` (hard rule 8).
- `Board.Toolbar`: the tool rail from `board.toolbar` (select, pan, text, sticky, shapes,
  connector as far as commands exist; undo and redo). Each button shows its name and active
  shortcut on hover and on keyboard focus; disabled buttons expose the availability reason
  (accessible description and tooltip). Refresh through `subscribeAvailability`.
- Shortcuts: `V`, `H`, `T`, `N`, `Esc`, `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z` (product p5), remappable
  through `BoardProviderProps.shortcuts`; ignored while focus is in a text field or IME
  composition (system text shortcuts win); every shortcut has a button (hard rule 12 spirit).
  Listeners are per provider, attached to the board's root element, not `window` (hard rule 3).
- Undo feedback per `Personal undo feedback` (noop and partial outcomes explained).

## Tests

- jsdom: shortcut remapping; shortcuts ignored inside a textarea and during composition; disabled
  undo shows its reason; save-state text for each `SessionStatus`; two providers on one page do not
  receive each other's shortcuts.
- Playwright: keyboard-only flow (Tab to a tool, Enter, create a sticky, Ctrl+Z undoes it, Ctrl+Shift+Z
  redoes it); accessibility tree has names for every tool; screenshot to `.claude/evidence/TASK-23/`.
