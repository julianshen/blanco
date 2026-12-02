# TASK-117: canvas grid Dots / Lines / None, Snap to grid, grid in export (R-28; G-06, G-07, G-08)

R-28 (owner, 2026-12-02). Read `docs/specs/guide-backlog.md` rows G-06, G-07, G-08 and conflicts
K-06 and K-10, `docs/design/design-system.md` Canvas grid, and guide page 4
(`docs/design/guide/guide-p04.png`, text in `whiteboard-ui-guide.txt`). Tokens from TASK-112:
`canvas.grid` spacing 16 canvas units, dot 1.5 px (`canvas.dot` colour), line 1 px
(`border.subtle`). Keep Blanco's palette.

## Work

1. Grid display (G-06): Dots (default), Lines, None. Drawn behind all content, anchored to the
   board origin, marks at fixed screen thickness; when the on-screen gap falls below 12 px double
   the displayed interval (at 50% zoom show every second point). Performance: draw it as one
   cheap layer (pattern or a single shape), not one node per mark; check the 10,000-object
   fixture still meets the existing perf budgets.
2. Snap to grid (G-07): a separate switch, off by default. When on, a placed or moved object's
   top-left snaps to 16-unit steps at every zoom; port attachment wins over snapping; pen strokes
   stay freehand. Apply the same rounding to the non-drag paths (inspector X/Y, nudge keys, Move
   to frame) so the alternatives match the drag (hard rule 12, K-10). One gesture is still one
   transaction; previews snap without entering history (hard rule 6).
3. Personal preference: grid display and snap are per person, never in the scene (they must not
   change the document, the wire or the export of other people's boards). Store them in the
   local `settings` store (`packages/local`) for local boards and in browser storage per board
   for shared ones; no server change. Two boards on one page keep separate settings (hard
   rule 3).
4. Controls: desktop, a View entry in the board actions menu (or the zoom group's menu) with the
   three choices and the Snap switch; phone, the existing View group in the More tools sheet
   (TASK-115 left "Coming soon" placeholders there: replace them; OpenCode is restyling that
   sheet in TASK-116, so change only the View group's behaviour and leave its styling).
5. Present and export (G-08): hide the grid in presentation mode and in PNG/SVG export by
   default; offer "Include grid" in the export options; restore the person's view after
   presenting.

Write: `packages/konva` (grid layer), `packages/editor` and `packages/geometry` (snapping, with
unit tests for every invariant), `packages/local` (settings), `packages/export` (Include grid),
`packages/react` (View controls; `phone-toolbar.tsx` only the View group's handlers),
`apps/demo/src`, new tests named `grid-*.test.ts(x)` and `apps/demo/e2e/grid-*.test.ts`. Do not
change `contracts-draft` or the wire. Never check out, restore or stash any file.

## Tests (cite R-28, G-06, G-07, G-08, hard rules 3, 6, 12)

- Geometry: snap rounding at several zooms; port attachment wins; pen points unchanged.
- Pan a note across the grid then zoom 100% → 50%: the note keeps its board coordinates and the
  grid thins (guide p4 check).
- Snap on: drag, inspector X/Y and nudge all land on 16-unit steps; one transaction each.
- Preference survives reload and is separate for two boards; it never appears in the saved file.
- Export without and with Include grid.
- Perf: the existing perf configuration still passes its budgets (run it, report numbers).
- Mutations: put the preference into the scene; snap the pen. Each must fail.

`VITEST_MAX_WORKERS=3 npm run check` and all browser suites (disposable copy on other ports).
Screenshots: Dots, Lines, None at 1100; 50% zoom with Lines; the View menu; phone View group.

## Report

`docs/tasks/reports/TASK-117-codex.md`, Prettier-formatted, with the file list and perf numbers.
