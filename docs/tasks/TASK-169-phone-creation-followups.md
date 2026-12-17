# TASK-169: Phone creation follow-ups (R5-I)

Polish round 5 phase 2. These are follow-ups the verifier listed in #42 (TASK-164).

- **Base:** `main` at `1bd406b`. **Branch:** `task/169`. **Report:** `docs/tasks/reports/TASK-169-<agent>.md`.

## What to do

1. **Camera snap-back:** `packages/react/src/phone-workspace.ts:135`. The creation reveal effect depends on the `node` object and keeps `previousArea` inside the effect.
   - Bug: create a sticky, pan the canvas with the inspector open, then tap a colour swatch. The camera jumps back to the object.
   - Fix: key the effect on the node id and read the current node inside `measure`, or keep `previousArea` in a ref. A colour or text change must never move the camera.
2. **`createdTarget` lifetime:** `packages/react/src/phone-interaction.ts:164-165, 243, 364`. It is cleared only when the target changes or the sheet closes.
   - Problems: swiping the creation sheet to full keeps the height cap. An object made with "Add object" still runs the creation reveal on an Edit tapped minutes later.
   - Fix: clear it once the creation sheet has opened and then changed size or detent, on any selection or mode change, and when the user pans.
3. **Keyboard:** the creation reveal can pan while the on-screen keyboard is up (visualViewport resize or scroll), which the old reveal skipped (`phone-sheet.tsx:55`). Skip the creation pan while the keyboard is up.

## Tests

Write browser tests at 390 × 844 with touch input. Each must fail on `1bd406b` and be mutation-tested.

- Add a sticky, pan with the inspector open, change the colour: the camera does not move.
- Add object, close, pan, then tap Edit: no creation reveal runs (the camera does not move) and the sheet is not capped.
- Add a sticky, drag the sheet to full: the cap is gone.
- Keyboard: simulate a visualViewport shrink while the creation sheet is open, as the Q-05 test does (`phone-polish-editor.test.ts:94`): no creation pan runs during it.
- The TASK-164 tests in `phone-placement-task164.test.ts` still pass.

## Evidence

Phone screenshots of the colour-change case, before and after.

## Rules

- Colours and sizes come only from `@blanco/theme`. Strings come from the Copy table in `docs/design/design-system.md`; add any new string to it. The hard rules in `CLAUDE.md` apply.
- Full gate on friday: `npm run check` and all three browser suites, with no retries. Use worktree `~/prj/t169a`, and delete only that. Put the tested SHA at the top of each log. If the fixtures-10000 test needs the gitignored board-39 fixture, generate it rather than counting it as a failure.
- State plainly that a real phone is not verified. The coordinator also runs phone changes in the iOS Simulator.
- Commit on `task/169` only, and never push.

Reply `DONE task/169 <sha>` or `PARTIAL task/169 <sha>`.
