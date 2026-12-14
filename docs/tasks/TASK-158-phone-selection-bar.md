# TASK-158: Link and size on the phone selection bar (R4-B)

Polish round 4, ballot item B10, voted 12/12 (`reports/review7/TALLY.md`). On the phone, the owner could not find how to link or resize an object (review 7, note 1).

- **Base:** `main` at `9253867`. **Branch:** `task/158`. **Report:** `docs/tasks/reports/TASK-158-<agent>.md`.

## The problem

- **Link…** sits only inside the sheet opened by "More selection actions" (`packages/react/src/phone-toolbar.tsx:672`), shown as "Actions".
- **Size** is reached through Details → Position and size. Codex resized a diamond that way, but it took several steps to find.
- **Move to frame** takes a primary slot on the selection bar (`phone-toolbar.tsx:1282`) even on a board with no frames, where it is disabled.

## What to do

- **Put Link and Size on the first selection surface** of the phone selection bar. Size opens the existing Position and size controls directly. Keep both in the Actions sheet as well, so the old path still works.
- **Hide Move to frame** when the board has no frame to move to. When there is one, it may stay in the sheet.
- **Fit the bar at 390 px wide.** Every target stays at least 44 × 44 (hard rule 12), with visible gaps between targets. The owner said spacing needs care.
- **Desktop does not change.**

## Tests

Write a browser test at 390 × 844 with touch input. It must fail on `9253867` and be mutation-tested.

- Select a sticky. Link and Size are visible on the bar without opening another sheet.
- Tapping Link opens the link dialog. Add a URL and check that the link saves.
- Tapping Size opens Position and size. Change W, apply, and check that the width changed.
- On a board with no frames, Move to frame is not shown. On a board with a frame, it is available.
- Every button on the bar is at least 44 × 44, and no two buttons overlap.

## Evidence

- Phone screenshots (390 × 844) of the selection bar before and after, with a sticky, a shape and a line selected.
- Full gate on friday: `npm run check` and all three browser suites, with no retries. Use worktree `~/prj/t158a`, and delete only that. Put the tested SHA at the top of each log.
- State plainly that touch feel on a real phone is not verified.

## Rules

- Only `packages/react/src/phone-toolbar.tsx`, its styles and tests. If you need another file, say why in the report.
- Strings come from the Copy table in `docs/design/design-system.md`, or match the existing desktop labels.
- Colours and sizes come only from `@blanco/theme`. The hard rules in `CLAUDE.md` apply.
- Commit on `task/158` only, and never push.

Reply `DONE task/158 <sha>` or `PARTIAL task/158 <sha>`.
