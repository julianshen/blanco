# TASK-164 · Phone creation visibility

Tested against `42de27f` on Linux host `friday`. Evidence is in `/tmp/blanco-task164-evidence/`.

## Placement and camera

The phone empty-board actions create their object at the centre of the measured workspace. The Sticky tool still places at the user's touch point. A new object's inspector measures the space between the header, sheet, Fit and bottom bars, including the visual viewport. It pans at the existing zoom using the object's projected bounds and the complete resize targets. If a tall sheet would hide the upper half of the object, the sheet leaves that space to the canvas. Closing the inspector keeps the camera where it is.

“Add object” still starts with a selected rectangle and a closed inspector. The test explicitly taps Edit. “Add a sticky” still opens the inspector immediately. Keyboard placement uses the same creation reveal. The pan is a view command. One Undo removes the created object.

## Files and scope

- `packages/react/src/phone-interaction.ts` measures the initial placement centre and tracks which inspector target is newly created.
- `packages/react/src/phone-workspace.ts` measures the visible area, protects the object and its touch targets, and observes changes to sheet and viewport geometry.
- `packages/react/src/phone-sheet.tsx`, `phone-styles.ts` and `phone-resize-handles.tsx` apply the creation reveal, sheet height limit and visible corner marks.
- Three shared entry points were needed. `empty-board.tsx` routes the phone rectangle through phone placement. `board-chrome.tsx` identifies keyboard-created phone objects. `workspace-camera.ts` lets the caller measure the space behind its own sheet. Desktop callers retain their existing placement and reveal paths.
- `apps/demo/e2e/phone-placement-task164.test.ts` covers both empty-board actions, touch placement near an edge, Enter in Sticky mode and the 393 × 659 review viewport. It checks the open sheet, closed workspace, handle clearance, zoom, camera continuity and one-step Undo.

## Browser evidence

All five journeys failed on the exact base (`base-final.log`). At 390 × 844 the old sticky's top 44 px target would start at y=40.8 while the header ended at y=56. The inspector hid the corner marks. All five passed with the fix (`after.log`). Disabling only the creation pan made all five fail (`mutation.log`). For “Add a sticky” the mutation left the object's midpoint at y=388 behind a sheet starting at y=229.6.

Compare `screenshots/before/sticky-390x844-open.png` and `screenshots/after/sticky-390x844-open.png`, then the corresponding `-closed.png` files. The same directory includes the shorter phone and rectangle captures. These are Chromium touch-emulation runs. Real phone safe areas, the on-screen keyboard and physical-device WebKit are **not verified**.

## Gate

Gated implementation SHA `d7053484ed905bb1a58ea658d3c1f258d6d86218`. `npm run check` passed with 1,792 tests in 196 files. All three Playwright suites passed with `--retries=0`: 605 default, 37 shared and 4 offline. The generated seed-39 fixture was present. The logs and captures were copied before removing the disposable `~/prj/t164a` worktree.
