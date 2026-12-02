# TASK-109: single-row header, More menu and floating rail (R-27 A, product p7)

R-27 A (owner, 2026-12-02, `98eecf1`) and `docs/design/design-system.md` Shell, Components and
Elevation; `docs/design/screens.md` `board.header` lists where each action now lives. The design
canvas "Blanco UI direction" (Proposed desktop board) is the visual reference; spec mockup
product p7 (`docs/design/Blanco_Product_and_UX_Specification_EN-p07.png`) governs. Radix
wrappers and Lucide are in `packages/react/src/ui/` (TASK-107, `7845349`).

## Work

1. Desktop header (1024 px and up), one row, 48 px:
   - left: logo (links to "Your boards" where the demo has that link), product name, board title
     (rename in place as today), role chip (View only, Comment only) when it applies;
   - right: one save-state chip, avatar stack (up to four, then +n), Search and Comments as icon
     buttons with tooltips, a `More` (⋯) menu, and the filled Share button (local boards: the
     primary is whatever Share means there today, export only).
   - `More` holds, when available: Versions, Activity, Sections, Board links, Export PNG or SVG,
     Save editable file, Import .blanco, Split view. Each keeps its accessible name and its
     existing panel or dialog; only the entry point moves.
2. Status said once: "Syncing" replaces the pending chip's text instead of a second label;
   "Your access changed" becomes a one-time banner on the canvas with a dismiss action, not a
   header chip (screens.md `board.toolbar`, product p7, p10). Every state keeps a shape or icon
   plus text, not colour alone.
3. `Board.Header` gets slots for host actions and More entries so the demo composes them instead
   of placing siblings beside the header. This changes a public `[draft]` type of
   `@blanco/react`: approved for this task. Keep it free of Radix types, update `tools/types`
   expectations, and describe the new props in your report.
4. Floating tool rail: `shadow.float` with the `border.subtle` ring, `radius.lg`, vertically
   centred on the left. Bottom-left floating pill for Undo, Redo and zoom if they exist today;
   do not add new commands. Remove the old bordered bottom buttons once their actions live in
   More or the pill.
5. Phone (below 600 px) keeps its current header content but in one row where it fits; the phone
   tool bar and sheets are OpenCode's (TASK-110): do not edit `phone-*.tsx` or `panels.tsx`.

Write: `packages/react/src/board-chrome.tsx`, `board.tsx`, `chrome-styles.ts`,
`chrome-actions.ts`, `packages/react/src/ui/` if a wrapper needs a variant,
`apps/demo/src` (header composition, shared and local boards, `shared-*.tsx` entry points),
`apps/demo/e2e` (only assertions whose entry point moved, and new tests named
`header-*.test.ts`), `tools/types` expectations, `.claude/feature-map.yaml` if a feature's entry
point description changes. Never check out, restore or stash any file.

## Tests (cite R-27, product p7, Q-02, Q-04)

- Desktop 1100 and 1440: the header is one row (single line box height 48), every More entry
  opens its existing panel, keyboard reaches all header controls in visual order.
- Only one save-state element is rendered for each state in screens.md `board.header`.
- "Your access changed" shows once as a banner and can be dismissed.
- Two boards on one page keep separate More menus.
- Mutations: put Versions back beside the header; render "Syncing" next to the pending chip.
  Each must fail a test.

`VITEST_MAX_WORKERS=3 npm run check` and all four browser suites (`e2e`, `e2e:shared`,
`e2e:offline`; ports 4173 and 4174 are busy: disposable copy on other ports, say so). Run every
suite, not only the ones you touched. Screenshots: local board and shared board, desktop 1100
and 1440 with More open, and phone 390. Physical devices not verified.

## Report

`docs/tasks/reports/TASK-109-codex.md`, Prettier-formatted, with the new `Board.Header` props.
