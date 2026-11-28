# TASK-38: accessibility pass over the demo (Q-01 to Q-06)

Write scope: `apps/demo/e2e/` (a new `a11y.test.ts`) and `apps/demo/package.json` to add
`@axe-core/playwright` as a dev dependency (coordinator decision). Report defects; fix only what is
inside `apps/demo/`. Defects in packages or plugins go in the report with reproductions for the
owning task.

Read: `docs/specs/product.md` "Quality" (Q-01 to Q-06) and the acceptance rows that mention them;
`docs/design/design-system.md` (contrast, focus, target sizes); `CLAUDE.md` hard rule 12 and the
physical-device note.

- Run axe (WCAG 2.1 AA rules) on: the start page, a blank board, a board with each of the eight
  example boards open, the inspector with a selection, the export dialog, the clear dialog, and the
  phone layout with a sheet open.
- Keyboard-only walk: from page load reach every toolbar tool, create a sticky, edit its text, move
  it with the inspector, undo, open export, close it, all without a pointer; focus is always visible
  and never lost to `body`.
- Every interactive element at least 44 × 44 CSS px at phone width (Q-02, Q-06).
- Report each violation with the page, element, rule and a fix suggestion. State that screen readers
  on real devices are **not verified**.
