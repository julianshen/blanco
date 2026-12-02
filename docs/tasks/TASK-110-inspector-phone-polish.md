# TASK-110: inspector as a floating card, phone tool bar and sheets (R-27, product p7, p8)

R-27 (owner, 2026-12-02, `98eecf1`), `docs/design/design-system.md` Shell, Phone, Components and
Elevation. Visual reference: the design canvas "Blanco UI direction" (Proposed desktop board's
inspector, Proposed phone board). Spec mockups product p7 and p8 govern
(`docs/design/Blanco_Product_and_UX_Specification_EN-p07.png`, `-p08.png`). Radix wrappers and
Lucide are in `packages/react/src/ui/` (TASK-107).

## Work

1. Desktop inspector (`packages/react/src/panels.tsx` and the connection inspector): a floating
   card (`shadow.float` plus `border.subtle` ring, `radius.lg`, 320 px, inset from the right
   edge and below the header), shown only while something is selected or a panel is open
   (product p7). Header row: object name (and ID where the object has one) with a close icon
   button. Field order follows p7: meaningful fields first (plugin fields, text, colour, status),
   then Lock, then a collapsed "Position and size" disclosure holding X, Y, W, H, Rotation and
   Apply. Labels use the `label` type style (uppercase 11 / 600). Inputs: sunken fill, subtle
   ring, focus ring from the theme. Keep every accessible name and the bound-field and IME
   behaviour (hard rule 7) unchanged.
2. Phone tool bar (`phone-toolbar.tsx`): a floating bar with `radius.xl`, `shadow.float`, inset
   from the edges and above the bottom safe area; each entry icon plus visible label, 44 px
   minimum (Q-02); the active mode shows icon, label and the primary-subtle fill.
3. Phone sheets (`phone-sheet.tsx`): `radius.xl` top corners, `shadow.overlay`, grab handle; the
   same field order as the desktop inspector; Done stays reachable with the keyboard open and
   large text (Q-05, product p8).

Write: `packages/react/src/panels.tsx`, `connection-inspector.tsx`, `phone-toolbar.tsx`,
`phone-sheet.tsx`, `phone-styles.ts`, plugin inspector components in `plugins/*/src` only for
field order and styling, new tests named `inspector-*.test.tsx` and
`apps/demo/e2e/inspector-*.test.ts`, and existing e2e assertions only where position and size
fields moved into the disclosure. Do not touch `board-chrome.tsx`, `board.tsx`,
`chrome-styles.ts` or `apps/demo/src` (Codex rebuilds the header in TASK-109). Never check out,
restore or stash any file.

## Tests (cite R-27, product p7, p8, Q-02, Q-05, hard rule 7)

- The inspector is absent with no selection and present with one; the close button clears it.
- "Position and size" is collapsed by default, opens with Enter and Space, and its fields still
  commit as today.
- Phone tool bar entries are at least 44 × 44 with visible labels; Done is visible at 360 × 640
  with the sheet at full height and 200% text size.
- An IME composition in an inspector field survives a remote update (existing behaviour kept).
- Mutations: show the inspector with no selection; drop the visible labels on phone. Each must
  fail a test.

`VITEST_MAX_WORKERS=3 npm run check` and all browser suites (disposable copy on other ports).
Screenshots: desktop inspector for a sticky note and a plugin object, phone sheet and tool bar
at 390 and 360. Physical devices not verified.

## Report

`docs/tasks/reports/TASK-110-opencode.md`, Prettier-formatted.
