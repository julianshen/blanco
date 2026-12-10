# TASK-147: Review 6 polish (R5 to R17, P9, P14, P17, TASK-146 follow-ups)

Polish round 3 (`POLISH-ROUND-3.md`), task R3-0, second part.

- **Base:** `main` at `29a7dc7` (TASK-146 merged). **Branch:** `task/147`. **Report:** `docs/tasks/reports/TASK-147-codex.md`.
- **Agent:** Codex.
- **Order:** do the groups in the order below. Commit each numbered item on its own, with its tests, once it passes. If your quota is about to run out, stop at a commit boundary and reply `PARTIAL`.

Read first:

- section 4 "Severity P3" and the P9, P14 and P17 rows in `docs/tasks/reports/REVIEW-6-hands-on.md`;
- the Follow-ups in PR #18 (TASK-146);
- `docs/design/design-system.md` for the component you touch.

The screenshot numbers in the review are not in the repo. Reproduce each item before you fix it, and keep a before screenshot.

## Work, in this order

### Group A: TASK-146 follow-ups

1. **A reveal never zooms out.** `revealWorkspace` (`packages/react/src/workspace-camera.ts`) pans only when the caller is inside `.blanco-phone-sheet`. Other reveals of one object larger than the clear area still reach `fitCamera` (`board-chrome.tsx`, `selection-bar.tsx`, `phone-toolbar.tsx` "Move to section"). Use `revealAxis` for every reveal that has an object id, and drop the class-name test. The first-open fit with no id stays.
2. **Enter in a crowded section.** The free-spot search has no frame bound, so the new member can land outside the section's box while still its member. Keep the spot inside the section when one exists; when none exists, place it at the view centre, overlapping (do not place it outside, and do not grow the section). Multi-line text paste follows the same rule.
3. **R3 coverage.** Add a browser test that presses Delete straight after "Connect to…", while focus is on the connector target. When that target unmounts (Escape clears the selection), focus goes to the stage, not the page body.
4. **Docs.** List the `placement`, `at` and `visible` command inputs in `docs/specs/contracts.md`.

### Group B: editing and placing

5. **R5.** While an ellipse or diamond label is being edited, the shape stays drawn; the editor has no opaque rectangular background.
6. **R14.** The sticky editor covers the sticky's text box exactly, so no line crosses the sticky and the author label is not overlapped.
7. **R8.** Phone: a new section's title is selected when its editor opens, as on desktop, so typing replaces "Untitled section".
8. **R11.** Arming feedback is the same for every insert tool:
   - the "Click or drag to place" hint (Copy table) shows for Text, shapes and Section as it does for Sticky;
   - Text shows a ghost like the others;
   - the cursor is a crosshair while an insert tool is armed;
   - phone: the armed tool's dock tile is shown pressed (for a tool under More, the More tile).
9. **R17.** Phone, an insert tool armed: a tap on empty canvas places, even when it is within the touch slop of an existing object. Only a tap whose point is inside an object's box goes to that object. Reproduce first; if it does not reproduce in 20 tries at 1 to 8 px from a sticky's edge, say so and skip.
10. **R6.** A finished pen stroke is not selected while the pen stays armed. The pen panel does not cover the canvas where the user draws: dock it to the toolbar as a compact row (width, colour), and expand it on request. Follow §"Toolbar" in the design system; propose the layout in the report with screenshots.

### Group C: inspector, outline, export

11. **R9.** With several objects selected, the inspector shows one panel for the selection (shared fields, "Mixed" where values differ), not one panel per object.
12. **P14.** In the Stroke row, "None" is drawn as the design system's "no colour" swatch (not a white circle), so it differs from White. All inspector field labels use one text style.
13. **P17.** The outline's "move to frame" icon button gets the shared tooltip (`ui/tooltip`), not a native `title`, and on the phone a visible text label or a labelled menu item.
14. **P9.** The export adds "…" only when the canvas does. For the 10k fixture's one-letter labels ("b", "c", "d", "o"), canvas and export both show the bare letter. Fix the shared rule in `packages/geometry/src/label-layout.ts` or its callers, and extend the fidelity test.
15. **R12.** The Export dialog remembers the last scale and background choice for the editor instance (no module-level state, no storage). "Transparent background" is off by default `[coordinator default; the owner may change it]`. After a download starts, the dialog closes, in every scope.

### Group D: small habits (R15, R16)

16. **R15.** The selection bar does not cover a selected section's title: place the bar above the title, or below the section when there is no room. Fit leaves the content clear of the top chrome.
17. **R16.**
    - Ctrl+0 (Cmd+0 on a Mac) resets zoom to 100%, as 0 does. Add it to the shortcut sheet.
    - Duplicate puts the copy 16 units right and 16 units down from the original `[coordinator default]`.
    - "Connect to…": Cancel is a button below the list, not a list item.
    - The shortcut sheet shows that it scrolls (a fade at the cut edge, from theme tokens).

## Not in this task

| Item                                    | Goes to                                                   |
| --------------------------------------- | --------------------------------------------------------- |
| R7 pen colours                          | R3-C (X-04 pen presets)                                   |
| R16 "a new sticky uses the last colour" | R3-C (X-15 colour before placing)                         |
| R10 text box growth, font size, bold    | Later (X-16 text formatting, needs a design)              |
| R13 font embedding in SVG               | its own export task                                       |
| P8 pan speed on the 10k board           | waits for the owner's measurement on a machine with a GPU |
| N15 connector routing                   | Later                                                     |

## Tests

- **Browser tests** in `apps/demo/e2e/review6-task147.test.ts`, driving real mouse, keyboard and touch input, one or more per numbered item with a behaviour change. Use `projectNode` and `waitForCameraSettled`; canvas pixel reads poll.
- **Each new test fails on `29a7dc7`.** Say so per test in the report.
- **Mutations:** for each item, revert it alone and name the test that fails. Save each mutation's diff next to its log.
- **Unit tests** where pure logic changes (reveal, free spot in a section, label ellipsis, duplicate offset).
- **Run all three browser suites on friday** with the configured workers and no retries (worktree `~/prj/t147a`, delete only that). Record the commit SHA at the top of each suite log.
- If you change an existing test, list it in the report with the reason, and keep its assertions.

## Rules

- Colours and sizes come only from `@blanco/theme`. New copy goes in the Copy table of `design-system.md`.
- No module-level mutable state (hard rule 3). Every phone target is at least 44 × 44 CSS px (hard rule 12).
- Commit on `task/147` only. Never push.

## Done when

- `npm run check` passes.
- The new tests pass on the branch and fail on `29a7dc7`.
- All three browser suites pass.
- The report lists before and after screenshots per item: desktop 1440 × 900, and phone 390 × 844 for items 1, 7, 8, 9 and 13.

Reply `DONE task/147 <sha>`, or `PARTIAL task/147 <sha>` with the items left.
