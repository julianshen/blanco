# TASK-120: completion notifications with Undo, and the first sticky (R-28; G-12, G-34; guide p5, p17)

R-28 (owner, 2026-12-02). Read `docs/specs/guide-backlog.md` rows G-12 and G-34 and the conflicts
table (K-09, K-14), `docs/design/design-system.md` (Status and notification), guide pages 5 and
17 (`docs/design/guide/`), product p4 (empty board: "Add object" and "Choose example") and p10
(save states). Hard rule 8 ("Saved" and "Synced" only after confirmation) governs.

## Work

1. Notifications (G-12): a brief, non-modal message for a completed action (for example
   "Moved to Feedback", "Duplicated 3 objects", "Deleted 2 objects") with Undo when the action is
   in the person's undo history (use the existing history; never offer Undo for something it
   cannot undo, K-09). Announce it once through a polite live region; dismiss after a few seconds
   or on Escape; never steal focus. Save failures: announce once, keep the failure message and its
   recovery action visible until resolved (the existing banner), not as a transient toast.
2. First sticky (G-34): the empty board keeps "Add object" and "Choose example" (product p4) and
   gains "Add a sticky": it places a sticky in view with typing focus; Escape (outside IME
   composition) selects the note; the empty-state prompt disappears (guide p17 "First
   contribution").
3. Desktop and phone; on phone the notification sits above the dock and clear of sheets.

Write: `packages/react/src` (a notification component and its hook, the empty state; do not edit
`section-list.tsx`, `board-sections.tsx` or the board pill outline button: Codex builds the outline
in TASK-119), `apps/demo/src` only to mount if needed, new tests named `notify-*.test.ts(x)` and
`first-sticky-*.test.ts(x)`. Never check out, restore or stash any file.

## Tests (cite R-28, G-12, G-34, hard rule 8, Q-04, product p4)

- Duplicate shows a notification with Undo; Undo reverts it; the message is announced once and
  focus stays where it was.
- An action that is not undoable shows no Undo.
- A save failure shows its persistent banner and no transient toast.
- Empty board: "Add a sticky" places a note in view with typing focus; Escape selects it; IME
  composition keeps Escape; the empty state is gone.
- Mutations: offer Undo for a non-undoable action; move focus to the notification. Each fails.

`VITEST_MAX_WORKERS=3 npm run check` and all browser suites (disposable copy on other ports).
Screenshots: a notification with Undo at 1100 and on phone 390; the empty board with
"Add a sticky".

## Report

`docs/tasks/reports/TASK-120-opencode.md`, Prettier-formatted, with the file list.
