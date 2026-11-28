# TASK-33: phone layout (below 600 px)

Write directories: `packages/react/src/` (not `contracts.ts`) and `apps/demo/` (Antigravity is fixing
TASK-30 there: keep to separate files where possible).

Read: `docs/specs/product.md` "Desktop and phone" (p7, p8) and Q-02, Q-05, Q-06; `docs/design/screens.md`
for every phone variant (bottom bar, sheets, select multiple, Move to, keyboard-open layout);
`docs/design/design-system.md` breakpoints, `size.target.min`, sheet motion, Copy table;
`docs/design/*p08*.png` and the plugin phone mockups; `CLAUDE.md` hard rules 7 and 12, and the
physical-device note.

- Below the phone breakpoint: header with save state, bottom bar (Select or Pan toggle, Sticky, Text,
  Insert, More) per the design system; the desktop rail and inspector are hidden.
- Select mode: drag empty space pans, tap selects, drag a selection moves, two fingers move the
  camera; Pan mode: one finger pans. The active mode is visible.
- Tap a selected object opens a bottom sheet with the inspector content (TASK-25 panels with
  `surface: "sheet"`). Swipe down collapses it; Back exits one level.
- "Select multiple" mode; tap source then target to connect (no drag needed, hard rule 12).
- Every touch target at least 44 × 44 CSS px (hard rule 12); hit tolerance uses
  `size.hitTolerance.touch`.
- Sheets with a text field keep the object name, field, caret and Done visible above the keyboard
  (use `visualViewport`); returning to a field restores its draft.

Tests: jsdom for sheet open, collapse and Back, and mode switching; Playwright with an iPhone-sized
viewport and touch emulation: pan, select, move, two-tap connect, sheet editing, and a check that
every interactive element is at least 44 × 44 px. Screenshot to `.claude/evidence/TASK-33/`.
State in the report that real devices, on-screen keyboards, safe areas and IME are **not verified**.
