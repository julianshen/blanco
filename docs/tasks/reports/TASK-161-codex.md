# TASK-161 — Keep selection actions clear of the dock

At 1440 × 900, Align → Top could leave all four selection buttons behind the dock. The placement hook already received the new selection bounds. When all four positions around those bounds were blocked, it switched to a sheet and assigned bottom centre without testing that position. In the demo, the canvas sits in a fixed-position stacking context, so increasing a child's stacking order alone could still leave it behind the dock.

The sheet now searches the available space around board controls, the selection and nearby objects. At each candidate horizontal position it checks the available vertical intervals. The existing observer remeasures when a control appears, disappears or resizes. If every position is occupied, the sheet prioritizes the dock, history, zoom controls and minimap. When even those overlap the best position, React mounts the sheet directly in the same board's stacking context so its buttons receive pointer input.

## Regression evidence

- On `9253867`, the test places two stickies using the toolbar and pointer, Shift-selects them among four neighbouring notes, then chooses Align → Top. Fill, Align, Selection actions and Details overlapped the dock or failed the centre hit-test. The test confirms that the two notes actually aligned before checking the buttons.
- On the fix, the whole selection bar clears the neighbouring stickies. Every visible button clears the four control rectangles and receives the hit at its centre. Clicking Selection actions opens its menu.
- A second journey checks the same bounds and hit targets after Align, Distribute, a nudge, Undo, Redo, opening the minimap, panning, zooming, Fit, resizing the window, selecting Pen and expanding or closing its settings. It verifies that the poses and camera actually change.
- A separate fixture expands the dock to fill the board. The base fails the centre hit-test. On the branch every button remains reachable, and clicking Selection actions opens the crowded-layout dialog. A geometry test checks the choice when every position intersects a control.
- Removing the dock from the measured surfaces on the fixed code reproduces the Align failure. A separate screenshot check during development found that avoiding the dock alone could still cover a neighbouring note. The committed test asserts clearance from those notes too.

The SHA-tagged logs and the 1440 × 900 screenshot pair (`before.png`, `after.png`) are in `/tmp/blanco-task161-evidence/`. Browser work ran in Chromium on Linux with zero retries. The base and mutation logs record the underlying commit; the base had the new test overlaid and the mutation excluded the dock from the obstacle list.

## Final gate

On 2026-12-14, `bafd5fc` passed `VITEST_MAX_WORKERS=3 NODE_OPTIONS=--max-old-space-size=8192 npm run check` (1,773 tests across 194 files). The three focused browser tests passed. On the exact base the Align and unavoidable-overlap cases failed, and the navigation case passed. Removing the dock from the branch's obstacle list failed the Align case with all four button names.

| Playwright suite on friday                        | Passed |
| ------------------------------------------------- | -----: |
| `npm run e2e -w apps/demo -- --retries=0`         |    568 |
| `npm run e2e:shared -w apps/demo -- --retries=0`  |     36 |
| `npm run e2e:offline -w apps/demo -- --retries=0` |      4 |
