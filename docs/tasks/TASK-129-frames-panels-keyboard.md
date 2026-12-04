# TASK-129: Move to frame, panel collisions, keyboard on the canvas (bug round 1; G-19, Q-04, E-02)

Read `docs/tasks/BUG-ROUND-1.md` (the test rule) and the inspector decision in R-28 (owner,
2026-12-02: the inspector auto-opens only for cards and plugin objects; stickies, shapes, text
and connectors show the selection bar, which gets a "Details" button).

Repros (build `5245901`, 1440 × 900):
(a) add a section, use the outline's move action to put a sticky in it: the outline lists the
sticky inside, but on canvas it stays outside the section's bounds;
(b) select a sticky near the right edge: the selection bar's More sits under the inspector and
the inspector intercepts the click; the outline's and search's "Back" chips cover the toolbar and
the inspector header; the inspector reopens on every selection;
(c) search and the outline disable each other without explanation; clicking the outline button
again does not close it;
(d) canvas objects cannot be reached with Tab; Cmd/Ctrl+A selects the page's text instead of the
board's objects; Tab lands on an invisible element whose text is CSS; "?" opens Search instead of
a shortcut list; no shortcut help anywhere.

## Work

1. Move to frame places the object inside the frame's bounds on canvas (keeping its relative
   position if it already fits, otherwise at the first free spot inside) in the same transaction;
   outline and canvas always agree.
2. Floating chrome never overlaps: the selection bar avoids the inspector and every floating
   group; Back chips sit where they cover nothing. Inspector opening follows the R-28 decision;
   add the "Details" button to the selection bar.
3. Outline and search: the outline button toggles; opening one closes the other with focus
   handled; no silent disabling.
4. Keyboard: Tab reaches the canvas, then arrow keys (or Tab) move between objects in reading
   order with a visible focus ring on the object; Enter edits, Escape returns to the canvas;
   Cmd/Ctrl+A selects all board objects when the canvas has focus; the invisible CSS text element
   is not focusable or readable; "?" opens a shortcut sheet listing every shortcut, and tooltips
   show shortcuts.

Write: `packages/react` (panels, selection bar, outline, search, board chrome, canvas focus),
`packages/editor` if a command is missing (with unit tests), new tests named
`frames-panels-*.test.ts(x)`, `keyboard-canvas-*.test.ts(x)` and matching `apps/demo/e2e/` files.
Do not touch `packages/konva` handles or the text tool (TASK-127) or connectors (TASK-126) beyond
reading. Never check out, restore or stash any file.

## Tests (pointer and keyboard driven; cite G-19, Q-04, E-02)

- Move to frame from the outline and the selection bar: the object is inside the frame on canvas.
- Select a sticky at the right edge: every selection bar button is clickable (no interception).
- WCAG 2.2 AA 2.4.11 Focus Not Obscured (Minimum): Tab through every chrome control and canvas
  object with the inspector, outline and selection bar open; no focused element is fully covered
  by a floating panel (check the focused element's box against every floating group's box).
- Selecting a sticky does not open the inspector; Details does; a kanban card opens it.
- Keyboard only: Tab to canvas, arrow to the second object, Enter edits it, Escape, Cmd/Ctrl+A
  selects all, "?" opens the shortcut sheet and Escape closes it with focus restored.
- Each fails on `5245901` (say so). Mutations: skip the bounds placement; let the bar overlap the
  inspector. Each must fail.

`VITEST_MAX_WORKERS=3 npm run check` and all browser suites (disposable copy on other ports).
Screenshots: a sticky moved into a frame, the selection bar near the right edge, the shortcut
sheet.

## Report

`docs/tasks/reports/TASK-129-opencode.md`, Prettier-formatted, with the file list.
