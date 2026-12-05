# Bug round 4: focus, sections and finishing touches (2026-12-05)

The fourth hands-on review (Playwright, Chromium, 1440 × 900 and 390 × 844, build `4ff7eae`)
scored Blanco 7/10, up from 6. Of 29 earlier items, 23 are fixed, 4 partly fixed (N7, N15, M3,
M10) and 2 still broken (N17, N18, deferred to polish). It found 14 new bugs, K1 to K14. The
report and screenshots are in `/private/tmp/blanco-rereview4-evidence/` (`REPORT.md`; screenshots
are numbered and cited there).

Same rules as rounds 1 to 3: every regression test drives real pointer and keyboard input on the
rendered canvas and is shown failing on `4ff7eae` before the fix; every canvas pixel read polls
(`expect.poll`); mutation-test each fix; full gate with no `--retries`; patch against current
`main` plus a report in `docs/tasks/reports/`. No commits.

| Task     | Bugs                                                                | Agent                 |
| -------- | ------------------------------------------------------------------- | --------------------- |
| TASK-143 | Focus and transient UI: K1, K3, K8, K10                             | Antigravity           |
| TASK-144 | Sections and canvas geometry: K2, M3, K11, K12, K13, M10 (text)     | Codex                 |
| TASK-145 | Navigation, inspector and output: K4, K5, K6, K7, K9, K14           | Codex, after TASK-144 |
| Later    | N15 obstacle routing, N17, N18 and the polish list → polish round 1 | —                     |

## TASK-143: focus and transient UI (Antigravity)

- **K1.** After a toolbar click (Zoom in/out, Fit, a tool) or an insert from a toolbar menu
  (Shapes, More > Section, Sticky), keyboard focus returns to the canvas. Space+drag then pans,
  arrow keys nudge the new selection, Delete deletes it. Space+drag must never move an object,
  whatever has focus (hard rule 6 applies: a pan is not an edit). Keyboard users who open a
  toolbar menu with the keyboard still get focus back on the canvas after choosing an item.
- **K3.** Deleting a locked object explains it with the object's readable name (the outline's
  label), not its ID, through the normal transient notice that times out and clears on the next
  action. A locked object shows a lock indicator when selected (theme icon and token).
- **K8.** An action toast with Undo closes when that action is undone by any route (Cmd/Ctrl+Z,
  the toolbar Undo), and its Undo button never undoes a different action.
- **K10.** Escape closes the Export panel (product p5: Escape exits one level) and returns focus
  to the element that opened it.

## TASK-144: sections and canvas geometry (Codex)

- **K2.** Resizing a section from any edge or corner keeps its members where they are on the
  board (their world positions do not change), in one transaction. Undo restores both.
- **M3 remainder.** Owner-approved default (2026-12-05): when a frame has no free spot,
  Move to frame grows the frame downward just enough to hold the object at the next row
  position, in the same transaction, instead of refusing. Keep the disabled state and reason only
  for frames that cannot grow (locked, or growth rejected by rules). Record it as an
  `accepted` revision `R-31` (owner decision) in `docs/specs/revisions.md`.
- **K11.** Duplicating a section places the copy in view when there is room; if the camera has
  to move, undoing the duplicate returns the camera to where it was before.
- **K12.** When a connector end attaches by the automatic port rule (new connector or reattach),
  it prefers a port not already used by another connector on that shape, so arrowheads do not
  overlap, unless the user pinned a port.
- **K13.** A text object created by typing sizes its box to its text (auto width up to a
  maximum, then wraps), so the selection outline fits the words.
- **M10 text.** At Fit zoom on a phone, sticky text is drawn when its projected size is readable
  (TASK-141 did this for text objects; stickies still draw nothing), and text objects draw text,
  not grey bars, under the same rule.

## TASK-145: navigation, inspector and output (Codex, after TASK-144)

- **K4.** Jumping from the outline frames the item inside the usable workspace (clear of the
  header, dock and open panels) and caps zoom at 100% for small items; outline and Search
  jumps follow the same rule.
- **K5.** The inspector never shows raw token names. Stroke shows the colour as a swatch and its
  readable name, like Fill.
- **K6.** "Connect to…" disambiguates identical labels (add the frame name and position or an
  index) and opens where it does not cover the listed objects, or on the phone as a sheet.
- **K7.** A restored camera that shows none of the board's content in the current viewport
  (for example a desktop camera on a phone) falls back to fitting the content.
- **K9.** PNG and SVG exports add a margin around the content (one token), and exported
  arrowheads match the canvas (open chevrons).
- **K14.** The phone Export sheet has a title, sizes to its content and styles "Close" as a
  button from `packages/react/src/ui/`.
