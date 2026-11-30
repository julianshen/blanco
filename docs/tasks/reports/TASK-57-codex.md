# TASK-57 demo plugin UI

The nine real start-page examples use their plugins' presentation exports. Each example
completed a domain edit with exactly one IndexedDB transaction on desktop and at 390 × 844.
The edit survived reopening. The strict browser accessibility gate has two plugin-owned
findings below.

## Files

- `apps/demo/src/examples/index.ts` uses each official presentation plugin and uses its exported
  shape defaults to seed the example. Workshop uses the same actor ID as the local adapter.
- `apps/demo/src/examples/examples.test.ts` validates data against the actual example plugin's
  registered shapes and rules.
- `apps/demo/src/example-view.tsx` mounts the Org, Workshop, Kanban, Architecture and Flow
  diagram surfaces, and configures Sequence, Rack, Fab and Table for their canvas UI.
- `apps/demo/src/board-views.tsx` gives each pane its own BoardProvider and canvas session
  projection. Each pane activates its plugin's Select tool where one is supplied.
- `apps/demo/src/board-views.css` keeps the full pointer area of the existing blank split views.
- `apps/demo/src/index.tsx` shares the official registration list between the local adapter and
  BoardProvider and selects the example UI from persisted plugin metadata.
- `apps/demo/src/board-files.tsx` reads the underlying document when exporting, so Sequence
  layout props stay out of editable files.
- `apps/demo/src/style.css` lays out the diagram views and canvas inspector.
- `apps/demo/src/phone.css` applies the 44-CSS-pixel control sizing to the diagram surfaces and
  leaves phone inspector placement to the shared sheet.
- `apps/demo/e2e/example-plugin-ui.test.ts` opens each board from the actual catalog, checks the
  plugin UIs, counts transactions, scans with axe and checks the result after reload. Separate
  cases exercise split-view registration and disposal, the core and unknown inspector
  fallback, and a native Sequence export.
- `apps/demo/e2e/a11y.test.ts` scans nine examples and identifies the canvas text editor by
  accessible name now that the default inspector can also contain a text field.

## Wiring and test evidence

The first Playwright run failed four checks. The Org surface did not mount at either viewport,
and Table had no desktop inspector or phone sheet on the catalog board. The final run exercised
the following edits on both surfaces before asserting the accessibility result.

| Example      | One committed action                                            |
| ------------ | --------------------------------------------------------------- |
| Org          | Change the Platform Lead's manager to Product Engineering Lead. |
| Workshop     | Add one practice vote, with confirmation on phone.              |
| Kanban       | Move TR-46 to Backlog.                                          |
| Architecture | Connect Upload API to Image library.                            |
| Flow         | Move Revise route to the Route review lane.                     |
| Sequence     | Swap the City app and Routing API lifelines.                    |
| Rack         | Move Edge router's mount to U4.                                 |
| Fab          | Rotate the Etch tool by 90°.                                    |
| Table        | Add a field to Customers.                                       |

The split-view test activates Org once in each editor, selects a different position in each
pane, closes and reopens the right pane, and keeps the left inspector and selection intact.
Registration and disposal use the existing BoardProvider lifecycle. No demo registration API
or dependency was added.

## Demo choices

The Flow seed includes a second lane and assigns the previously unassigned steps, so the
plugin's lane-based diagram exposes all seeded steps. Org, Workshop, Architecture and Flow
also offer **Show canvas** and **Show diagram** for access to core or imported objects outside
their specialized diagram. The existing full-canvas blank split view keeps its prior layout.

## Contract problems

