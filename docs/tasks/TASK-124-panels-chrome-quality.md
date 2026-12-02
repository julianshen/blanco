# TASK-124: panels and chrome visual quality (design review 2026-12-02; R-28)

An independent design review compared Blanco with Miro and FigJam. The chrome layout is at their
level; panels, type weight and some controls are not. The owner kept the purple primary and Inter
plus Noto Sans TC, and decided on 2026-12-02 that the inspector auto-opens only for cards and
plugin objects (product p7 requires it for cards). Apply the fixes below; values are design
values, read them from `@blanco/theme` (add tokens in `docs/design/tokens.json` with
`source: proposed` and regenerate if a value is missing). Keep every accessible name and behaviour
unless listed. Record changed rules in `docs/design/design-system.md` and the inspector decision
as an amendment to R-28 in `docs/specs/revisions.md`.

## Split (coordinator)

Codex is wiring the colour picker into `panels.tsx` and `selection-bar.tsx` (TASK-123). Do
**TASK-124a now: items 1, 4 (phone dock and empty state parts only), 6, 7 and 8**, without
editing `panels.tsx`, `selection-bar.tsx` or any colour picker file. Items 2, 3, 5 and the
inspector part of 4 are **TASK-124b**, assigned after TASK-123 is committed. Report as
`TASK-124a-opencode.md`.

1. Type weight: most UI text 400; emphasis 500; 600 only for panel headings. `type.button` 600 →
   500; board name 16/500; `bodyStrong` 500; metadata 400 in `text.secondary`.
2. Inspector as a property panel: inputs on `surface.panel` with a 1 px `border.default`,
   `radius.md`, 36 px tall, values 14/400; labels sentence case 12/16 weight 500 in
   `text.secondary` (drop the uppercase `label` role in panels); Lock becomes an icon toggle in the
   panel header; textareas `resize: none`; 16 px padding all round; colour fields use the picker
   grid from TASK-123 if it has landed, otherwise leave them. Plugin panels (kanban first):
   checkbox with `accent-color` from `action.primary`, no browser fieldset frame, secondary
   buttons with radius, title not jammed against the top edge.
3. Inspector opening: auto-open for kanban cards and other plugin objects with fields; for core
   stickies, shapes, text and connectors show only the selection bar, which gains a "Details"
   icon button that opens the inspector. Phone keeps its existing sheet flow.
4. Purple only for the primary action, the selection and the active tool: checked colours use a
   check mark, not a tinted row; phone dock buttons have no borders; the empty-state primary stays
   filled, the others are quiet.
5. Selection bar: focus ring only on `:focus-visible`; Fill shown as a 20 px circle in the current
   colour; 32 px icon buttons in a 40 px bar with `radius.lg` and `shadow.float`; add Lock and
   Duplicate as icon buttons with tooltips; More keeps the rest.
6. Empty state: a borderless hint in `text.secondary` 14/400 with three horizontal chip buttons
   (icon plus label, `radius.pill`, 36 px tall), only "Add a sticky" filled.
7. Phone: More tools tiles on `surface.sunken` with no border, radius 12, 24 px icon over a 12 px
   label; dock cells borderless 44 px icon plus label, selected on `surface.primarySubtle`; Back as
   a chevron icon button; on phone the save state shows as a dot with an accessible name.
8. Secondary buttons: `border.default` outline or ghost; Close is an icon button everywhere.

Write: `docs/design/tokens.json` and generated theme, `docs/design/design-system.md`,
`docs/specs/revisions.md`, `packages/react/src` (panels, selection bar, empty board, phone toolbar
and sheet, chrome styles, `ui/`), `plugins/*/src` (UI only), new tests named
`quality-*.test.ts(x)`, existing assertions only where a name or role changed (list them). Do not
touch `packages/konva`, `packages/export`, `packages/rules` or the colour picker component (Codex,
TASK-123 and TASK-125). Never check out, restore or stash any file.

## Tests (cite R-28 and the design review)

- Computed font weights match item 1 on the header, inspector and outline.
- Selecting a sticky does not open the inspector; Details does; selecting a kanban card opens it.
- No focus ring after a mouse click on the selection bar; a ring after Tab.
- Phone tiles and dock have no border; targets stay 44 px.
- Mutations: auto-open the inspector for a sticky; show the ring on mouse focus. Each must fail.

`VITEST_MAX_WORKERS=3 npm run check` and all browser suites (disposable copy on other ports).
Screenshots: desktop board with a sticky selected (bar, no inspector), a kanban card with the
inspector, the empty board, phone More tools and dock.

## Report

`docs/tasks/reports/TASK-124-opencode.md`, Prettier-formatted, with the file list.
