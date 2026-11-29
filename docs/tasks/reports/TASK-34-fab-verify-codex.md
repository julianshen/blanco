# TASK-34 U-08 Fab UI verification

## Verdict

**Fail.** Fab registers five PaintPort painters and uses the TASK-36 primitives for saved names, scalar fields, placement confirmation and the inspector gesture. The ordinary rotation probe identifies Main Wafer Route and leaves Plan A untouched. The placement form can overwrite an intervening pose, and a confirmation can commit different coordinates from the pose that triggered review. The rendered envelope, layer controls, alternative identity matching and SVG output also fail targeted checks.

## Done-check output

| Command                                                                                                                                                            | Observed output                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| `npx vitest run plugins/rack/src plugins/fab/src`                                                                                                                  | 6 files passed, 50 tests passed           |
| `npm run typecheck -w @blanco/plugin-rack -w @blanco/plugin-fab -w @blanco/demo`                                                                                   | All three workspaces exited 0             |
| `npx eslint plugins/rack plugins/fab apps/demo/e2e/rack-page.tsx apps/demo/e2e/rack.test.ts apps/demo/e2e/fab-page.tsx apps/demo/e2e/fab.test.ts --max-warnings 0` | Exit 0                                    |
| `npx prettier --check plugins/rack plugins/fab apps/demo/e2e/rack* apps/demo/e2e/fab*`                                                                             | All matched files use Prettier code style |
| `npm run e2e -w @blanco/demo -- e2e/rack.test.ts e2e/fab.test.ts`                                                                                                  | 2 passed in 3.6s in the isolated copy     |

Independent probes and mutations ran in `/tmp/blanco-rack-fab.MJ88hS`. The browser fixture used the real local adapter. The temporary probe added selection, independent transaction, text-replacement and export controls. The supplied browser case wrote `.claude/evidence/TASK-34-fab/fab-board.png` in the isolated copy.

## Invariant coverage

“Panel” refers to the supplied jsdom test beginning “registers PaintPort painters, rotates EQ-L07 in Plan B”. “Browser” refers to the supplied Playwright test beginning “U-08, PaintPort, hard rules 6 and 12”.

| Invariant                                                                      | Test or evidence                                                                                                                                                                                                                                                                                                                                                                 | Can it fail?                                                                                                                                         |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Register shapes, rules, PaintPort painters and inspector/sheet                 | All five painters and the panel ID are checked by Panel. Browser uses BoardProvider and an actual inspector. Source registers the existing shapes and rules.                                                                                                                                                                                                                     | Dropping the equipment painter registration fails Panel. Returning no paint items survives.                                                          |
| Pair colour with labels or shape, and use model dimensions                     | Painters pair themed colours with equipment labels, a dashed envelope and a route arrow. Panel and Browser do not measure any figure. An independent painter probe checks the dashed rectangle dimensions in mm.                                                                                                                                                                 | The independent probe fails for the seed's 60 mm clearance.                                                                                          |
| Rotate B without mutating A, identify affected route, distinguish hard overlap | Panel and Browser check 90°, the named route and original A placement. Independent real UI probe moves EQ-L07 over EQ-L03. The authority rejects it and preserves placement, after the UI first offers a clearance confirmation.                                                                                                                                                 | Removing review or changing the required quarter-turn fails Panel. The overlap probe distinguishes authority rejection from the incorrect preflight. |
| Keep a bound address and immutable review inputs                               | A real same-field IME probe preserves newer name text. Renaming EQ-L07 while its review is open closes the review with an alert. Apply and Rotate use separate local coordinate inputs and can commit stale or unreviewed values.                                                                                                                                                | Independent probes assert final pose and exact operation values.                                                                                     |
| Every drag issues one domain command on release, with a non-drag alternative   | The inspector gesture cancels on lost capture and rereads the current pose. A positive browser test applies an intervening pose, sees zero preview submissions, and observes a single `fab.placeEquipment` for X 540, Y 105, rotation 17°. The supplied Browser exercises generic canvas drag instead. Coordinates and rotation provide a non-drag path with validation defects. | Disabling inspector release survives Panel. The independent canvas operation assertion fails on raw placement.                                       |
| Phone find, placement, photo and location comment                              | The actual 390 × 844 touch sheet searches for L07 and opens its coordinate fields. Panel adds one comment and finds L07 but never asserts another search result is absent. The real PNG and two-comment probes fail below.                                                                                                                                                       | Disabling search filtering survives Panel. Independent tests require a real asset relation and distinct identities.                                  |
| Layer switches and source identity comparisons                                 | Panel and Browser check the initial matching counterpart. Independent checks toggle the route layer and replace the true counterpart with a namesake.                                                                                                                                                                                                                            | Both independent probes fail.                                                                                                                        |
| Export records include legend, units and plan name                             | No supplied test. The public SVG export was invoked with the registered shape lookup and the fixture scene.                                                                                                                                                                                                                                                                      | It returns all nine nodes as placeholders and lacks all three required elements.                                                                     |