- **TASK57-C01, Workshop desktop.** Axe reports `label-content-name-mismatch` on four inline
  vote buttons across the two ideas. They display `+1` or `-1`; the accessible names start with
  `Vote for` or `Retract vote for`. The labels are owned by the Workshop surface. See
  [workshop-surface.tsx:306](../../../plugins/workshop/src/workshop-surface.tsx#L306).
- **TASK57-C02, Flow desktop and phone.** Axe reports `label-content-name-mismatch` on the four
  output buttons. They display `out →`; the accessible names start with `Connect from`. The labels
  are owned by the Flow surface. See [flow-surface.tsx:221](../../../plugins/flow/src/flow-surface.tsx#L221).
- **TASK57-C03, plugin shapes without registered panels.** Board.Inspector uses its generic
  inspector whenever the installed plugin supplies no applicable panel. Known examples
  include Org departments and people, Workshop themes and candidates, and Flow lanes.
  The demo displays the official panels wherever registered. Requiring a plugin-owned panel
  for every known shape needs coverage in those plugin exports or support in the inspector SDK.
  See [panels.tsx:739](../../../packages/react/src/panels.tsx#L739),
  [org/src/index.ts:81](../../../plugins/org/src/index.ts#L81),
  [workshop/src/index.ts:89](../../../plugins/workshop/src/index.ts#L89) and
  [flow/src/index.ts:99](../../../plugins/flow/src/index.ts#L99).

The axe tests remain strict. The three workflow scans that fail and the existing aggregate
scan all fail only on TASK57-C01 or TASK57-C02. Resolving either label issue requires a plugin
change outside the demo scope.

## Scoped done-check

| Command                                                                                                                                                                                                                                         | Result                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx vitest run apps/demo/src --no-color`                                                                                                                                                                                                       | 3 files and 3 tests passed.                                                                                                                                     |
| `npm run typecheck -w @blanco/demo`                                                                                                                                                                                                             | Exit 0.                                                                                                                                                         |
| `npx eslint apps/demo --max-warnings 0`                                                                                                                                                                                                         | Exit 0. The diagram switch handles all cases explicitly.                                                                                                        |
| `npx prettier --check apps/demo docs/tasks/reports/TASK-57-codex.md`                                                                                                                                                                            | All matched files use Prettier code style.                                                                                                                      |
| `npm run build -w @blanco/demo -- --outDir /tmp/blanco-t57-build`                                                                                                                                                                               | Exit 0. PWA precache includes three entries totaling 899.68 KiB. Vite warns that the 910.69 kB JS chunk exceeds its advisory 500 kB threshold.                  |
| `npm run e2e -w @blanco/demo -- e2e/example-plugin-ui.test.ts e2e/a11y.test.ts e2e/start.test.ts e2e/split-views.test.ts e2e/stage.test.ts e2e/files.test.ts e2e/phone.test.ts e2e/table.test.ts --timeout=20000 --output=/tmp/blanco-t57-done` | 49 passed and 4 failed in 40.7 s. All four failures are the strict axe results above. The 18 edit and reopen checks completed before their scans were asserted. |

## Not verified

Physical devices, hardware touch and IME composition were outside this run. The phone
workflows ran in Chromium at 390 × 844. The scoped browser suite exercised the real start page,
local persistence and the listed board workflows. The full demo e2e suite was outside this
check.

## TASK-58

Fixed TASK57-C01 and TASK57-C02 in the Workshop and Flow surfaces. Each affected accessible name
starts with the control's visible label and includes the action and object. This follows
[WCAG 2.2 SC 2.5.3](https://www.w3.org/TR/WCAG22/#label-in-name).

### New accessible names

- Workshop vote: `+1, vote for {idea}`
- Workshop retract: `-1, retract vote for {idea}`
- Flow output: `Out, connect from {step}`

Both new unit tests failed before the fixes because the expected accessible names were missing.
The Workshop test also clicks each renamed button and checks the vote count after adding and
retracting a vote. The phone probe in a temporary copy measured all four Flow output buttons at
50.7 × 44 CSS px on the real demo at 390 × 844.

### Scoped done-check

| Command                                                                                                                      | Result                                                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `npx vitest run plugins/workshop plugins/flow --no-color`                                                                    | 6 files and 46 tests passed.                                                                                                            |
| `npm run typecheck -w @blanco/plugin-workshop -w @blanco/plugin-flow`                                                        | Both exited 0.                                                                                                                          |
| `npx eslint plugins/workshop plugins/flow --max-warnings 0`                                                                  | Exit 0.                                                                                                                                 |
| `npx prettier --check plugins/workshop plugins/flow docs/tasks/reports/TASK-57-codex.md`                                     | All matched files use Prettier code style.                                                                                              |
| `npm run e2e -w @blanco/demo -- e2e/a11y.test.ts e2e/example-plugin-ui.test.ts --timeout=20000 --output=/tmp/blanco-t58-axe` | 27 passed in 21.9 s with the original strict scans. This includes the aggregate axe test, Workshop desktop, and Flow desktop and phone. |

### Workshop browser fixture follow-up

The original offline-capability test failed at its exact `Vote for Offline checklist` selector.
The fixture now uses the exact prefixed names for inline vote and retract controls. A search of
`apps/demo/e2e` found no remaining selectors using the old names. The fixture passes its scoped
ESLint and Prettier checks. See
[workshop.test.ts](../../../apps/demo/e2e/workshop.test.ts).

`npm run e2e -w @blanco/demo` passed all 145 tests in 1.2 minutes, including all seven Workshop
fixture tests and the strict axe scans. Port 4173 was free before the run. The suite ran in
`/tmp/blanco-t58-full.I1wOSL` so its screenshot and test artifacts stayed outside the checkout.

TASK57-C03 remains open in DISPOSITION.
