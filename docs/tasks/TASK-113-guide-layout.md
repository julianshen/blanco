# TASK-113: guide workspace layout, dock, zoom and control states (R-28; G-01, G-03, G-04, G-09, G-10)

R-28 (owner, 2026-12-02, `1c1c637`) adopts the Whiteboard UI Design Guide's layout with Blanco's
palette and fonts. Read `docs/specs/guide-backlog.md` rows G-01, G-03, G-04, G-09, G-10 and the
conflicts table, `docs/design/design-system.md` (rewritten in TASK-112), and the guide pages
1, 5 and 7 (`docs/design/guide/guide-p01.png`, `-p05.png`, `-p07.png`, text in
`whiteboard-ui-guide.txt`). Desktop and tablet only; the phone layout is a later task.

## Work

1. Desktop (≥ 1024): remove the full-width header. Floating groups over the canvas, each with a
   thin border and soft shadow (`shadow.float`, `border.subtle`, `radius.lg` for panels,
   `radius.md` for controls):
   - top-left board pill: Board outline button (opens the existing Sections and object tree
     for now; G-02 replaces it later), board name (rename in place as today), save state, and
     the role chip when it applies; a board-actions menu for the existing More entries
     (Versions, Activity, Board links, Export, Save editable file, Import, Split view, Sections);
   - top-right: avatar stack and Share (local boards: their existing primary), Search and
     Comments icon buttons;
   - bottom-centre creation dock in this fixed order: Select, Sticky, Text, Shape, Pen,
     Connector, Comment, More; Hand and the less frequent and plugin tools (including Insert
     image and Section) live in More. Hide entries the adapter or role does not allow, as today;
   - bottom-left Undo and Redo; bottom-right zoom group: −, current %, +, and a Fit menu with
     Fit board and Fit selection (G-03; Fit selection disabled with no selection).
     Keep the right inspector card (TASK-110) and keep the selected object and Fit clear of
     panels.
2. Tablet (600–1023): the same groups; the avatar stack collapses to a People button that lists
   members; one panel at a time; 44 px controls.
3. Control vocabulary (G-09, G-10, guide p5): tool buttons are a 20 px glyph in a 40 × 40 target
   (`target.desktop`), 44 on touch; states Default, Hover, Pressed (while pointer down), Selected
   (active tool, `surface.primarySubtle` plus an indicator), Keyboard focus (theme focus ring,
   can coexist with Selected), Unavailable (with its reason in the tooltip); tooltips show name
   and shortcut ("Sticky note (N)"); primary and secondary buttons 40 px tall with 12 px padding;
   menu rows 40 px. Spacing in 4 px steps: 8 between related controls, 16 inside panels, 24
   between groups. Type roles from the theme (`title`, `button`, `metadata`).
4. Fix in passing (seen in TASK-110 evidence): the inspector card header has no padding; a
   plugin panel repeats a heading under the card header; checkbox labels inherit the uppercase
   label style; plain bordered "List view" and "Move to" buttons should use the button
   vocabulary; a floating "+" overlaps board content on the left (the old rail's Insert). Only
   in files this task owns; list any that need plugin files.

Write: `packages/react/src` (`board-chrome.tsx`, `board.tsx`, `chrome-styles.ts`,
`chrome-actions.ts`, `ui/`, `panels.tsx` for the card header only), `apps/demo/src`,
`apps/demo/e2e` (only assertions whose entry point moved, and new tests named
`layout-*.test.ts`), `tools/types` and `tools/perf` selectors if affected, `.claude/feature-map.yaml`.
Do not create a selection toolbar (OpenCode builds it in TASK-114 in
`packages/react/src/selection-bar.tsx`); leave a slot or nothing for it. Never check out,
restore or stash any file.

## Tests (cite R-28, G-01, G-03, G-04, G-10, Q-02, Q-04)

- 1100 and 1440: no element spans the top edge; the four groups are where specified and do not
  overlap each other, the inspector or a selected object at the default view.
- Dock order is fixed; Hand is in More; each tool's tooltip shows its name and shortcut on hover
  and focus; Selected and Keyboard focus can coexist; Unavailable shows its reason.
- Fit board and Fit selection change the camera; Fit selection is disabled with nothing
  selected; focus returns to the trigger.
- Tablet 800: People button lists members; opening a second panel closes the first.
- Every board-actions entry opens its existing surface.
- Mutations: reorder Sticky after Text; let two tablet panels open at once. Each must fail.

`VITEST_MAX_WORKERS=3 npm run check` and all of `e2e`, `e2e:shared`, `e2e:offline` (ports 4173
and 4174 are busy: disposable copy on other ports, say so). Screenshots: local and shared
boards at 1100 and 1440 (one with the board-actions menu open, one with a selection and the
inspector), tablet 800. Physical devices not verified.

## Report

`docs/tasks/reports/TASK-113-codex.md`, Prettier-formatted, with the file list.
