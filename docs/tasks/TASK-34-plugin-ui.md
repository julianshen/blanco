# TASK-34: plugin UI for the remaining seven plugins

One brief, one plugin per assignment. The Kanban UI (TASK-26, `plugins/kanban/src/` outside `rules/`)
is the worked example; follow its structure.

Write scope: `plugins/<name>/src/` outside `src/rules/` (rules are committed and verified), the
plugin's `package.json` to declare React as Kanban does, and a test page under `apps/demo/e2e/` in a
new file. Report: `docs/tasks/reports/TASK-34-<name>-<agent>.md`.

Read: `docs/specs/domains.md` for the plugin (desktop and phone flows); its mockup page in
`docs/design/` (`*p14*` to `*p21*`); `docs/design/screens.md` "Plugin screens"; the plugin's
`src/rules/`; `CLAUDE.md` hard rules 6, 7, 12.

- `src/index.ts` exports a `PresentationPlugin`: `activate` registers the shapes and rules from
  `./rules`; `present` registers views and inspector panels.
- Painting through the konva painter extension point used by Kanban; colour always paired with a
  label, icon or shape.
- Every drag interaction commits one domain command on release (hard rule 6) and has a non-drag
  alternative in a panel or sheet (hard rule 12), including the phone flow the spec names.
- Inspector panels edit only fields the shapes mark writable; command-only fields change through
  the plugin's command.

Tests: jsdom for panels and the non-drag alternatives; Playwright on the test page for the spec's
main flow, each one transaction; screenshot to `.claude/evidence/TASK-34-<name>/`.

## Painting (added after TASK-35)

Draw every shape through a `ShapePainter` registered with `registry.registerPainter` (PaintPort,
TASK-35), never through a React surface laid over the canvas. Bind every text input and every
confirmation to the object id captured when it opened (the org and workshop UIs both failed on
this), and clear previews on lost pointer capture.
