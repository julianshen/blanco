# TASK-32: two independent views on one page (D-05)

Write directory: `apps/demo/` only.

Read: `docs/specs/product.md` D-05; `docs/specs/acceptance.md` D-05; `CLAUDE.md` hard rule 3;
`docs/design/screens.md` for any split-view guidance.

- A "Split view" control opens a second `BoardProvider` + `Board.Canvas` on the same session, side
  by side (stacked below 600 px). Each view has its own camera, selection, tool, focus and
  shortcuts; edits in one appear in the other through the shared session.
- Closing one view disposes only its editor; the session stays open (arch p4).

Tests (Playwright): select in the left view, the right view's selection is unchanged; pan the left,
the right camera is unchanged; drag a sticky in the left, it moves in the right; press `N` with
focus in the right view, only the right view's tool changes; close one view, the other keeps
working; no console errors.
