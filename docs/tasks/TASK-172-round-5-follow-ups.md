# TASK-172: Round 5 follow-ups (R5-L)

Polish round 5, after phase 2. These are the minor follow-ups listed in PRs #45, #46 and #47. Items 1 and 4 change behaviour. Item 5 changes styling. The rest are tests and tidying.

- **Base:** `main` at `a226cef`. **Branch:** `task/172`. **Report:** `docs/tasks/reports/TASK-172-<agent>.md`.

## What to do

1. **Desktop Pen style and Esc** (#47): the phone Pen style button sets `aria-controls` while its panel is open (`packages/react/src/phone-toolbar.tsx`), so `isOverlayBlockingSearch` in `board-search.tsx` lets Esc close the panel before search. The desktop Pen style button (`packages/react/src/pen-panel.tsx`, `aria-label="Pen style"`, panel `role="dialog"`) has no `aria-controls`. As a result, with search active and the panel open, the first Esc on desktop ends search and leaves the panel open. Give the desktop button the same `aria-controls`, pointing at the open panel, and give the panel an id. Add a browser test at 1440 × 900: with search active and the Pen style panel open, the first Esc closes the panel and the second ends search.
2. **Search unit case** (#47): in `board-search.test.ts`, add a case for an expanded trigger that has no `aria-controls`. Search must not yield to it.
3. **Export alert test setup** (#47): `apps/demo/src/export-dialog.tsx` checks `typeof scrollIntoView === "function"` only because jsdom lacks it. Stub `Element.prototype.scrollIntoView` in the demo's unit-test setup instead, and call it directly in the component. Then add the Export alert scroll to `.claude/feature-map.yaml`, under the existing Export entry if there is one.
4. **Offline update guard** (#45): `apps/demo/src/offline-status.tsx` keeps `requested` after `SKIP_WAITING` until `controllerchange`. If the requested worker becomes `redundant` instead, `requested` is never cleared, and "Update" then silently does nothing. Clear it when that worker's state becomes `redundant`, then re-sync the status. Add a unit test with a fake registration.
5. **Offline entry order and start-page button** (#45):
   - put the offline entry in the same position in Board actions on every board view: first, as in `index.tsx` and `shared-board.tsx` (`board-views.tsx` puts `control` first);
   - on the start page, give the Update button its font size from `@blanco/theme` (match the status caption) and a theme spacing gap from the status text.

   Include desktop and phone screenshots of the start page with "Update available". Stub the status if a real waiting worker is impractical in the test.

6. **Shared offline test** (#45): wrap the shared offline test's server in a Playwright `test.extend` fixture, so its teardown always runs, even on a timeout.
7. **Size focus tests** (#46):
   - in the desktop test, look up X inside the dialog and drop the unrelated inspector-expand step;
   - in the phone test, assert that focus is on the "Position and size" heading and check the dialog's accessible name, and fix the test title.
8. **Phone height guard** (#45): the phone height assertions added by TASK-168 can't fail in the suite, because the collapse needed WebKit, the iPhone profile and the `/blanco/` base path. Add a comment at those assertions naming the overlap check as the real guard. Do not add a WebKit project.

Out of scope (owner decisions, do not change): whether the offline entries also appear in the command palette, and whether other open tabs reload after an update.

## Evidence

- Item 1: a desktop screenshot and the test log.
- Item 5: start-page screenshots at 1440 × 900 and 390 × 844.
- All other items: test logs, plus a note that rendering is unchanged.
- Items 1 and 4: mutation-test them, by reverting each fix and showing its test fails.

## Rules

- Colours and sizes come only from `@blanco/theme`. Strings come from the Copy table in `docs/design/design-system.md`. The hard rules in `CLAUDE.md` apply.
- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts. Inline lint and type overrides are switched off.
- Full gate on friday: `npm run check` and all three browser suites, with no retries. Use worktree `~/prj/t172a`, and delete only that. Wait until port 4173 is free before a browser run, and stop your own servers afterwards. Put the tested SHA at the top of each log. If the fixtures-10000 test needs the gitignored board-39 fixture, generate it rather than counting it as a failure.
- Commit on `task/172` only, and never push.

Reply `DONE task/172 <sha>` or `PARTIAL task/172 <sha>`.
