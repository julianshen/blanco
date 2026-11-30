# TASK-85: section list and present mode (board.sections, E-06, Q-03, arch p9)

Arch p9: "Jump to a section or play through the list. Tap Next on a phone." and "Search index,
playback cursor and personal filters are projections." Q-03: "A keyboard-navigable object list by
section announces name, type, position summary and actions." The design `board.sections` asks for
one panel with sections as groups and objects inside them, and a present mode that steps through
sections in list order. An object list exists (More → Object list on phone); a section-grouped list
and present mode do not.

Write directories: `packages/editor/src/` (the playback cursor as view state, never a scene write),
`packages/react/src/`, `apps/demo/src/` to wire it, tests beside them, and a new
`apps/demo/e2e/sections.test.ts`. Also fix the TASK-84 polish item: on the desktop local board the
search popover's top edge sits below the Export and Import controls, which show through cut off
(`docs/tasks/reports/TASK-84-verify-coordinator.md`). OpenCode is in `tools/perf/`: stay out.
Never check out, restore or stash any file. Delete scratch copies when done.

Read: `docs/design/screens.md` `board.sections` and `board.search`; `docs/design/design-system.md`;
`docs/specs/product.md` E-06 and Q-03; arch p9 in `docs/source/text/` (search for
`===== PAGE 9 =====`); the existing object list in `packages/react/src/panels.tsx` and
`phone-toolbar.tsx`; `packages/react/src/board-search.tsx` (TASK-84: focusing an object and
restoring the view). CLAUDE.md hard rules 3, 5, 6, 12.

## Behaviour

- One panel: sections as groups in a stable order (by position, then id), objects inside them, and
  objects outside any section in their own group. Each row announces name, type, a position
  summary and its actions; the list is keyboard navigable (arrow keys, Enter to focus the object).
- "Jump to a section" from the list frames the section.
- Present mode: frames each section in list order with Next and Previous (keyboard arrows and
  visible buttons; a Next button on phone, 44 × 44), shows "Section n of m" and the section name,
  and Exit restores the earlier view. The cursor is per view and never written to the scene or
  history. A section deleted during presenting is skipped.
- Works on local and shared boards; no module-level state (hard rule 3).

## Tests

Unit tests for section grouping and order and the playback cursor. Demo Playwright on an example
board with sections, desktop and phone: the grouped list announces rows, Enter focuses an object,
jump frames a section, present steps forward and back and exits to the earlier view, nothing is
written to the scene; the search popover no longer overlaps the header tools; axe passes. One
mutation per guarantee. Runtime-verify with desktop and phone screenshots.

## Report

`docs/tasks/reports/TASK-85-codex.md`, Prettier-formatted, with `npm run check`, the demo suite
output, new strings and screenshot paths. State that physical devices are not verified.