## Mutants

Each mutation ran separately against `fab-ui.test.tsx` in the isolated copy and was reverted there.

| Change                                       | Outcome                                                      |
| -------------------------------------------- | ------------------------------------------------------------ |
| Omit equipment painter registration          | **Killed.** The painter lookup returned undefined.           |
| Skip review for Rotate 90°                   | **Killed.** Panel could not find the clearance confirmation. |
| Rotate by 45° instead of 90°                 | **Killed.** Panel observed 0.7854 rad instead of 1.5708.     |
| Always include each item in equipment search | **Survived.** Panel only checks the desired record appears.  |
| Return an empty equipment paint list         | **Survived.** Panel checks the function lookup.              |
| Omit inspector drag commit                   | **Survived.** Panel does not exercise the gesture.           |

## Defects

### RV34-FAB-01 — High — Untouched placement inputs overwrite a newer pose

**Reproduction.** Select EQ-L07 in Plan B. Without editing the form, commit another `fab.placeEquipment` to X 510, Y 105, rotation 17°. Click Apply placement and confirm. The UI issues X 380, Y 120, rotation 0 and reverts the newer pose. The coordinate draft comes from component initialization and does not take a TASK-36-style baseline.

**Suggested fix.** Bind the compound pose draft to the equipment ID, plan, epoch and baseline pose. Follow current values while clean and flag a changed baseline before admitting a dirty draft. Preserve exact live coordinates and rotation for unedited fields.

### RV34-FAB-02 — High — The candidate committed by confirmation can differ from the reviewed candidate

**Reproduction.** With EQ-L07 at X 380, type X 580 and click Rotate 90°. The rotate handler decides to open review based on X 380 and the new angle. Confirming sends X 580, Y 120, rotation 90. Editing fields after the review opens can also amend the values read by the confirmation callback. The shared hook captures scene revision but the caller reads its live form state when building the transaction.

**Suggested fix.** Capture the exact candidate with the review and render its findings from that candidate. Bind dependency checks to the source plan and relevant records, and consume the captured candidate once or invalidate review when the draft changes.

### RV34-FAB-03 — High — Clearing a coordinate can move equipment to zero

**Reproduction.** Clear X for EQ-L07, click Apply placement, then click the offered Confirm placement. The UI submits X 0 since `Number("")` is zero. Empty rotation and Y follow the same coercion.

**Suggested fix.** Require an explicit finite numeric string for each edited coordinate or rotation and reject blanks before calculating previews or opening review.

### RV34-FAB-04 — High — Canvas drag takes the generic raw placement path

**Reproduction.** Drag EQ-L07 from canvas X 440 to X 510 at Y 155. Preview submits nothing. Release emits one raw `node.place` with new pose X 450. The delivered fixture's canvas uses `demo.drag`, so it skips the Fab command and review flow. The inspector's `Drag to shift X` uses the intended domain operation and passed stale-pose and cancellation probes.

**Suggested fix.** Make equipment canvas drag resolve the live node and submit through the same domain placement and review path as the inspector. A hard-rule-6 regression test should check the exact operation and count, alongside capture loss.

### RV34-FAB-05 — High — Placement review treats hard overlaps as confirmable clearance

**Reproduction.** Open Plan B EQ-L07, set X to 60 and click Apply placement. The UI offers “Confirm placement” over the EQ-L03 footprint. Clicking confirm produces “Hard overlap” from the authority, which leaves X 380. The review helper computes bounding boxes and one generic findings list, separate from the unit-normalized oriented collision checks.

