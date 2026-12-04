# Bug round 2: everyday editing (2026-12-04)

A second hands-on review (Playwright, Chromium, 1440 × 900 and 390 × 844, build `8bcbeb7`)
scored Blanco 5/10, up from 4. Of the 22 round-1 bugs, 18 are fixed, 3 partly fixed and none
still broken. What blocks a higher score is everyday editing that Miro and FigJam users expect.
The report and screenshots are in `/private/tmp/blanco-rereview-evidence/` (`REPORT.md`; bug
screenshots are named `BUG-*.png`).

Same rule as round 1: **every regression test drives real pointer and keyboard input on the
rendered canvas** (Playwright mouse and keyboard), and is shown failing on `8bcbeb7` before the
fix. Mutation-test the fix. Deliver a patch against HEAD plus a report in `docs/tasks/reports/`.

| Task     | Bugs (review IDs)                                                | Agent       |
| -------- | ---------------------------------------------------------------- | ----------- |
| TASK-136 | Keyboard editing: N1, N8, N9, N10, N14                           | Antigravity |
| TASK-137 | Select gesture, transforms and sections: N2, N3, N5, N6, N7, N13 | OpenCode    |
| TASK-138 | Connectors: N4, N11, N12, N15                                    | Codex       |
| Later    | N16 to N19 and the review's polish list fold into polish round 1 | coordinator |
| Review   | A fresh hands-on reviewer repeats the review on the new build    | coordinator |

## TASK-136: keyboard editing (Antigravity)

- **N1.** Delete and Backspace delete the selection when focus is on the canvas or the selected
  object. They do nothing inside a text editor or input (hard rule 7: system text shortcuts win
  inside an editor, product p5). One press is one transaction, undoable.
- **N8.** Cmd/Ctrl+D duplicates; Cmd/Ctrl+C, X and V copy, cut and paste through the existing
  copy commands (copy remaps references across the subgraph, arch p10). Pasting places the
  copy so it does not cover the original. Test the clipboard path with Playwright's clipboard
  permissions, not synthetic events alone.
- **N9.** After the Sticky toolbar insert, the new sticky opens for editing so typing goes into
  it. Single-key tool shortcuts must never fire while a text editor has focus.
- **N10.** Holding Space while dragging pans with any tool and restores the previous tool on
  release. Space inside a text editor types a space.
- **N14.** Escape exits one level (product p5): it closes an open editor first, then clears the
  selection.
- List every working shortcut in the `?` sheet, and only working ones.

Files to avoid: the select gesture (`packages/editor/src/select-transform.ts`,
`apps/demo/src/drag-tool.ts`) belongs to TASK-137, and connector code to TASK-138.

## TASK-137: select gesture, transforms and sections (OpenCode)

- **N2.** Dragging on empty canvas with the Select tool draws a marquee and selects what it
  touches. Shift+click adds or removes an object; Shift+marquee adds. Multi-selection moves as
  one gesture and one transaction.
- **N3.** Section members can be dragged like any object, including out of the section.
- **N5.** On a rotated shape, the selection outline, the resize handles and the rotate handle
  match the shape at every angle (the outline is currently drawn at about twice the angle), and
  the drawn handles work. Test at 20° and 45°, and at 50% and 200% zoom.
- **N6.** Dropping an object inside a section adopts it (same rule as the outline's Move to frame,
  G-19). Dragging a member out of the section releases it. Outline, search and section moves
  must agree with the canvas.
- **N7.** Move to frame from the outline places the object in free space inside the frame, not on
  top of existing members. `frame-placement.ts` (TASK-129) claims to scan for a free spot; find
  why it does not.
- **N13.** Enter in a section title commits the title instead of storing a newline. Strip a
  trailing newline on commit.

## TASK-138: connectors (Codex)

- **N4.** A selected connector can be deleted: Delete and Backspace (coordinate the key handler
  with TASK-136; if both need the same file, keep your change minimal and say so), and a Delete
  action in its selection bar.
- **N11.** Dragging a connector endpoint moves it, re-attaches it to a port under the pointer, or
  leaves it free. One gesture is one transaction (hard rule 6).
- **N12.** Deleting an object also deletes the core connectors attached to it, in the same
  transaction, and undo restores both. Plugin endpoints keep their own rules (arch p10, "Delete
  follows plugin endpoint rules"). Check the spec digests and cite what you rely on.
- **N15.** A connector picks the pair of ports with the shortest route, so a line does not cross
  back over its own shape. Recompute when either end moves, unless the user pinned a port.
