# TASK-67 and TASK-69 verification (OpenCode)

Codex authored TASK-67 (the non-drag inventory) and TASK-69 (the fixes). This run reproduced the
eight TASK-67 findings against the working tree and against per-finding reverts of the TASK-69
fixes in a scratch copy outside the repository. All probes use the committed demo and the
uncommitted TASK-69 changes; Codex's `apps/server` and `apps/demo/e2e/shared-server*` work was left
untouched.

## Verdicts

| Finding   | Verdict   |
| --------- | --------- |
| TASK67-01 | **Fixed** |
| TASK67-02 | **Fixed** |
| TASK67-03 | **Fixed** |
| TASK67-04 | **Fixed** |
| TASK67-05 | **Fixed** |
| TASK67-06 | **Fixed** |
| TASK67-07 | **Fixed** |
| TASK67-08 | **Fixed** |

## Checks run

The suite ran in a scratch copy of the working tree so per-finding reverts could be applied without
touching the checkout. Port 4173 was held by an unrelated process, so the scratch demo Vite ran on 4174.

```text
$ npm run e2e -w @blanco/demo -- drag-alternatives.test.ts --reporter=line
  31 passed (28.2s)          (23 TASK-67 inventory + 8 TASK69 tests)

$ npx vitest run packages/editor packages/react plugins/kanban plugins/table apps/demo --no-color
Test Files  24 passed (24)
     Tests  216 passed (216)

$ npx vitest run packages/react/src/inspector.test.tsx packages/react/src/canvas.test.tsx \
    plugins/kanban/src/kanban-ui.test.tsx -t "hard rule 7" --no-color
Test Files  3 passed (3)
     Tests  4 passed | 39 skipped (43)
```

The e2e `target` helper (`apps/demo/e2e/drag-alternatives.test.ts:76`) requires both bounding-box
axes to be at least 44 CSS px for every phone control passed to `press`, `choose` or `field`. The
TASK-69 tests address each control by its visible label (for example “Zoom in”, “Move by”, “Before
TR-43 Route preview”, “Apply endpoints”), so an accessible-name drift would fail the locator.

## Findings and reverts

Each revert was applied alone in the scratch copy, the matching e2e test run, then the file
restored. The unmodified working tree passes each test; the quoted output is from the reverted run.

### TASK67-01 — two-axis pose editing (TASK69-01)

Working tree: `apps/demo/e2e/drag-alternatives.test.ts:928` — “TASK69-01: a two-axis Inspector move
matches the drag in one transaction” stages X and Y, presses Enter or Apply, and sees one commit
equal to the drag. Its second half edits X without applying, leaves and reselects, and requires the
original value and an unchanged scene. Revert: commit each pose field on blur. Result:

```text
TASK69-01: a two-axis Inspector move matches the drag in one transaction
expect(received).toEqual(expected)
-   "commits": 1,
+   "commits": 2,
```

### TASK67-02 — phone free connector endpoints (TASK69-02)

Working tree: `:974` — “TASK69-02: phone Connector puts free endpoints at the same two points as
the desktop drag” taps two empty points and gets one edge with two `point` endpoints. Revert:
restore “Tap an object to choose a port” for an empty tap. Result: no edge was created and the
test failed in `newEdge`.

### TASK67-03 — phone zoom and keyboard zoom (TASK69-03)

Working tree: `:997` — “TASK69-03: phone Zoom in and out and desktop + and - change only the view”
changes the camera zoom on both surfaces and asserts the scene snapshot is unchanged. Revert:
require an explicit zoom anchor again. Result:

```text
TASK69-03: phone Zoom in and out and desktop + and - change only the view
Error: expect(received).toBeGreaterThan(expected)
Expected: > 1
Received:   1
```

### TASK67-04 — Kanban interior position (TASK69-04)

Working tree: `:1030` — “TASK69-04: Kanban Move to can place a card between two existing cards”
places TR-46 before TR-43 on desktop and phone in one commit and compares the node order with the
drag. Revert: offer only Last (remove the Before-card destinations). Result:

```text
Locator: …getByRole('button', { name: 'Before TR-43 Route preview', exact: true })
Error: element(s) not found
```

### TASK67-05 — desktop Table field-port identity (TASK69-05)

