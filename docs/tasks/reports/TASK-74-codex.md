# TASK-74 domain cases after reopen

The [paired Playwright cases](../../../apps/demo/e2e/domain-cases-reopen.test.ts) run U-01
through U-08 at the suite's desktop viewport and its 390 × 844 touch and mobile settings.
Each starts from Examples and uses the demo controls. It verifies the scene and the UI, checks
“Saved locally”, returns to **Your boards**, reloads the gallery, and opens the same entry. The
second assertion uses the original board ID and the same outcome checks. Desktop drags assert
no writes before release and one write afterward. The paired tests retain the replaced tests'
axe coverage.

## Cases by surface

| Case and test name                                                | Desktop actions                                                                     | Phone actions                                                                                   | Assertions before and after reopen                                                                                                                                                                                 | Coverage elsewhere                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| U-01 — Reparent Engineering Director and keep both teams          | Edit the director's title and drag the subtree onto Operations Director.            | Edit the title, search for Operations Director, and confirm the cross-department move.          | The new manager and title are in the scene and reporting tree. Platform and Product retain their IDs and still report to Engineering Director.                                                                     | The [Org rules](../../../plugins/org/src/rules/rules.test.ts#L70) cover cycle rejection and crossed changes producing a valid tree. The [Org fixture](../../../apps/demo/e2e/org.test.ts#L187) covers selection changes during composition. The same title-and-move result is checked sequentially here.                                                                    |
| U-02 — Spend the last practice point and close the round          | Vote from the inspector, check that the point is spent, and end the practice round. | Stage the vote in the sheet, submit it, and end the practice round.                             | The round remains closed. The selected idea keeps its one vote, a second idea stays at zero, and voting is disabled.                                                                                               | [Workshop rules](../../../plugins/workshop/src/rules/rules.test.ts#L95) cover same-account competing votes, resends and deadline rejection. The [countdown fixture](../../../apps/demo/e2e/workshop.test.ts#L130) covers time updating without a scene edit. The [server restore test](../../../apps/server/src/recovery.test.ts#L1179) covers closing an old shared round. |
| U-03 — Move TR-46 into review and keep its acceptance text        | Enter the Chinese acceptance text and drag the card before TR-38 in In Review.      | Edit the text in the sheet and use Move to, In Review, Before TR-38.                            | Exactly one TR-46 is in review. Its acceptance text is complete, the column shows 2 / 2, and the separate list shows one row with the same status.                                                                 | [Kanban rules](../../../plugins/kanban/src/rules/rules.test.ts#L139) cover competing moves. [Shared-server Playwright](../../../apps/demo/e2e/shared-server.test.ts) covers the two-editor flow. These runs enter the completed string without hardware IME.                                                                                                                |
| U-04 — Move Image Worker with links and rename its event          | Drag the worker to Application services and rename the incoming event.              | Set Boundary in the inspector sheet and rename the event.                                       | Worker membership changes while the IDs, endpoints and direction of queue and storage links survive. The inspector, diagram, and directed SVG show the renamed event and component labels.                         | [Architecture fixture tests](../../../apps/demo/e2e/architecture.test.ts) cover unchanged-field blur, deletion and link creation.                                                                                                                                                                                                                                           |
| U-05 — Keep Yes and No routes and owners through a lane move      | Drag Inspect route into Route updates. Drag the review lane on the canvas.          | Select the destination lane on the sheet, then move the review lane with Move by on the canvas. | No returns via revision and review. Yes reaches Schedule then Publish. Both routes keep their direction and labels, the lane's pose changes without changing its owner, and the reassigned step shows Contributor. | [Flow fixture](../../../apps/demo/e2e/flow.test.ts) separately checks atomic edge splitting and preservation of the source condition.                                                                                                                                                                                                                                       |
| U-06 — Move DB left without changing calls or the two returns     | Drag DB left on the timeline.                                                       | Select DB and tap Move left.                                                                    | Participant placement changes. POST still runs App → API and the named branches return 201 and 200. Scene order and branch membership stay intact, and SVG renders the matching forward and return arrows.         | [Sequence fixture](../../../apps/demo/e2e/sequence.test.ts) covers branch exit, event reorder, and inspector explanations at either end of the timeline.                                                                                                                                                                                                                    |
| U-07 — Keep mounted slots and 45% utilization after moving Rack A | Drag Rack A on the plan.                                                            | Apply a rack Y coordinate through Rack position.                                                | Rack position changes. All mounts stay on their original slots, and the elevation reports 19 of 42U · 45%.                                                                                                         | [Rack rules](../../../plugins/rack/src/rules/rack.test.ts#L54) cover both acceptance orders for competing last-2U claims. The [rack fixture](../../../apps/demo/e2e/rack-fab-regressions.test.ts#L401) checks the losing equipment stays unassigned.                                                                                                                        |
| U-08 — Rotate EQ-L07 in Plan B and keep Plan A fixed              | Use Rotate 90° and confirm the clearance review.                                    | Enter 90° with the rotation field, apply, and confirm the clearance review.                     | Plan B shows the affected Main Wafer Route, a 90° rotation and unchanged model dimensions. Plan A keeps its pose. SVG includes Plan B, mm and the clearance and route legend.                                      | [Fab fixture](../../../apps/demo/e2e/fab.test.ts) covers plan dragging in addition to rotation. [Fab rules](../../../plugins/fab/src/rules/rules.test.ts) cover hard overlaps, clearance warnings and alternative isolation.                                                                                                                                                |

## Defects found and fixed

- The original browser run reported 16 failures. The shipped examples omitted the specified
  manager, destination card and starting column, worker boundaries, complete flow branches, DB
  and its two returns, 19U of existing mounts, and the EQ-L07 alternatives. The practice round
  started with three points. The fixtures now provide the scenarios through the normal Examples
  route. [Examples](../../../apps/demo/src/examples/index.ts)
- The Kanban test reached the revised board and timed out waiting for “List view” on both
  surfaces. The list now derives from the same ordered columns and card records as the board,
  including selection. [Board and list](../../../plugins/kanban/src/board-surface.tsx)
- Architecture and Sequence reached their edited states and timed out waiting for the SVG
  download. Both triggered the generic missing-exporter dialog. Architecture now exports named
  shapes and directed links, including the current event. Sequence picture export uses the same
  layout and painters as the canvas. Editable `.blanco` export still uses the stored scene, as
  checked by the existing D-04 test. [Picture export](../../../apps/demo/src/board-files.tsx),
  [Architecture](../../../plugins/architecture/src/index.ts), [Sequence](../../../plugins/sequence/src/index.ts)

The new cases replace the eight older paired example smoke workflows and the overlapping phone
Kanban move. ER tables and the focused gesture, validation, and collaboration fixtures remain.

## Persistence mutation

I copied the working tree and dependencies to a temporary directory and used a separate, freshly
allocated loopback port. The mutation inserted a transformation after the demo IndexedDB load
which rewrote the workshop practice round's loaded `closed` value to `false`. This preserved the
in-memory close and its save notification.

```text
$ npm run e2e -w apps/demo -- domain-cases-reopen.test.ts -g 'desktop.*U-02' --reporter=line
Running 1 test using 1 worker
FAIL desktop › A-07 U-02: Spend the last practice point and close the round after reopening
  Verify the same outcome from the reopened board
  expect(locator).toBeDisabled() failed
  Locator: getByRole('button', { name: 'Round closed', exact: true }).first()
  Error: element(s) not found
1 failed
exit 1
```

The edited-board assertion and the gallery navigation completed before the failing assertion.
The unmodified case passed in the full suite. The temporary copy was deleted.

## Verification

```text
$ npm run check
> npm run format:check && npm run lint && npm run typecheck && npm run test
All matched files use Prettier code style!
> eslint . --max-warnings 0
> npm run typecheck --workspaces --if-present
> vitest run
 Test Files  98 passed (98)
      Tests  1232 passed (1232)
   Duration  29.93s
exit 0

$ npm run e2e -w apps/demo
> playwright test
Running 177 tests using 1 worker
177 passed (2.5m)
exit 0

$ npm run e2e -w apps/demo -- domain-cases-reopen.test.ts -g U-08 --reporter=line
Running 2 tests using 1 worker
2 passed (3.9s)
exit 0
```

An earlier full browser run had all 16 new cases pass and two existing cases fail. The
between-cards Kanban test assumed the old example layout. Its updated setup still compares a drop
with the phone's placement command and passed in the full retry. The unchanged writer-lease test
timed out in that first run and passed in the retry. The final Fab seed moves the route just beyond
the unrotated envelope so the existing example validator passes and rotation still triggers review.
The two Fab browser cases were rerun after that seed adjustment.

Physical devices and hardware IME were not verified.
