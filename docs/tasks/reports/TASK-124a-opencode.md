# TASK-124a panels and chrome visual quality

R-28 and the 2026-12-02 design review, split items 1, 4 (phone dock and empty state only), 6, 7 and 8. Inspector work (items 2, 3 and the inspector part of 4), the Details button, selection-bar
changes and the colour picker stay with TASK-124b/Codex. No panels, selection-bar or colour-picker
file was edited.

## Work

- **Type (item 1).** `type.button`, `type.bodyStrong` and `type.label` are 500, `type.heading` is
  600, and `type.title` stays 600 for panel headings. Added `type.boardName` at 16/500 and use it
  in the floating board identity. `type.metadata` remains 12/400 and the footer already uses
  `text.secondary`. Added `target.chip` 36 and `icon.sizeLarge` 24. Regenerated
  `packages/theme/src/tokens.ts` from `docs/design/tokens.json`.
- **Empty state (items 4, 6).** Replaced the bordered card with a borderless
  `text.secondary` 14/400 hint and three horizontal chip buttons with icons. Chips use
  `radius.pill` and are 36 px tall. Only “Add a sticky” is filled; “Add object” and “Choose
  example” are ghost choices. The existing add/choose behaviour and names are unchanged.
- **Phone (items 4, 7).** More-tools tiles are borderless `surface.sunken` tiles with
  `radius.lg`, a 24 px icon over a 12 px label. The Insert image action uses the same tile
  treatment. Dock cells are borderless 44 px targets and the active cell uses
  `surface.primarySubtle`. The phone save state is now a coloured dot; its “Save state” accessible
  name and label text remain in the DOM. Back was already a chevron icon button.
- **Secondary buttons and Close (item 8).** Secondary buttons use `border.default` instead of
  `border.strong`. Search and Drafts close with ghost icon buttons carrying a Lucide X while keeping
  their existing accessible names. Board outline already used the icon Close from TASK-122.
- **Kanban UI.** The board title uses the 600 heading weight, and the secondary Move to treatment
  uses `border.default`. The checklist group and its label were added in TASK-122 and keep their
  roles.

## Tests

New `quality-*` tests:

- `packages/react/src/quality-type.test.ts`: the 400/500/600 weights, board name 16/500 and the
  36 px chip / 24 px large-icon tokens.
- `packages/react/src/quality-empty.test.tsx`: hint copy, three named chips, primary only on
  “Add a sticky”, and Choose example still calls the host.
- `packages/react/src/quality-phone.test.tsx`: phone dock/tile classes, borderless tile/dock CSS,
  icon-plus-label tiles, and the “Save state” accessible name.

No existing assertion changed for this slice. The two mutations in the task (auto-open the
inspector for a sticky; show the selection-bar focus ring on mouse focus) target TASK-124b code and
were not run here.

## Verification

`VITEST_MAX_WORKERS=3 npm run check` passed: formatting, ESLint with zero warnings, all workspace
type checks, and 148 test files / 1,471 tests.

Browser suites ran in the disposable copy at
`/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/opencode/blanco-task124a` on ports 4473 and 4474:

- `e2e`: 246 passed
- `e2e:shared`: 31 passed
- `e2e:offline`: 4 passed

Screenshots in `/tmp/blanco-task124a-evidence/`:

- `empty-board-1100.png` — borderless hint with the three chips
- `phone-more-390.png` — phone More tools tiles, borderless dock and save dot
- `outline-1440.png` — board name weight, outline heading and icon Close

Physical-device touch, safe-area and IME behaviour was not verified; the browser runs above are
Chromium desktop and phone-viewport checks only.

## File list

New:

- `packages/react/src/quality-type.test.ts`
- `packages/react/src/quality-empty.test.tsx`
- `packages/react/src/quality-phone.test.tsx`
- `docs/tasks/reports/TASK-124a-opencode.md`

Modified:

- `docs/design/tokens.json`
- `docs/design/design-system.md`
- `packages/theme/src/tokens.ts`
- `packages/react/src/chrome-styles.ts`
- `packages/react/src/empty-board.tsx`
- `packages/react/src/phone-styles.ts`
- `packages/react/src/sections-styles.ts`
- `packages/react/src/board-search.tsx`
- `packages/react/src/drafts.tsx`
- `packages/react/src/ui/styles.ts`
- `plugins/kanban/src/styles.ts`
- `plugins/kanban/src/views.tsx`

No commit was made.
