# TASK-67 — Non-drag alternatives

**Hard rule 12 remains partial.** The new Playwright suite checks the available alternatives and
the committed results. Seven failing probes ran in a copy outside the checkout. This task
changes only the new test file and this report.

## Inventory

The test titles below omit the common `TASK-67:` prefix. The domain placement rows use
the suffix “commits the same result by drag and by desktop and phone controls”.

| Drag or requested operation           | Non-drag route and evidence                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Core object move                      | Inspector X gives the same pose as a horizontal drag in one durable write on desktop and phone. **core horizontal move matches the pose field in one durable write**. Diagonal move has a gap in TASK67-01.                                                                                                                                                             |
| Core multi-object move                | Phone selection mode can translate two objects in one drag and one transaction. The non-drag controls cannot perform that translation in one action. TASK67-06.                                                                                                                                                                                                         |
| Core resize                           | The W and H inputs work individually on desktop and phone. **width, height and angle fields each persist a single pose change**. The shipped canvas exposes no resize handle for a drag baseline.                                                                                                                                                                       |
| Core rotate                           | The Rotation input accepts degrees and stores radians in one write on both surfaces. **width, height and angle fields each persist a single pose change**. The shipped canvas exposes no rotate handle.                                                                                                                                                                 |
| Marquee and multiple selection        | Core Select in the desktop right-hand split view supports Shift-click. Phone More → Select multiple supports sequential taps. Both select the same two IDs with zero writes. **desktop Shift-click and phone Select multiple change only view selection**. Konva has marquee hit testing and preview drawing, with no registered tool that starts or commits a marquee. |
| Free connector creation               | Desktop Connector drag and two clicks produce exactly the same two free endpoints in one write. **desktop connector drag and two clicks create identical free endpoints**. Phone connection mode has a gap for free endpoints in TASK67-02.                                                                                                                             |
| Connector endpoint reattachment       | No shipped gesture or non-drag action edits an existing generic connector's endpoints. TASK67-08 records the feature gap.                                                                                                                                                                                                                                               |
| Architecture port connection          | **Architecture Connect endpoints preserves the dragged port pair in one transaction** compares the exact two port IDs, endpoints, type and text with the DOM port drag. Both desktop and phone forms are exercised.                                                                                                                                                     |
| Flow port connection                  | **Flow branch form preserves the drag endpoints and commits one optional condition** checks the same bound port IDs and endpoints for a branch with no condition. A second phone run sets an explicit condition and checks that it persists with the same endpoints.                                                                                                    |
| Table field port links                | **two phone taps make a durable link between named Table field ports** commits one bound relationship and preserves existing links. Desktop clicks at those ports create point endpoints. TASK67-05.                                                                                                                                                                    |
| Table field reorder                   | **Table Move up reorders stable fields and keeps port endpoints** asserts one durable write, exact part ID order and unchanged edges on both surfaces. The field list exposes button reordering and has no field drag handle.                                                                                                                                           |
| Kanban move across columns            | **Kanban cross-column move** compares dropping before the first card with Move to → Column → First, using the shipped gallery board. Interior placement has a gap in TASK67-04.                                                                                                                                                                                         |
| Kanban reorder within a column        | **Kanban within-column reorder** starts with two cards in the same column and compares dragging the second card to the top with Move to → First. Column records themselves have no shipped drag. See TASK67-04 and TASK67-07.                                                                                                                                           |
| Org reporting line                    | **Org reporting-line reparent** compares changing manager by drag with Change manager → Search manager → Confirm move. Full committed node and edge arrays preserve the subordinate relationships.                                                                                                                                                                      |
| Workshop idea placement               | **Workshop theme assignment** compares dragging an idea into another theme with the Theme field.                                                                                                                                                                                                                                                                        |
| Architecture boundary placement       | **Architecture boundary placement** compares dropping the worker into Application services with the Boundary field. Existing dependency edges are identical.                                                                                                                                                                                                            |
| Flow swimlane placement               | **Flow swimlane assignment** compares step drag with the Lane field. The committed step and responsible role agree.                                                                                                                                                                                                                                                     |
| Rack floor-plan placement             | **Rack floor-plan placement** compares dragging R02 with a coordinate edit and Apply position. The mounted equipment records agree.                                                                                                                                                                                                                                     |
| Rack equipment mount                  | **Rack equipment slot mounting** compares dropping App Server in the U3–U14 range with the Equipment and Start U fields followed by Mount equipment. Rack, face and slot records agree.                                                                                                                                                                                 |
| Fab equipment placement               | **Fab equipment canvas placement** and **Fab equipment inspector placement** compare each gesture with X → Apply placement → Confirm placement. Both forms commit one transaction, and the complete Plan A records agree.                                                                                                                                               |
| Fab rotation                          | **Fab Rotate 90° confirms one Plan B edit and leaves Plan A intact** verifies the button and review on both surfaces. The inspector rotates by button or field and exposes a drag handle for X translation only.                                                                                                                                                        |
| Sequence horizontal lifeline ordering | **Sequence lifeline placement** compares moving DB left by drag with Move left. The committed lifelines and endpoints agree.                                                                                                                                                                                                                                            |
| Sequence vertical event ordering      | **Sequence event reordering** compares dragging Lookup above POST with Move up. The full committed scene records preserve event endpoints. Existing branch-exit review is exercised separately in `sequence.test.ts`.                                                                                                                                                   |
| Pan                                   | **a pan drag, desktop scroll and phone Pan down have the same camera effect without writes** compares a 44 px camera displacement with zero scene transactions. The phone More and Pan down buttons are measured.                                                                                                                                                       |
| Zoom                                  | **desktop modified scroll zooms about its anchor without a document write** checks the factor and cursor anchor. Phone pinch changes scale, with a gap for equivalent non-drag controls in TASK67-03.                                                                                                                                                                   |
| Freehand                              | Exempt under Q-06. The inventory found a freehand painter and no shipped demo drawing gesture.                                                                                                                                                                                                                                                                          |

