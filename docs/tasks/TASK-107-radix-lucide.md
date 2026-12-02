# TASK-107: Radix primitives and Lucide icons in packages/react (R-27 B and D)

The owner approved (R-27, 2026-12-02, `98eecf1`): Radix primitives in `packages/react` for
menus, popovers, tooltips and dialogs, styled from `@blanco/theme`; Lucide icons
(`lucide-react`, ISC) at `icon.size` 20 and `icon.stroke` 1.75. The new tokens (`shadow.*`,
`radius.xl`, `action.ghostHover`, `icon.*`, `font.ui`) are in `packages/theme/src/tokens.ts`.
Read `docs/design/design-system.md` (Components, Elevation) first.

This task builds the primitives and moves the existing hand-built popups in `packages/react`
onto them. It does not rebuild the header layout (next task).

## Work

1. Add `@radix-ui/react-dropdown-menu`, `@radix-ui/react-popover`, `@radix-ui/react-tooltip`,
   `@radix-ui/react-dialog` and `lucide-react` to `packages/react/package.json` (exact current
   versions). Check `tools/eslint/policy.js` allows them for `packages/react`; if a policy change
   is needed, change the policy and its tests together and say why.
2. Small internal wrappers in `packages/react/src/ui/` (Menu, Popover, Tooltip, Dialog, IconButton,
   Button with variants primary, secondary, ghost, danger), every colour, radius, shadow and size
   from `@blanco/theme`, never a literal. Icon buttons: 32 × 32 on a fine pointer at 1024 px and
   up, 44 × 44 otherwise (hard rule 12, Q-02), each with an accessible name and a tooltip showing
   name and shortcut (product p7).
3. Hard rules: public types never mention Radix (export your own props types, hard rule 2 style);
   no module-level mutable state (rule 3: two boards on one page must not share open state or
   portals' focus); every subscription returns cleanup (rule 4). Portals mount inside the board's
   root container or a host-provided container, not blindly into `document.body`, so an embedding
   host keeps its styles; say what you chose and why.
4. Move the existing hand-built popups in `packages/react` onto the wrappers: the ones in
   `board-chrome.tsx`, `board-sections.tsx`, `board-search.tsx`, `phone-sheet.tsx` and
   `phone-toolbar.tsx` that act as menus, dialogs, popovers or tooltips. Keep their behaviour and
   accessible names. Replace their existing icon glyphs with Lucide where they have one. Leave
   `apps/demo` popups for the header task.

Write: `packages/react` (package.json, `src/ui/`, the files above, new tests named
`ui-*.test.tsx`), `tools/eslint/policy.js` and its tests only if step 1 needs it, `tools/types`
expectations if public exports change, the root lockfile. Never check out, restore or stash any
file. Do not touch `apps/demo` (OpenCode is changing its fonts in TASK-108).

## Tests (cite R-27, Q-02, Q-04)

- Menu: opens with Enter, Space and ArrowDown, arrows move, Esc closes and returns focus.
- Dialog: focus is trapped, Esc closes, focus returns to the trigger (Q-04).
- Tooltip: shows on hover and on keyboard focus with name and shortcut.
- Two boards on one page: opening a menu in one does not open or move focus in the other.
- Icon button size: 32 on fine pointer at 1024+, 44 on coarse pointer or below 1024.
- Mutations: drop the focus return; use one module-level open state; each must fail a test.

`VITEST_MAX_WORKERS=3 npm run check`, the default suite (other ports, say so) since moved popups
are exercised there. Desktop and phone screenshots of one moved menu and one moved dialog.
Physical devices not verified.

## Report

`docs/tasks/reports/TASK-107-codex.md`, Prettier-formatted, including bundle size added to the
demo build (before and after `vite build`).
