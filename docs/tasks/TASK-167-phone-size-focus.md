# TASK-167: Opening Size on the phone doesn't raise the keyboard (R5-F)

Polish round 5 phase 2, finding F5 of hands-on review 8 (`reports/REVIEW-8-hands-on.md`, part 2). In iOS 26.1 Safari (Simulator), tapping **Size** on the phone selection bar opens "Position and size" with focus already in the X field. On a phone without a hardware keyboard, that raises the on-screen keyboard over the sheet before the user has chosen a field.

- **Base:** `main` at `1bd406b`. **Branch:** `task/167`. **Report:** `docs/tasks/reports/TASK-167-<agent>.md`.

## Where to look

The phone dialog is in `packages/react/src/phone-toolbar.tsx` (around line 1369, `open={poseOpen}`). It has `onCloseAutoFocus` but no `onOpenAutoFocus`, so Radix focuses the first input. The desktop "Position and size" is in `selection-bar.tsx`.

## What to do

- On the phone, opening Size moves focus to the dialog itself, or its heading, not to an input. Screen readers must still land inside the dialog, with its title announced. Tapping a field then focuses it as normal.
- The same goes for any other phone sheet that opens with an input focused, if you find one; list it in the report. Don't change Link: a URL field is the whole purpose of that dialog. Do say in the report whether Link raises the keyboard.
- Desktop is unchanged: keyboard users there keep focus in X.

## Tests

Write a browser test at 390 × 844 with touch input. It must fail on `1bd406b` and be mutation-tested.

- After tapping Size, `document.activeElement` is inside the dialog and is not an `input`, `textarea` or `[contenteditable]`.
- Tapping W then focuses W, and applying a new width works.
- At 1440 × 900, opening Position and size from the desktop selection bar still focuses X.

## Evidence

Phone screenshots (390 × 844) of Size open, before and after.

## Rules

- Colours and sizes come only from `@blanco/theme`. Strings come from the Copy table in `docs/design/design-system.md`; add any new string to it. The hard rules in `CLAUDE.md` apply.
- Full gate on friday: `npm run check` and all three browser suites, with no retries. Use worktree `~/prj/t167a`, and delete only that. Put the tested SHA at the top of each log. If the fixtures-10000 test needs the gitignored board-39 fixture, generate it rather than counting it as a failure.
- State plainly that a real phone is not verified. The coordinator also runs phone changes in the iOS Simulator.
- Commit on `task/167` only, and never push.

Reply `DONE task/167 <sha>` or `PARTIAL task/167 <sha>`.
