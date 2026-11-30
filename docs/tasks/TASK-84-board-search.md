# TASK-84: board search (board.search, product p4, E-06)

Product p4: "Search covers text, names, sections and object IDs. A result focuses the object. Back
restores the previous view." E-06 lists search among section features. The design has a
`board.search` section; nothing implements it yet. Every role may search (product Roles).

Write directories: `packages/editor/src/` (a pure search over the scene, if it belongs there),
`packages/react/src/` (the header entry and results UI, a `Board.*` part like the other chrome),
`apps/demo/src/` only to wire it, tests beside them, and `apps/demo/e2e/` for a new
`search.test.ts`. OpenCode is in `tools/perf/`: stay out. Never check out, restore or stash any
file. Delete scratch copies when done.

Read: `docs/design/screens.md` `board.search` and `board.header`; `docs/design/design-system.md`
(tokens from `@blanco/theme`, Copy table, phone patterns); `docs/specs/product.md` p4 and E-06;
`packages/react/src/board-chrome.tsx`, `phone-toolbar.tsx`, `phone-sheet.tsx` and `focus-targets.ts`
(how chrome, phone sheets and focusing an object already work); plugin `ShapeDefinition` text and
name fields (how a plugin's object exposes searchable text; unknown plugin data is never parsed,
hard rule 11). CLAUDE.md hard rules 2, 3, 4, 11, 12.

## Behaviour

- Header entry opens search (keyboard: a documented shortcut that does not clash with existing
  ones). Matches, case- and accent-insensitive, on text fields, object and section names, and
  object IDs; results show the object's name or text, its type and its section.
- Choosing a result moves the camera to the object, selects it and names its section; Back returns
  to the camera and selection from before the search. No results: "Nothing on this board matches."
- Results update as the scene changes (remote edits included) without stealing focus from the
  input (hard rule 7). Works on local and shared boards. No module-level state (hard rule 3).
- Phone: search opens as a sheet from the header; results are 44 × 44 targets; Back is a button.
  Accessible: the input is labelled, results are a listbox, the count is announced politely.

## Tests

Unit tests for the matching (text, names, sections, IDs, accents, unknown plugin data ignored).
Demo Playwright on an example board, desktop and phone: search a card's text, choose it, the
camera centres it and its section is named, Back restores the view; search by object ID; the
empty state; an edit to the scene updates the open results; axe passes. One mutation per guarantee.
Runtime-verify with desktop and phone screenshots.

## Report

`docs/tasks/reports/TASK-84-codex.md`, Prettier-formatted, with `npm run check`, the demo suite
output, the new strings and screenshot paths. State that physical devices are not verified.
