# TASK-114 report: selection style bar

Status: implemented and verified. No commit made. Rebased on TASK-113 (`5f639be`).

## Selection bar

- New `packages/react/src/selection-bar.tsx`. It is mounted from `Board.Canvas` and hidden
  below 600 px, with no selection, while a text field has focus, and while a drag preview exists.
- It is positioned in screen CSS pixels from the selection's world bounds, so it does not scale
  with zoom. It sits above the selection and flips below near the top edge.
- Collision handling for the committed TASK-113 layout: the bar is clamped below the floating
  board/header groups and above the bottom-centre dock. A 1100 px test selects an object at the
  bottom and at the top and checks both gaps.
- Fill lists named measured swatches with a check on the current value: Yellow, Purple, Green for
  stickies, and the sticky/accent tokens for shapes. Mixed values show "Mixed". Applying writes one
  `field.set` per eligible object in a single transaction, so one Undo restores every original.
- Align appears for a multi-selection and offers the existing six align modes plus horizontal and
  vertical distribute. Unavailable modes keep their reasons.
- More offers Duplicate, Move to frame (the existing section list and `core.node.reparent` path),
  Connect to… (activates the existing connector tool), Lock/Unlock, and Delete.
- Type is not shown because no current shape has a writable text-size field. No new wire operation
  was added.
- Keyboard: `Alt+Enter` focuses the bar (`aria-keyshortcuts` is on the toolbar). Arrow keys move
  between entries in the capture phase so menu triggers do not steal them. Escape returns focus to
  `[data-blanco-stage]`. Tab order follows the stage because the bar is mounted after it.
- On a coarse pointer every bar entry and menu swatch row is at least 44 × 44 CSS px.

## Public draft prop

`Board.Canvas` accepts `selectionBar?: boolean` (default `true`) in
`packages/react/src/contracts.ts`. `Board.Canvas selectionBar={false}` turns the bar off for a host.
The public type walker still returns no Konva/Yjs/Radix leaks; no expectation file change was
needed.

## `board.tsx` lines

The only TASK-114 lines in `packages/react/src/board.tsx` are:

- line 31: `import { SelectionBar } from "./selection-bar";`
- lines 292 and 295: the `selectionBar = true` parameter and its `selectionBar?: boolean` type
- line 469: `{selectionBar && <SelectionBar />}` after the stage

TASK-113's `useBoardPanel`/`usePanel` additions in the same file were left alone.

## Files

- `packages/react/src/selection-bar.tsx` (new)
- `packages/react/src/selection-bar.test.tsx` (new)
- `apps/demo/e2e/selection-bar.test.ts` (new)
- `packages/react/src/contracts.ts` (Canvas prop)
- `packages/react/src/board.tsx` (four lines above)
- `packages/react/src/inspector-phone.test.tsx` and `packages/react/src/phone.test.tsx`: updated the
  TASK-115 phone-bar expectations (`Select`, `Sticky`, `More`; Sticky disabled rather than absent)
  because TASK-115 left those two files' assertions for the previous phone layout.

## Tests

- `packages/react/src/selection-bar.test.tsx`: above/flipped placement, two independent boards,
  Fill as one submit with three ops and "Mixed", Move to frame via `node.reparent`, hidden during a
  preview and while text is focused, Alt+Enter/arrow/Escape keyboard, and the Align menu.
- `apps/demo/e2e/selection-bar.test.ts`: live placement and flip, collision gaps against the dock
  and header groups, drag/edit hiding, three-sticky Fill with one Undo, Move to frame, keyboard,
  and Align.
- Existing `chrome.test.tsx` and `ui-primitives.test.tsx` pass with the TASK-113 tooltip copy.

## Mutations

- Applying Fill as one transaction per object: the one-transaction test failed (`submit` called
  three times), then the change was reverted.
- Removing the preview check from the hidden condition: the drag test failed because the bar stayed
  visible, then the change was reverted.

## Checks

```text
VITEST_MAX_WORKERS=3 npm run check
Test Files  128 passed (128)
     Tests  1408 passed (1408)
```

Ports 4173 and 4174 were busy, so the browser suites used temporary configs:

```text
npm run e2e -w apps/demo -- --config /tmp/blanco-task114-playwright.config.mjs (port 4297)
225 passed (2.8m)

npm run e2e:shared -w apps/demo (free loopback ports)
31 passed (2.0m)

npm run e2e -w apps/demo -- --config /tmp/blanco-task114-offline.config.mjs (port 4298)
4 passed (4.8s)
```

## Screenshots

`/tmp/blanco-task114-evidence/`, retaken after `5f639be`:

- `fill-1100.png`, `fill-1440.png`
- `align-1100.png`, `align-1440.png`
- `flipped-1100.png`, `flipped-1440.png`

Physical devices were not verified; these are Chromium desktop screenshots at 1100 and 1440.
