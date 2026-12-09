# TASK-138: Frames and canvas

Polish round 2 (`POLISH-ROUND-2.md`), phase 2.

- **Base:** `main` at `8d6b663`. **Branch:** `task/138`. **Report:** `docs/tasks/reports/TASK-138-codex.md`.
- **Agent:** Codex. Its weekly quota is low (about 9% until 10 Dec, 11:08 PM), so the work is ordered by severity:
  - Do the items in the order below.
  - Commit each item on its own, with its tests, once it passes.
  - If your quota is about to run out, stop at a commit boundary. Write the report with what is done and what is left, so another agent can finish.
- **In parallel:** Antigravity is doing TASK-140 at the same time. It touches `packages/konva/src/stage.ts` (preview-only edges, shapes-layer redraws) and `packages/export/src/png.ts`. Keep your `stage.ts` changes local to the frame title code, to keep merges simple.

Read first:

- P6, P9, P13 and P15, the M10 line and the coordinator's note on screenshot 133 in `docs/tasks/reports/REVIEW-5-hands-on.md`;
- the "TASK-131 leftovers" paragraph in `POLISH-ROUND-1.md`;
- §3.3 (frames) in `docs/design/design-system.md`.

## Work, in this order

### 1. Frame title order and hover colour (P6)

- **Title order.** Frame titles are painted on the overlay layer (`stage.ts`, around line 756), so they show above objects that overlap the title band.
  - Paint each title at its frame's place in the stacking order, so an object stacked above the frame covers the title.
  - The title must still be readable at every zoom (its screen-size font from TASK-131 stays).
- **Hover colour.** Hovering a frame or its title draws the title in `text.primary` (§3.3). At rest the title keeps its current token.

### 2. The top band of an empty frame starts a marquee (P6)

- Today a drag in the top 32 px of an empty frame's interior selects and drags the frame. It should start a marquee, the same as anywhere else inside an empty frame.
- Only the outside title (and the frame's border and handles when it is selected) grabs the frame.
- Check hit testing in `konva` and the select tool in `editor`.

### 3. A pasted frame's title is drawn below the frame (screenshot 133)

- After paste, the title "Q3 planning notes" was drawn under the frame, not above it. Reproduce it: copy a frame, then paste it at the pointer (TASK-136).
- Find the cause, for example title placement that uses a stale or flipped pose, or the frame's size before the paste settles. Fix it so a pasted frame's title sits above it, as for any frame.

### 4. Export clips text the way the canvas does (P9)

- On the canvas, a label that is too long for its object is clipped or ellipsised. In the SVG and PNG export it overflows and overlaps (10k fixture, `exports/big-crop.png`).
- Apply the canvas's rule to the export, in `packages/export/src/svg.ts` and `text-wrap.ts`: the same wrap width, the same maximum lines, the same ellipsis.
- Canvas and export must match (§3.2). Add a fidelity test next to `export-fidelity-svg.test.ts`.

### 5. Shape label editor alignment (P13)

- A shape's label is displayed centred, but the label editor opens top-left aligned.
- Open the editor with the same horizontal and vertical alignment, and the same box, as the painted label, so the text doesn't jump when editing starts or ends.

### 6. Short connectors from "Connect to…" (P15)

- Between adjacent stickies, "Connect to…" draws a 5 px connector that shows as two overlapping endpoint dots.
- Choose ports, or a minimum visible length, so the connector is visible and its arrowhead is readable. Treat touching or overlapping objects explicitly.
- The "Connect to…" list items are centred. Left-align them, as in other lists (`selection-bar.tsx` and `phone-toolbar.tsx`).

### 7. Shape labels at a low Fit (M10)

- At the phone's fallback Fit, shape labels are hidden while sticky text draws at about 5 px.
- Use one rule for both: the same minimum readable size, and the same switch to the reduced-detail rendering.

## Tests

- **Unit tests** for each item where pure logic changes: hit testing in the title band, title stacking order, export clipping, the connector length rule.
- **Browser tests** in `apps/demo/e2e/frames-canvas-task138.test.ts`, driving real input:
  - **P6 order:** a sticky overlapping a frame's title band covers the title. Poll the canvas pixels (`expect.poll`).
  - **P6 hover:** hovering a frame draws its title in `text.primary`.
  - **P6 band:** a drag starting 10 px inside an empty frame's top edge draws a marquee and selects the objects it covers, and the frame does not move.
  - **Pasted frame:** copy and paste a frame, and its title is above it.
  - **P9:** export a sticky with an overlong label to SVG; the text is ellipsised the same way as on the canvas.
  - **P13:** double-click a shape label, and the editor's text box matches the painted label's alignment.
  - **P15:** "Connect to…" between two touching stickies gives a connector at least the minimum length, and the list items are left-aligned.
  - **M10:** at the phone fallback Fit, a shape label and a sticky's text follow the same rule.
- **Each new test must fail on `8d6b663`.** Say so in the report.
- **Mutations:** for each behaviour, revert it and show which test fails.
- **Run all three browser suites on friday** (default, `-c e2e/shared-server.config.mjs`, `-c playwright.offline.config.mjs`).
  - Copy Antigravity's runner (`<scratchpad>/run-e2e-friday-140.sh`) with your own friday worktree `~/prj/t138a`, and delete only that.
  - If your sandbox can't reach friday, say so in the report, and the coordinator runs them.

## Out of scope

N15 connector routing, frame nesting rules, new frame features, the TASK-140 items.

## Done when

- `npm run check` passes.
- The new tests pass on the branch and fail on `8d6b663`.
- All three browser suites pass.
- The report lists the before and after screenshots (desktop 1440 × 900, and phone 390 × 844 for M10):
  - title order;
  - hover;
  - the band marquee;
  - the pasted frame;
  - the export crop;
  - the label editor;
  - the short connector.

Reply `DONE task/138 <sha>`, or `PARTIAL task/138 <sha>` with the items left.