Working tree: `:1090` — “TASK69-05: Table Connector retains desktop field-port IDs for drag and
click paths” requires both drag and two-click connectors to bind `customer-email:right` and
`order-id:left`. Revert: make the connector endpoint always a free point. Result:

```text
-     "kind": "bound",
-     "portId": "customer-email:right",
+     "kind": "point",
-     "kind": "bound",
-     "portId": "order-id:left",
+     "kind": "point",
```

### TASK67-06 — phone selection translation (TASK69-06)

Working tree: `:1127` — “TASK69-06: phone Move by translates both selected objects in one
transaction” enters X 35 and Y 15, applies once, and compares both node poses with one commit.
Revert: remove the Move by action from the selection toolbar. Result:

```text
Locator: getByRole('toolbar', { name: 'Selection tools' }).getByRole('button', { name: 'Move by', exact: true })
Error: element(s) not found
```

### TASK67-07 — Done reopens the same card's sheet (TASK69-07)

Working tree: `:1158` — “TASK69-07: Done lets the same Kanban card immediately reopen its phone
sheet” closes the sheet, taps the same card, and finds Move to again without writes. Revert: keep
the closed sheet mounted and restore `Done` to only refocus the board. Result: after Done the
reopened sheet's Move to was not found and the test failed.

### TASK67-08 — edge endpoint reattachment (TASK69-08)

Working tree: `:1176` — “TASK69-08: edge inspector reattaches a port and a free point without
replacing the edge” edits the start to a registered port and the end to a free point, applies once,
and keeps the edge ID, type, order, props and label. Revert: remove the `core.edge.reattach` plan
from `object-commands.ts`. Result:

```text
TASK69-08: edge inspector reattaches a port and a free point without replacing the edge
Expected: 4
Received:   3          (Apply endpoints committed no transaction)
```

## Cross-cutting probes

- **One transaction per alternative.** The TASK69 tests assert exact commit counts: pose
  (`:928`), Kanban Before (`:1030`), Move by (`:1127`) and reattach (`:1176`) each require one new
  commit; the parity inventory tests use the same write-count helper.
- **Equal to the drag result.** `:928` compares the node pose; `:1030` compares the ordered node
  records; `:1090` compares the endpoint kinds, targets and port IDs for drag and click; `:1127`
  compares both moved nodes; `:1176` compares the edge after the endpoint edit. All pass.
- **Pose Apply discards when unapplied.** The second half of `:928` changes X, leaves the panel
  without Apply/Enter, reselects, and requires the previous X and an identical scene.
- **44 x 44 phone targets.** The `target` helper at `:76` measures every control the tests use on
  the 390 x 844 page; the 31/31 pass includes the new Zoom in/out, Move by, X/Y offsets, Apply,
  Before-card, endpoint type/object/port and Apply-endpoints controls.
- **Accessible names start with visible text.** Controls are located by the exact visible labels;
  the endpoint groups are addressed as “Start endpoint” and “End endpoint”. No test needed a
  hidden or shortened name.
- **Keyboard zoom changes only the camera.** `:997` reads `window.__blancoTest.camera()` and asserts
  the full fixture snapshot (including commit count) is unchanged for both `+`/`-` and the phone
  buttons.
- **No IME or focus regressions.** The hard-rule-7 suite passes: `packages/react/src/inspector.test.tsx`
  (“text field input keeps DOM node across remote change”), `packages/react/src/canvas.test.tsx`
  (textarea identity and IME draft) and `plugins/kanban/src/kanban-ui.test.tsx` (“remote move keeps
  the IME input and selection intact”). The broader 216-test package run also passes.

## Notes and limits

- The drag-alternatives suite is Codex's new test file; the full 31-test run passed on the working
  tree, and each of the eight TASK69 tests failed under its own fix revert.
- The TASK-67 findings TASK67-01 to 08 are all addressed by the TASK-69 changes; the broader
  inventory (move/resize/rotate, marquee/selection, connectors, port links, reorder, plugins, pan
  and zoom) is covered by the 23 inventory tests.
- Physical-device touch, native select popups and assistive-technology announcements remain
  unverified; this was desktop Chromium with phone emulation.
- The scratch demo used port 4174 because 4173 was held by another process; no repository source
  was modified by this verification.