For drag comparisons, the suite takes a settled desktop drag as the reference. The desktop and
390 × 844 phone alternatives start from fresh fixtures. Domain tests check the sequence and
submission counts, plus committed nodes and edges. Real gallery tests check the durable write
count and the existing save indicator. A connection comparison excludes the freshly allocated
edge ID and checks its stable endpoints and content. Selection and camera tests require zero
writes. Phone measurements use both DOM bounding-box axes for each form control used. Canvas
object taps use the unrotated zoom-1 fixture bounds. Several Rack, Fab and Sequence cases use
the existing fixture selection hook as setup and measure the action controls that follow.
Native select popups belong to the browser. The tests measure the closed select target.

## Findings

### TASK67-01 — Diagonal pose editing takes two transactions

Open a blank board with one sticky note at `(72,155)`. Drag it by `(40,35)`. The note reaches
`(112,190)` in one write. On a fresh copy, select the note, fill X with `112` and tab out, then
fill Y with `190` and tab out. The pose matches on both desktop and phone. Each takes two
writes, leaving a visible intermediate pose after X. `PoseField` in
`packages/react/src/panels.tsx` submits each field on blur. A grouped pose apply or a
non-drag move command with both offsets would allow one write.

### TASK67-02 — Phone Connector cannot place free endpoints

On a blank desktop board, select Connector and drag between `(140,245)` and `(310,310)`.
Two clicks at the same points also yield one edge with two `point` endpoints. At 390 × 844,
choose Insert → Connector and tap the same two empty points. The live feedback is
“Tap an object to choose a port”. The expected one edge and one write are both zero.
`connectTap` in `packages/react/src/phone-interaction.ts` requires an object hit.
Provide a way to choose a free point in phone connection mode.

### TASK67-03 — Phone pinch zoom has no equivalent button or position field

On the phone proxy, send two touches at `(140,310)` and `(240,310)`. Move them apart to
`(115,310)` and `(265,310)`. The camera reaches 1.5×, with zero document writes. Open
More → Camera. The controls are Fit board, Pan left, Pan right, Pan up and Pan down.
Fit board calculates its own zoom and cannot supply an arbitrary scale. Add Zoom in and Zoom out,
or a zoom field, with 44 × 44 targets.

