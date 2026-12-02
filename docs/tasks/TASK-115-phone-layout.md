# TASK-115: phone layout from the guide (R-28; G-31, G-32, guide p8, p9)

R-28 (owner, 2026-12-02). Read `docs/specs/guide-backlog.md` rows G-31 and G-32 and the
conflicts table (K-03, K-05, K-07, K-10), `docs/design/design-system.md` Phone and Breakpoints,
guide pages 8 and 9 (`docs/design/guide/guide-p08.png`, `-p09.png`, text in
`whiteboard-ui-guide.txt`), and product p8 (`docs/design/Blanco_Product_and_UX_Specification_EN-p08.png`),
which governs where they differ. Keep Blanco's palette and fonts.

## Work

1. Phone (< 600 CSS px): header with the Board outline button (☰), board title (ellipsis) and
   Share (local boards: their existing primary); save state stays visible (a compact chip or
   dot plus short text, product p10); board actions reachable from the outline or a header
   overflow (keep every action reachable, K-03).
2. Bottom dock with four fixed entries: Select, Sticky, Comment (where available, else hidden
   and the others keep their positions), More. Fit as a floating button above the dock. Every
   target at least 44 × 44, labels visible, within the safe area.
3. More opens one labelled "More tools" sheet: tools (Text, Shape, Connector, Pen, Hand, Insert
   image, Section, plugin entries) and a View group (Grid: the current backdrop as Dots for now,
   a disabled "Lines" and "None" with the reason "Coming soon" only if the grid work has not
   landed — check `docs/specs/guide-backlog.md` G-06; Snap to grid likewise). Choosing Pen closes
   the sheet and shows a Done action to leave draw mode (guide p8).
4. Sticky flow (guide p8): tap Sticky, tap a location, type; an "Editing sticky" bar with Done
   sits above the keyboard; Done selects the edited note. Keep IME ownership of Enter and
   Escape and the existing draft behaviour (hard rule 7, K-05).
5. Selection on phone (G-32 part): a selection bar with Edit, Move to frame and More (Duplicate,
   Lock, Delete, Connect to…), using the existing commands and sheets. Two-finger pan and pinch
   always navigate.
6. Short landscape (height < 500): adapt so the dock and sheets stay usable (guide p9).

Write: `packages/react/src/phone-*.ts(x)`, `board-chrome.tsx` and `chrome-styles.ts` only for the
phone header, `apps/demo/src` for phone composition, `apps/demo/e2e` (assertions whose phone entry
point moved, new tests named `phone-layout-*.test.ts`), `.claude/feature-map.yaml`. Do not touch
`selection-bar.tsx` (OpenCode, TASK-114, desktop only) or `panels.tsx`. Never check out, restore
or stash any file.

## Tests (cite R-28, G-31, G-32, Q-02, Q-05, product p8, hard rule 7)

- At 320, 360, 390 and 430 portrait and 844 × 390 landscape: header and dock in one row each,
  every target ≥ 44 × 44, nothing overlaps the dock or the safe area.
- Dock positions stay fixed when Comment is unavailable.
- More tools sheet: choosing Pen closes it and shows Done; Done returns to Select.
- Sticky: tap Sticky, tap the canvas, type, Done selects the note; IME composition survives.
- Move to frame from the phone selection bar without dragging.
- Mutations: let the dock entries shift when Comment is hidden; drop Done from Pen mode. Each
  must fail.

`VITEST_MAX_WORKERS=3 npm run check` and all of `e2e`, `e2e:shared`, `e2e:offline` (disposable
copy on other ports). Screenshots at 390: navigate, editing a sticky with the keyboard area,
More tools sheet; 844 × 390 landscape. Physical devices not verified (on-screen keyboard and
safe areas in particular).

## Report

`docs/tasks/reports/TASK-115-codex.md`, Prettier-formatted, with the file list.
