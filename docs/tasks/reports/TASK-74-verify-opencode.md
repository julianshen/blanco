# TASK-74 verification: domain cases after reopen

Verdict: verified in a disposable copy. No blocking defect found. Physical devices are not
verified.

The audit covers `apps/demo/e2e/domain-cases-reopen.test.ts`, its config, the replaced tests, and
the five production files touched to make the cases pass.

## Case coverage

Every case starts from the Examples gallery, runs on both the desktop and phone projects, asserts
the scene and the visible result, waits for `Saved locally`, returns to **Your boards**, reloads
the gallery, reopens the same board by title, checks the same URL and board ID, and repeats the
outcome checks. `domain-cases-reopen.test.ts:564` generates the paired tests.

| Case | Desktop                                                                 | Phone                                                                            | Reopen outcome                                                                                 | Covered elsewhere                                               |
| ---- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| U-01 | Edits the director title and drags the subtree onto Operations Director | Edits the title, searches for the manager and confirms the cross-department move | Manager, title, both team parents and the reporting groups are unchanged                       | Org rules cover cycle rejection and crossed changes             |
| U-02 | Votes from the inspector and ends the practice round                    | Stages and submits the vote, then ends the round                                 | Round stays closed, one vote remains, the other idea is zero and voting is disabled            | Rules cover competing votes, resends and deadlines              |
| U-03 | Enters the Chinese acceptance text and drags before TR-38               | Edits acceptance text, Move to In Review and Before TR-38                        | One TR-46 in review, full text, `2 / 2`, and one matching list row                             | Rules cover competing moves; shared-server covers two editors   |
| U-04 | Drags Image Worker to the app boundary and renames the event            | Selects the boundary and renames the event                                       | Worker parent changes, edge IDs/endpoints/direction survive, labels and SVG arrows are correct | Architecture fixture covers blur, deletion and link creation    |
| U-05 | Moves a step lane and moves the review lane                             | Selects the lane, uses Move by, then checks the flow                             | No/Yes routes keep labels and direction, lane pose changes, roles update                       | Flow fixture covers atomic splitting and condition preservation |
| U-06 | Drags DB left                                                           | Selects DB and taps Move left                                                    | POST stays App → API, 201/200 returns remain, scene order and SVG arrows match                 | Sequence fixture covers branch exit and reorder                 |
| U-07 | Drags Rack A on the plan                                                | Applies a rack Y coordinate                                                      | Slots stay mounted and the elevation stays `19 of 42U · 45%`                                   | Rack rules/fixture cover last-2U claims and the losing mount    |
| U-08 | Rotates EQ-L07 and confirms the clearance review                        | Enters `90°`, applies and confirms                                               | Plan B is rotated, Plan A is unchanged, SVG has mm, Plan B and the route/clearance legend      | Fab rules/fixture cover hard overlaps and alternative isolation |

The two-device parts named in the brief stay in their current rule and fixture tests: competing
workshop votes and the two last-2U rack claims. The tests enter text directly; hardware IME and
phone keyboard behaviour are not verified.

## Replaced tests

- `example-plugin-ui.test.ts`: eight paired smoke workflows were replaced by the eight stronger
  A-07 cases. The old checks (control visible, one write, Saved locally, scene change before and
  after reload, axe) are all present in the new cases, plus the domains.md outcome. The ER table
  workflow was kept and renamed A-06; its assertions and phone 44px target check remain.
- `plugin-phone-conformance.test.ts`: the separate phone Kanban Move-to test was removed because
  U-03 now performs Move to, Before TR-38, the scene check and the reopen check on phone, with the
  44px target helper.
- `drag-alternatives.test.ts`: only the fixture IDs in TASK69-04 changed (TR-38/TR-46 instead of
  TR-43). The no-write-before-release, one-write-after-release, between-two-cards and desktop/phone
  parity assertions are unchanged.

No assertion was dropped without a stronger replacement.

## Production fixes

Each production change was reverted in the disposable copy and the relevant new case failed:

| File                                   | Revert result                                                              |
| -------------------------------------- | -------------------------------------------------------------------------- |
| `apps/demo/src/examples/index.ts`      | U-01 fails before the drag: the missing manager fixture leaves no target   |
| `plugins/kanban/src/board-surface.tsx` | U-03 fails at the missing List view control                                |
| `plugins/architecture/src/index.ts`    | U-04 fails when the SVG download never starts                              |
| `plugins/sequence/src/index.ts`        | U-06 fails loading the sequence picture path (`layoutSequence` is missing) |
| `apps/demo/src/board-files.tsx`        | U-04 fails the directed-arrow assertion in exported SVG                    |

The current files make all of them pass. The demonstration fixtures now provide the manager,
destination card, boundaries, flow branches, sequence returns, 19U rack and both fab alternatives;
the list view derives from the same ordered records; Architecture and Sequence export real picture
SVG through the shared export path.

## Commands

In the disposable copy:

```text
$ npm run check
 Test Files  98 passed (98)
      Tests  1232 passed (1232)

$ npm run e2e -w @blanco/demo
 177 passed (1.8m)
```

The e2e run includes all 16 new A-07 cases (eight cases × desktop and phone) and the retained
suite.

## Persistence mutations

Two different cases were broken in the copy by changing the demo's loaded scene before the local
adapter opens it. Both mutations preserve the in-session result and fail only after reopening.

```text
U-02: set practice.props.closed = false on every load
FAIL desktop › A-07 U-02: Spend the last practice point and close the round after reopening
  Verify the same outcome from the reopened board
  expect(getByRole('button', { name: 'Round closed' })).toBeDisabled()
  Error: element(s) not found
1 failed

U-07: while Rack A has moved, clear rackId/startU on every loaded equipment item
FAIL phone › A-07 U-07: Keep mounted slots and 45% utilization after moving Rack A after reopening
  expect(equipment(await scene(page))).toEqual(equipment(before))
  - "rackId": "rack-a", "startU": 19
  + "rackId": null, "startU": null
1 failed
```

The unmutated copy passed both cases in the full e2e run.

## Scratch files

The disposable copy, mutation script, logs and saved baselines were deleted after this report.
