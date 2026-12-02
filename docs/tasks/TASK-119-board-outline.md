# TASK-119: Board outline and Move to frame (R-28; G-02, G-19; guide p1, p6, p7, p9)

R-28 (owner, 2026-12-02). Read `docs/specs/guide-backlog.md` rows G-02 and G-19 and the
conflicts table (K-03, K-10, K-12), `docs/design/design-system.md`, guide pages 1, 6, 7 and 9
(`docs/design/guide/`), and the existing Sections and object tree (`section-list.tsx`,
`board-sections.tsx`). Q-03 (readable content views) and Q-04 (focus) govern.

## Work

1. Board outline (G-02): the board pill's outline button opens a panel (desktop: left side panel
   at screen size; phone: a sheet) listing frames (sections) by name with their objects nested,
   in reading order; each entry announces object type, name and frame. Selecting a frame jumps the
   camera to it; selecting an object selects it and keeps it in view; overlapping items can be
   selected from the list (guide p9). Search lives at the top of the outline. Keep the existing
   object list and content view behaviour (Q-03) and keyboard navigation; the Sections panel and
   its Present action move into the outline (Present stays reachable).
2. Move to frame (G-19): a non-drag command for existing frames, from the outline (a row action)
   and from the selection bar and phone selection bar (they already list sections: point them at
   this one command). The result is one transaction and one undo step; a frame move carries its
   contents once; containment shows in the outline immediately.
3. Tablet keeps one panel at a time (TASK-113's panel switching).

Write: `packages/react/src` (outline panel, section list, board pill trigger, selection bars'
Move to frame wiring), `packages/editor/src` only if the move command needs a change (with unit
tests), `apps/demo/src`, existing e2e assertions whose Sections entry moved, new tests named
`outline-*.test.ts(x)`. Never check out, restore or stash any file.

## Tests (cite R-28, G-02, G-19, Q-03, Q-04, hard rule 12)

- The outline lists frames and nested objects; selecting a frame moves the camera; selecting an
  object selects it; keyboard-only: Tab to the outline, arrow through entries, Enter selects,
  closing restores focus to the outline button.
- Move to frame from the outline and from the selection bar: one transaction, one undo; the
  outline updates.
- Overlapping objects: both selectable from the outline.
- Present is reachable from the outline.
- Mutations: Move to frame as two transactions; outline close leaves focus on body. Each fails.

`VITEST_MAX_WORKERS=3 npm run check` and all browser suites (disposable copy on other ports).
Screenshots: outline open at 1100 and 1440 with frames and objects, phone outline sheet at 390.

## Report

`docs/tasks/reports/TASK-119-codex.md`, Prettier-formatted, with the file list.
