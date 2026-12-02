# TASK-114: selection style bar (R-28; G-13, guide p1, p5, p13)

R-28 (owner, 2026-12-02, `1c1c637`). Read `docs/specs/guide-backlog.md` row G-13 and the
conflicts table, `docs/design/design-system.md` (selection style bar), guide pages 1, 5 and 13
(`docs/design/guide/guide-p01.png`, `-p05.png`, `-p13.png`, text in `whiteboard-ui-guide.txt`).
Keep Blanco's palette (R-28): swatches are the measured sticky and accent colours, not the
guide's greens.

## Work

1. New `packages/react/src/selection-bar.tsx`: a small floating bar anchored above the current
   selection at screen size (it does not scale with zoom), flipping below when the selection is
   near the top edge, hidden while dragging (a drag preview never enters history, hard rule 6)
   and while editing text.
2. Entries, shown only when the selected objects support them (use the existing commands and
   field access; no new operations unless a command is missing, then stop and report):
   - Fill: a menu of named swatches (name plus colour, a check on the current one, "Mixed" when
     selected objects differ);
   - Type (Aa): text size where the object has one;
   - Align: the existing align and distribute commands for a multi-selection;
   - More: Duplicate, Move to frame (list of existing sections; the existing non-drag move path),
     Connect to… (the existing connector path if one exists; otherwise disabled with a reason),
     Lock, Delete.
     One choice is one transaction and one undo step across all selected objects (guide p13).
3. Keyboard (Q-04): the bar is reachable with a documented shortcut and Tab order after the
   selection; arrow keys move within it; Escape returns focus to the canvas selection. On a
   coarse pointer every entry is 44 × 44.
4. Mount it from the board so it works in every host; give `Board` a prop to turn it off. This
   adds a public `[draft]` prop to `@blanco/react`: approved; keep it free of Radix types and
   update `tools/types` expectations.
5. The phone uses the existing sheets; do not show the bar below 600 px.

Write: `packages/react/src/selection-bar.tsx`, `packages/react/src/selection-bar-*.ts`, the
`Board` prop wiring in `packages/react/src/board.tsx` (only the mount line and prop; Codex owns
the rest of that file in TASK-113: keep your edit to a few lines and say exactly which),
`packages/react/src/index.ts` exports if needed, `tools/types` expectations, new tests named
`selection-bar*.test.tsx` and `apps/demo/e2e/selection-bar.test.ts`. Do not touch
`board-chrome.tsx`, `chrome-styles.ts`, `panels.tsx` or `apps/demo/src`. Never check out,
restore or stash any file.

## Tests (cite R-28, G-13, hard rules 6 and 3, Q-02, Q-04)

- Selecting a sticky shows the bar above it; near the top edge it flips below; it is absent
  during a drag and while editing text.
- Fill on three selected stickies is one transaction and one undo restores each original fill;
  mixed fills show "Mixed".
- Move to frame moves the object into the chosen section without dragging.
- Two boards on one page have independent bars.
- Keyboard: reach the bar, move with arrows, Escape returns focus.
- Mutations: apply Fill as one transaction per object; show the bar during a drag. Each must
  fail a test.

`VITEST_MAX_WORKERS=3 npm run check` and all browser suites (disposable copy on other ports).
Screenshots at 1100 and 1440: one sticky selected with the Fill menu open, a multi-selection
with Align, and the flipped position near the top edge.

## Report

`docs/tasks/reports/TASK-114-opencode.md`, Prettier-formatted, with the file list and the exact
lines changed in `board.tsx`.
