# TASK-164: A new object on the phone lands where it can be seen (R5-B)

Polish round 5, finding F3 of hands-on review 8 (`reports/REVIEW-8-hands-on.md`). In WebKit with the iPhone 15 preset (393 × 659), "Add a sticky" on an empty board:

- placed the sticky with its top edge at y ≈ 55, under the header, so its two top corner handles were covered;
- opened the inspector sheet over the rest of it.

The user could hardly see what they had just made.

- **Base:** `main` at `42de27f`. **Branch:** `task/164`. **Report:** `docs/tasks/reports/TASK-164-<agent>.md`.

## Where to look

- Phone creation goes through `phone.create(...)`, called from `packages/react/src/empty-board.tsx:71` and from the phone Sticky tool. Find where that places the node and moves the camera.
- The free area for phone controls is computed in `packages/react/src/phone-workspace.ts`, and the header and bars are marked as occupied surfaces (TASK-161).

## What to do

- **Place new objects inside the clear workspace.** On the phone, a new object made by "Add a sticky", "Add object" or a creation tool lands wholly inside the area left free by the header, the selection bar, the dock and Fit, with its corner handles clear of all of them. If it can't fit at zoom 1, pan the camera; don't shrink the object.
- **Keep the new object visible when its sheet opens.** If a sheet or inspector opens with the new object, the object stays visible above the sheet: at least its top half and its top corner handles. Pan the camera if needed. When the sheet closes, don't jump back.
- **Desktop does not change.**

## Tests

Write a browser test at 390 × 844 with touch input. It must fail on `42de27f` and be mutation-tested.

- "Add a sticky" on an empty board: the sticky's bounds don't intersect the header, and all four corner handles are inside the workspace.
- With the inspector sheet open after creation, the sticky's top edge and top handles are above the sheet's top edge and below the header.
- Repeat for a shape added from "Add object".
- Undo then removes the object in one step. Camera moves don't enter history (hard rule 6).

## Evidence

- Phone screenshots (390 × 844), before and after, for "Add a sticky" with the sheet open and closed.
- Full gate on friday: `npm run check` and all three browser suites, with no retries. Use worktree `~/prj/t164a`, and delete only that. Put the tested SHA at the top of each log.
- State plainly that a real phone (safe areas, keyboard) is not verified.

## Rules

- Keep the change to phone placement and camera code. Don't touch `quick-add.tsx`, which TASK-163 is changing at the same time. If you need another shared file, say why in the report.
- Colours and sizes come only from `@blanco/theme`. The hard rules in `CLAUDE.md` apply.
- Commit on `task/164` only, and never push.

Reply `DONE task/164 <sha>` or `PARTIAL task/164 <sha>`.
