# TASK-116: visual polish cleanup after Round 2 (R-28; G-09, G-10)

Screenshots from TASK-110, TASK-113, TASK-114 and TASK-115 show inconsistencies against the
guide's control vocabulary (`docs/design/design-system.md` Components; guide p5,
`docs/design/guide/guide-p05.png`). Fix each, keeping every accessible name and behaviour.

1. Phone "More tools" sheet (`packages/react/src/phone-toolbar.tsx`): buttons mix a grey filled
   style and a white outlined style with no meaning. Use one secondary style for every tool
   entry, `surface.primarySubtle` plus an indicator only for the active one, and the guide's
   Unavailable state (lighter text and glyph, no fill, reason shown) for disabled entries such as
   "Coming soon". Tools use an icon plus label in a 2-column grid; View uses a segmented control
   for Dots / Lines / None and a switch row for Snap to grid.
2. Phone dock: "Sticky" uses a larger label than its neighbours; all dock labels use one type
   role. The sheet's "Back" button uses the ghost icon-button style with a Lucide ChevronLeft and
   the accessible name "Back".
3. Desktop: the disabled Redo (and any disabled tool button) shows a grey fill that reads as
   Pressed. Unavailable is no fill, lighter glyph, `aria-disabled`, reason in the tooltip.
4. Fill menu (`selection-bar.tsx`): the menu repeats the current colour name as a heading above
   the list ("Yellow" then "Yellow ✓"); drop the heading, keep the check, keep "Mixed" as a
   heading only when mixed.
5. Kanban plugin (`plugins/kanban/src/inspector.tsx`, `board-surface.tsx`): drop the "Card
   properties" heading that repeats the inspector card header; "Move to" and "List view" use the
   secondary button from `@blanco/react`'s exported button vocabulary if one is exported, else
   the theme tokens; the checklist item label is sentence case. Check the other seven plugins'
   inspectors for the same repeated heading and plain buttons and fix them the same way.
6. Inspector card fields: labels above inputs use the `label` role; the colour field shows named
   swatches like the Fill menu instead of a free-text "yellow" box, using the same command.

Write: `packages/react/src` (phone toolbar and sheet, chrome styles, `ui/`, `selection-bar.tsx`,
`panels.tsx`), `plugins/*/src` (inspector and board-surface UI only), tests named
`polish-*.test.tsx` and `apps/demo/e2e/polish-*.test.ts`, existing assertions only where a name
or role legitimately changed (list them). Do not touch `packages/konva`, `packages/export`,
`packages/local` or grid code (Codex builds the grid in TASK-117). Never check out, restore or
stash any file.

## Tests (cite R-28, G-10, Q-02)

- Disabled buttons have no background fill and expose `aria-disabled` and a reason.
- Every More tools entry uses the same class or computed style except the active one.
- The Fill menu has no heading unless the selection is mixed.
- No plugin inspector repeats the card header text as a heading.
- The colour field offers named swatches and one choice is one transaction.
- Mutations: give a disabled button the hover fill; restore the repeated Fill heading. Each must
  fail.

`VITEST_MAX_WORKERS=3 npm run check` and all browser suites (disposable copy on other ports).
Screenshots: phone More tools sheet at 390, desktop with disabled Redo, Fill menu, kanban
inspector at 1100. Physical devices not verified.

## Report

`docs/tasks/reports/TASK-116-opencode.md`, Prettier-formatted, with the file list.