**Suggested fix.** Use the same pure classification or transaction estimate for review and authority. Show hard errors directly and bind confirmation only to actual clearance warnings. Apply this to pointer and non-pointer placement.

### RV34-FAB-06 — High — Photo reports ready without a durable asset relation

**Reproduction.** Attach a real 2 × 2 PNG to EQ-L07. The inspector lists the digest as “ready”, but the node has only `props.photos[id]`. Its `assetIds` and the board's `scene.assets` stay empty. The staged bytes are absent from the asset-attach transaction path.

**Suggested fix.** Atomically attach the staged asset, link it to the node and add the metadata. Surface settlement and failed writes, then verify photo availability after reopen.

### RV34-FAB-07 — Medium — Compare can substitute an unrelated namesake

**Reproduction.** Select EQ-L07 in B. Remove Plan A's actual source object `eq-l07-a` and put a distinct object with the same visible name at (200, 400), with no corresponding source link. Compare with Plan A now reports `(200, 400) mm · 0°`. The helper falls back to equality of visible names.

**Suggested fix.** Resolve counterparts through stable source identity and show a missing match when the source object disappears. Cover both equal names and renamed genuine matches.

### RV34-FAB-08 — Medium — Location comment drafts can transfer between objects and IDs can collide

**Reproduction.** Enter “Intended for Area A” and select Area B. The Area B comment input retains the draft because the shared area/obstacle/path branch reuses the same component state across selections. Separately, freeze the clock at 12345 and post “First” and “Second” on an equipment record. The only saved comment is `c-12345`, containing “Second”.

**Suggested fix.** Key the draft by object and field and discard it when the editing scope changes. Use the host ID allocator for saved comments and test same-timestamp creation and successive selection.

### RV34-FAB-09 — Medium — Layer switches do not change PaintPort output

**Reproduction.** Select Plan B and switch off Material routes. The checked state changes but the main canvas bitmap is byte-for-byte unchanged. Both layer booleans live in PlanDetails and no renderer or painter consumes them.

**Suggested fix.** Connect the controls to per-view rendering state and assert the route and dashed envelope change independently in the actual canvas.

### RV34-FAB-10 — High — The painted clearance envelope is smaller than the model envelope

**Reproduction.** Invoke the registered painter for the 120 × 70 mm EQ-L07 with 60 mm clearance. The dashed rect is `(x: -10, y: -10, w: 140, h: 90)`. Expanding the model footprint by 60 mm on each edge requires `(-60, -60, 240, 190)`. The paint code divides by 20, floors the pad at 10 and caps it at 28. This makes different clearances visually equal.

**Suggested fix.** Draw the actual resolved model clearance in the equipment's coordinate space and align its bounds with that envelope. Probe explicit units and host defaults at a fixed zoom.

### RV34-FAB-11 — Medium — The SVG export omits the plan name, units and legend

**Reproduction.** Export the shipped fixture through `exportSvg`, using `editor.shape` and placeholder fallback. The result includes nine `no-exporter` placeholders and none of “Plan B”, the units heading or the maintenance clearance legend.

**Suggested fix.** Supply vector exporters or a scene-aware export adapter that draws the plan and its legend from the same geometry and units used by the canvas. Verify the exported labels and paths.

## Rule violations

The inspected UI changes lie in the Fab presentation directory, permitted React/theme package metadata and fixture. No Fab pure rule or shared declaration changes were attributable to the UI. No module-level mutable interaction state or pure-package DOM/Konva/Yjs imports were introduced. Canvas drag bypasses the domain entry point as described above. Timestamp comment IDs and name fallback undermine stable identity. Stored names and scalar settings use the shared bindings, while pose and comment drafts need equivalent scope and revision checks. The implementer's report lists no new `[draft]` behavior. The clearance padding constants conflict with the explicit model-dimension requirement.

## Not checked

Physical camera, IME and accessibility, networked multi-client conflicts, actual upload retry and PNG export. Scene attachment failed before a persisted-photo reopen test. The SVG probe covers the public vector path.
