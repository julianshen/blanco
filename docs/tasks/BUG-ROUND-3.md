# Bug round 3: copying, placement and camera (2026-12-05)

The third hands-on review (Playwright, Chromium, 1440 × 900 and 390 × 844, build `256b871`)
scored Blanco 6/10, up from 5. Of the 19 round-2 items, 13 are fixed, 3 partly fixed (N7, N15,
N16) and 3 still broken (N17, N18, N19). It found 10 new bugs, M1 to M10. The report and
screenshots are in `/private/tmp/blanco-rereview3-evidence/` (`REPORT.md`, `BUG-*.png`).

Same rules as rounds 1 and 2: every regression test drives real pointer and keyboard input on the
rendered canvas and is shown failing on `256b871` before the fix; every canvas pixel read polls
for the redraw (`expect.poll`, the TASK-139 pattern); mutation-test each fix; run the full gate
with no `--retries`; deliver a patch against current `main` plus a report in
`docs/tasks/reports/`. No commits.

| Task     | Bugs                                                              | Agent                     |
| -------- | ----------------------------------------------------------------- | ------------------------- |
| TASK-140 | Copying and connector ends: M1, M2                                | Codex                     |
| TASK-141 | Placement and camera: M3, M4, M5, M6, M8, M10, N19 (camera part)  | Codex (from OpenCode WIP) |
| TASK-142 | Chrome: M7, M9, N16, N19 (empty toolbar slot)                     | Antigravity               |
| Later    | N15 obstacle routing, N17 and N18 colour picker → polish TASK-132 | —                         |
| Later    | The review's polish list → polish round 1                         | —                         |

## TASK-140: copying and connector ends (Codex)

- **M1. Owner ruling 2026-12-05 on E-06 (product p5, arch p5 and p10).** Duplicate, copy and
  paste copy a connector only when the connector itself is in the selection, or when both of
  its ends are being copied. A copied connector whose other end is not copied gets a free
  endpoint at its current position (this is where E-06's "endpoints outside the copied range
  become free" applies). An unselected connector with one copied end is not copied. Record the
  ruling as a new revision `R-30` in `docs/specs/revisions.md` (status `accepted`, owner
  decision), and update the test that pins the old reading,
  `packages/editor/src/object-commands.test.ts` "E-06: duplicate remaps internal edges and frees
  outside endpoints", to the new rule with the same scene. The toast count must match what was
  copied. Apply the same rule to every path: `core.node.duplicate`, Cmd/Ctrl+D, More >
  Duplicate, Cmd/Ctrl+C and V (the blanco-fragment clipboard path from TASK-136), and the
  object library or template insert if it shares the code. Plugin edges follow the same rule
  unless the plugin's endpoint rules say otherwise (arch p10).
- **M1 placement.** A duplicate or paste must not mostly cover its original. Reuse the
  free-placement helper the inserts use (`insert-placement.ts`, `freeInsertPose`) so the copy
  lands next to the original, in view.
- **M2.** Dropping a connector end anywhere over a shape attaches it, not only on the edge:
  choose that shape's best port (the same rule N15 uses for new connectors) unless the end is
  over a specific port. While dragging an end, highlight the shape that will take it
  (`action.primary` outline from `@blanco/theme`). One gesture is one transaction (hard
  rule 6). Locked shapes and shapes that reject the edge (`edge.put` validity, arch p10) do
  not highlight and leave the end free.

## TASK-141: placement and camera (Codex, after TASK-140)

- **M4.** Move to frame places the object inside the frame's content area: below the title
  band, inset from the frame edges, with a gap from existing members, and aligned with the row
  it joins. Define the inset and gap once, from theme tokens.
- **M3.** When a frame has no free spot, the frame entry in Move to frame is visibly disabled
  on desktop and phone (theme disabled style, not only `disabled`) and shows the reason
  ("No free space inside this frame") as visible text, not only a hover tooltip.
- **M5 and N19 camera.** Opening, reloading or importing a board restores that board's last
  camera when one is stored for it; otherwise the camera fits the content. On phone the same
  rule applies with phone insets, so content is never cut off on open. A fresh empty board
  keeps the current default.
- **M6.** Inserts (Section and others) keep the new object inside the visible area clear of the
  floating chrome (toolbar, header, zoom controls), or move the camera so it is fully visible.
- **M8.** The marquee preview and the final marquee selection use the same hit rule, including
  rotated shapes (one function for both).
- **M10.** Phone: Fit stays visible and at least 44 × 44 px while something is selected (hard
  rule 12); after Move to frame or opening the inspector sheet, the camera keeps the moved or
  inspected object visible; at Fit zoom, text that is large enough on screen to read is drawn
  as text, not placeholder bars (check the level-of-detail threshold against the screen size
  of the text).

## TASK-142: chrome (Antigravity)

- **M7.** After choosing an item from the selection bar's More menu (or any selection-bar
  popover), focus returns to the canvas so Escape exits one level and then deselects
  (product p5).
- **M9.** Inspector text fields update the canvas while typing, through the same text binding
  the canvas editor uses; one edit session is one undo step.
- **N16.** Opening Search while the inspector is open does not overlap it: the panels use the
  zone and placement rules (guideline v2 §4.1).
- **N19 toolbar.** The phone dock has no empty slot between Sticky and More.
