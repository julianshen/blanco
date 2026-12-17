# TASK-170: Housekeeping 2 (R5-J)

Polish round 5 phase 2. These are minor follow-ups from #40, #41 and #43. Apart from item 1, there is no change in behaviour.

- **Base:** `main` at `1bd406b`. **Branch:** `task/170`. **Report:** `docs/tasks/reports/TASK-170-<agent>.md`.

## What to do

1. **Esc while phone search is active** (#43): search's window-capture Escape handler (`packages/react/src/board-search.tsx:235-241`) runs before the phone toolbar's handler. With search active, the Pen style panel open and focus on the Pen style button, Esc ends the search and the panel stays open. Make Esc close the innermost open thing first: the Pen style panel, then search. Add a browser test at 390 × 844.
2. **Pen style width** (#43): `chrome-styles.ts:346-348` uses `max-width: calc(100vw - …)`, which measures the viewport, not an embedded board. Add a bounding-box test that the phone Pen style panel stays inside 0..390. If it fails, size the panel from the board's width instead.
3. **Export test** (#43): in `apps/demo/e2e/phone-sheets-visual-task165.test.ts`, select PNG, scroll the body to its last child, and check that the error alert, when it appears, is scrolled into view.
4. **Dot inset** (#40): `packages/react/src/quick-add.tsx` `sideArea` copies `freePlace`'s private inset. Export the inset from `floating-placement.ts` and import it. Add a test that in the review 8 corner case a dot sits flush with its edge (clearance 0 ± 0.5 px), so a mutation removing the inset is caught.
5. **Tidy** (#41):
   - move the `phone.*` tokens out of the `pen.*` group in `docs/design/tokens.json` and regenerate;
   - lay out `pen.chipGap` like its neighbours;
   - README: "must not" instead of "Avoid" for the Canvas stacking context;
   - Copy table: cite `index.tsx` as well for "Could not open this board.".

## Evidence

A phone screenshot for item 1. For items 2–5, the test logs and a note that rendering is unchanged.

## Rules

- Colours and sizes come only from `@blanco/theme`. Strings come from the Copy table in `docs/design/design-system.md`; add any new string to it. The hard rules in `CLAUDE.md` apply.
- Full gate on friday: `npm run check` and all three browser suites, with no retries. Use worktree `~/prj/t170a`, and delete only that. Put the tested SHA at the top of each log. If the fixtures-10000 test needs the gitignored board-39 fixture, generate it rather than counting it as a failure.
- State plainly that a real phone is not verified. The coordinator also runs phone changes in the iOS Simulator.
- Commit on `task/170` only, and never push.

Reply `DONE task/170 <sha>` or `PARTIAL task/170 <sha>`.
