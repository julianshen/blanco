# TASK-32 Verification Report

**Target**: `apps/demo/src/board-views.tsx`, `apps/demo/src/board-views.css`, `apps/demo/src/split-note-tool.ts`, `apps/demo/src/index.tsx`, `apps/demo/e2e/split-views.test.ts` (report: `docs/tasks/reports/TASK-32-codex.md`)

## Verdict

**Pass**

All 20 Playwright E2E tests (`npm run e2e -w @blanco/demo`) and all demo unit/typecheck/lint/format checks pass. `BoardViews` mounts two independent `BoardProvider` + `Board.Canvas` instances over the shared route `Session`, isolates selection, camera, tool, focus, and keyboard shortcuts per view, propagates edits through the shared session, disposes only the closed view's editor while keeping the session open, stacks below `600px`, and has no module-level mutable state (hard rule 3).

## Done-check output

| Command                                                   | Result                                                               |
| --------------------------------------------------------- | -------------------------------------------------------------------- |
| `npm run e2e -w @blanco/demo`                             | Exit 0 — `20 passed (14.2s)` (includes both `D-05` split-view tests) |
| `npx vitest run apps/demo/src`                            | Exit 0 — `Test Files  3 passed (3)`, `Tests  3 passed (3)` (`123ms`) |
| `npm run typecheck -w @blanco/demo`                       | Exit 0                                                               |
| `npx eslint apps/demo/src apps/demo/e2e --max-warnings 0` | Exit 0                                                               |
| `npx prettier --check apps/demo/src apps/demo/e2e`        | Exit 0                                                               |
| `git diff --check -- apps/demo`                           | Exit 0                                                               |

## Invariant coverage

| Invariant                                                     | Test                                                                                                                                                                 | Can it fail |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| Two `BoardProvider` + `Board.Canvas` on one session           | `apps/demo/e2e/split-views.test.ts` (`D-05: split views share edits...`)                                                                                             | Yes         |
| Side by side at desktop width, stacked below `600px`          | `apps/demo/e2e/split-views.test.ts` (`D-05: split canvases sit side by side and stack below 600 pixels`) + `board-views.css` `@media (width < 600px)`                | Yes         |
| Selection independent per view                                | `apps/demo/e2e/split-views.test.ts` (left click selects in left, right selection stays `[]`)                                                                         | Yes         |
| Camera independent per view                                   | `apps/demo/e2e/split-views.test.ts` (left Pan drag changes left camera only; right camera unchanged)                                                                 | Yes         |
| Edits in one view appear in the other                         | `apps/demo/e2e/split-views.test.ts` (sticky create + drag in left updates right scene & hit-testing)                                                                 | Yes         |
| Tool and shortcuts independent per view (`N` in right view)   | `apps/demo/e2e/split-views.test.ts` (pressing `n` with right focus arms right tool; left view unchanged)                                                             | Yes         |
| Closing one view disposes only its editor; session stays open | `apps/demo/e2e/split-views.test.ts` (closing left makes old editor `selectAvailable === false`; right keeps tool, focus, and saves; closing right keeps left active) | Yes         |
| No console or page errors                                     | `apps/demo/e2e/split-views.test.ts` (`errors` array asserted `[]`)                                                                                                   | Yes         |
| Hard rule 3: no shared module-level mutable state             | Inspected `board-views.tsx` and `split-note-tool.ts` (`pointing` scoped inside `activate(registry)`)                                                                 | N/A         |

## Mutants

No separate `/tmp` full-app Playwright mutation run was performed for `apps/demo/`. Code inspection of `apps/demo/src/board-views.tsx`, `apps/demo/src/board-views.css`, and `apps/demo/src/split-note-tool.ts` confirms each `BoardProvider` owns an independent editor over the shared `session`, `RightCanvas` binds its own `onKeyDown` handler for `n` while suppressing `BOARD_SHORTCUT_IDS.sticky` via `hostedShortcuts`, and unmounting a pane disposes only that pane's `BoardProvider` without closing `session`.

## Defects

None.

## Rule violations

None. Changes are scoped to `apps/demo/`, no new dependencies were added, no module-level mutable state exists, and no repository files were altered during verification.

## Not checked

- Live mutation testing of `apps/demo/src/board-views.tsx` in an isolated `/tmp` copy.
- Physical mobile/touch devices or non-Chromium browsers.
