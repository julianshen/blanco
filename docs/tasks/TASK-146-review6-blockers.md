# TASK-146: Review 6 blockers (R1 to R4)

Polish round 3 (`POLISH-ROUND-3.md`), task R3-0, first part.

- **Base:** `main` at `584eefe`. **Branch:** `task/146`. **Report:** `docs/tasks/reports/TASK-146-codex.md`.
- **Agent:** Codex.
- **Order:** do the items in the order below. Commit each item on its own, with its tests, once it passes. If your quota is about to run out, stop at a commit boundary and reply `PARTIAL`.

Read first:

- R1 to R4 in `docs/tasks/reports/REVIEW-6-hands-on.md`: steps, expected, actual;
- the owner decision "Arm, then place" in `POLISH-ROUND-2.md`;
- E-02 and E-06 in `docs/specs/product.md`.

The screenshot numbers in the review are not in the repo. Reproduce each item yourself before you fix it.

## Work, in this order

### 1. R2: objects placed inside a section are not its members

- **Problem.** Arm Sticky, a shape or Text and click inside a section. The new object has no parent, so:
  - dragging the section by its title leaves the object behind;
  - Export, Section gives an empty frame;
  - the outline lists the object under "Outside sections".

  In review 6 this happened for 10 of 10 placed objects. An object dragged into a section does become a member, so only placement is broken.

- **Likely cause.** `placeNode` in `packages/react/src/board-provider.tsx` takes the parent only from `editor.view().groupPath`, never from the section under the placement point. Confirm this before you change it.
- **Fix.**
  - A placed object joins the section that contains it, by the same containment rule a drag-and-drop uses. Reuse that rule; don't write a second one.
  - The pose is stored in the section's local space.
  - A new Section is never parented to another section.
  - Placement and membership stay one transaction, so one undo removes the object.
- **Paths to cover:** click, drag-to-size, Enter (placement at the view centre), Keep placing, the phone tap, and paste at the pointer if it has the same gap. Check paste, and say in the report what you found.

### 2. R1: on the phone, a shape's sheet zooms the board to 1%

- **Problem.** On the phone (390 × 844), placing a rectangle, ellipse or diamond, or tapping Edit on an existing one, opens the shape's sheet and the camera zoom drops to 0.01. It stays there after Done, so the board looks empty. This happened 4 times out of 4. Stickies and text are fine.
- **Likely cause.** The sheet for a shape is taller than the one for a sticky, and the camera fits the object into the few pixels left above it. Start in `packages/react/src/workspace-camera.ts` (`usePanelReveal`, `frameWorkspace`). TASK-136 added the 1% floor that the zoom now lands on.
- **Fix.** Revealing an object for a panel or sheet may pan the camera. It must never zoom out below the current zoom. When the clear area is too small to show the object, pan so that the object's top edge is visible and leave the zoom alone. The inspector reveal already works this way on desktop ("pans the selection just enough and preserves zoom", `polish-placement.test.ts:222`). Make the phone sheet follow the same rule.

### 3. R3: Delete is ignored after Select all, once a "Connect to…" connector exists

- **Problem.** Two stickies A and B. Select A, "⋯", Connect to…, pick B. Escape twice, click the empty canvas, Ctrl+A, Delete. Nothing is deleted and there is no message. Keyboard focus sits on the element named "Connector from Sticky note: A to Sticky note: B". Delete from the "⋯" menu works, and so does the same sequence with a connector drawn by the Connector tool.
- **Fix.** Find why focus lands and stays on the connector's accessible target after "Connect to…" (see `packages/react/src/connector-targets.tsx` and the picker's focus return). Then make Delete and Backspace act on the selection from there. Either the focused connector target forwards board shortcuts, or focus returns to the stage when the picker closes. The link announcement and the focus on the confirmed link are specified in G-21, so keep them.

### 4. R4: shortcuts do nothing on a newly opened board until the canvas is clicked

- **Problem.** Open a board from the home page, by its link, by Blank board or by Import file, then press N, T, D or 0. Nothing happens, because focus is on the page body. After one click on the canvas the keys work.
- **Fix.** When a board opens, the stage takes focus, unless something else on the page legitimately holds focus (a dialog, the rename field, a panel opened by the route). Two rules to respect:
  - No module-level state (hard rule 3). Two boards mounted on one page must not steal focus from each other, so the embedding API needs a way to opt out (for example an `autoFocus` prop on the Board, `[draft]`, on by default in the demo only).
  - Q-04 focus order stays: header, tools, content, panel.

## Tests

- **Unit tests** where pure logic changes: the containment rule on placement, and the reveal that never zooms out.
- **Browser tests** in `apps/demo/e2e/review6-task146.test.ts`, driving real input:
  - **R2 (section membership):**
    - place a sticky, a rectangle and a text inside a section, by click and by Enter;
    - each has the section as parent;
    - dragging the section's title moves them with it;
    - the Export, Section preview is not empty;
    - one undo removes one object.
  - **R2 (phone):** tap to place inside a section; the object is a member.
  - **R1:** in the phone viewport, place a rectangle and then Edit an existing one. The zoom is unchanged and the rectangle is visible above the sheet. Poll the camera, and check the object's projected box against the sheet's top with `projectNode` from `camera-projection.config.ts`.
  - **R3:** the exact review sequence. All three objects are deleted, and one undo restores them.
  - **R4:** open a blank board and press N with no click: the Sticky tool is armed. Do the same after Import file, and after opening an existing board from the home page.
- **Each new test fails on `584eefe`.** Say so in the report.
- **Mutations:** for each behaviour, revert it and show which test fails.
- **Run all three browser suites on friday** (default, `-c e2e/shared-server.config.mjs`, `-c playwright.offline.config.mjs`), with no retries, in your own friday worktree `~/prj/t146a`. Delete only that.

## Out of scope

R5 to R17, the rest of P8, P9, P14 and P17 (they go to the second R3-0 task), the X-01 to X-16 features, N15.

## Done when

- `npm run check` passes.
- The new tests pass on the branch and fail on `584eefe`.
- All three browser suites pass.
- The report lists before and after screenshots: desktop 1440 × 900 for R2, R3 and R4, and phone 390 × 844 for R1 and R2.

Reply `DONE task/146 <sha>`, or `PARTIAL task/146 <sha>` with the items left.
