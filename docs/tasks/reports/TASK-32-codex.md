# TASK-32 Two independent views

## Files

- `apps/demo/src/board-views.tsx` mounts the two providers, handles the split layout and close
  controls, and supplies the right pane's host toolbar.
- `apps/demo/src/board-views.css` gives each pane its own canvas bounds in side-by-side and stacked
  layouts.
- `apps/demo/src/split-note-tool.ts` registers a sticky placement tool for the right pane.
- `apps/demo/src/index.tsx` passes the route's open session into the split workspace and clears the
  existing primary test hook when its editor unmounts.
- `apps/demo/e2e/split-views.test.ts` checks independent view state, shared edits, keyboard routing,
  disposal, and the responsive breakpoint.
- `docs/tasks/reports/TASK-32-codex.md` records the result and checks.

## Exports

- `BoardViews` gives each pane its own `BoardProvider` over the route-owned session. Closing either
  pane unmounts its provider and focuses the surviving canvas. The surviving editor keeps its view
  state and the route retains the same session.
- `splitNotePlugin` registers `splitNoteTool` with independent gesture state for each activation.
  The right pane's host toolbar arms it with N or the Sticky note tool button. A canvas click uses
  the editor's standard create command and returns the right pane to Select.

## Commands

| Command                                 | Result                                                 |
| --------------------------------------- | ------------------------------------------------------ |
| `npx vitest run apps/demo`              | 3 files, 3 tests passed                                |
| `npm run typecheck -w @blanco/demo`     | Exit 0                                                 |
| `npx eslint apps/demo --max-warnings 0` | Exit 0, no diagnostics                                 |
| `npx prettier --check apps/demo`        | All matched files use Prettier code style              |
| `npm run build -w @blanco/demo`         | Built the demo and generated `dist/sw.js`              |
| `npm run e2e -w @blanco/demo`           | 20 passed in Chromium in an isolated copy on port 4176 |
| `npm run e2e:offline -w @blanco/demo`   | 3 passed in Chromium in the isolated copy              |
| `git diff --check -- apps/demo`         | Exit 0                                                 |

Both D-05 tests first failed at the missing Split view button. After implementation, the tests
selected and panned the left view independently, dragged a sticky there and hit its new position
in the right renderer, and pressed N with focus on the right. After closing the left pane, its
previous editor lost command availability and the right pane kept its armed tool, focus, and
ability to save. The second test checked the layout at desktop width and 599 CSS pixels, then
closed the right pane and checked focus and save status in the surviving left pane.

## Guesses

- **[draft] Host toolbar.** The right pane has Select and a one-shot sticky placement tool. The
  Split view control sits at the lower right of the primary pane and the existing toolbar keeps
  its keyboard order. The layouts are demo host choices.

## Contract problems

None.

## Not verified

The responsive check used Chromium viewport sizing. Physical phone touch behavior and other
browsers were outside this run.