### TASK67-04 — Kanban Move to cannot choose an interior position

In the gallery Kanban board, move TR-43 to the end of Backlog. Drag TR-46 from In Review to the
top half of TR-43. One write yields `TR-41, TR-46, TR-43`. On fresh copies at both viewport
sizes, open TR-46 → Move to → Backlog. The complete position action list is First, Last and
Cancel. Neither command can commit the middle position in one transaction. The drag path in
`plugins/kanban/src/board-surface.tsx` already supplies a stable “before card” ID. The inspector
could offer the same destination by ID.

### TASK67-05 — Desktop Connector drops Table field port identity

Open the Table fixture on desktop. Select Connector and click the exact painted positions of
customers' email output and orders' ID input. The edge count increases by one. The stored
endpoint kinds are `["point","point"]`, with no target or port IDs. The phone flow binds the
same named ports and survives a durable write. Desktop `chromeTools` builds two free points.
A desktop port picker or port-aware Connector alternative should preserve the field IDs.

### TASK67-06 — Phone has no one-action translation of a selection

On a blank phone board, select two stickies with More → Select multiple. Arrange shows Back,
Align left and Group. Close Arrange, choose Done and drag a selected sticky by `(35,15)`.
Both stickies move by that delta in one write. The non-drag controls offer alignment, group
creation and per-object pose edits. None gives the same single translation with both object
records kept independent. Add a selection nudge or a two-axis selection offset.

### TASK67-07 — Done can leave the same Kanban card unable to reopen its phone actions

At 390 × 844 open the gallery Kanban board. Tap TR-46 and verify Move to is visible. Tap Done.
Tap TR-46 again without selecting another card in between. The dialog stays closed and the
second attempt to reach Move to times out. The card remains selected and the follow-selection
sheet does not reopen. The passing reorder test leaves the sheet open across the two moves.
Tapping a selected card with its sheet closed should reopen its actions.

### TASK67-08 — Generic endpoint reattachment is unshipped

On a blank board create a connector and select it. The shipped core command table exposes
`core.edge.connect` and `core.edge.delete`. The Canvas stage paints and hit-tests existing
edges without endpoint handles or a reattach tool, and the toolbar and sheet expose no
reattachment action. This is an inventory finding about the requested feature. There is no
current reattachment drag against which to compare an alternative.

## Checks

```text
$ npm run e2e -w @blanco/demo -- drag-alternatives.test.ts --output /tmp/blanco-task67-verified --reporter=line
  23 passed (19.7s)

$ npm run e2e -w @blanco/demo -- drag-alternatives.test.ts plugin-phone-conformance.test.ts --output /tmp/blanco-task67-done --reporter=line
  32 passed (24.2s)

$ npx --no-install vitest run apps/demo --no-color
Test Files  3 passed (3)
     Tests  3 passed (3)

$ npm run typecheck -w @blanco/demo
> tsc --noEmit -p tsconfig.json

$ npx --no-install eslint apps/demo --max-warnings 0
(exit 0, no output)

$ npx --no-install prettier --check apps/demo/e2e/drag-alternatives.test.ts docs/tasks/reports/TASK-67-codex.md
All matched files use Prettier code style!
```

The scratch case sources are in `/tmp/blanco-task65-local-6MNUBZ/apps/demo/e2e/task67-gap-probes.test.ts`.
The first scratch run failed five assertions at their stated conformance expectations. In the
second, the Kanban panel opened on the first tap and failed to reopen after Done. The
multi-selection drag moved both stickies in one write, and the equivalent control was absent. Their logs are `/tmp/task67-red.log` and `/tmp/task67-extra.log`.
Physical-device touch, native select target sizing, and on-device keyboard behavior remain
unverified. The Table port test uses individually hittable ports at zoom 1. It does not
exercise the overlapping-port picker at reduced zoom.
