# TASK-110 report: inspector card, phone tool bar and sheets

Status: implemented and verified. No commit made. TASK-109's header files were not touched.

## Inspector

- The desktop inspector is a floating card: `radius.lg`, `shadow.float`, a `border.subtle` ring,
  320 px wide, inset from the right and below the header. It is absent with no selection, appears
  with one, and the header's close icon clears the selection.
- Each object header shows its human-readable name. A shape may expose `displayId`; when present
  the header reads `ID · name` (for example `TR-46 · Walking time`). Internal UUIDs are never
  shown. `ShapeDefinition.displayId?` is the optional hook; the Kanban card returns its
  `taskId`. Connection inspectors show the connection name only.
- Field order follows p7: text and plugin fields first, then colour/status props, then Lock, then a
  collapsed **Position and size** disclosure containing X, Y, W, H, Rotation and Apply. The
  disclosure uses a Lucide `ChevronRight`/`ChevronDown` at the icon token and keeps
  `aria-expanded` on the button.
- Labels use the `label` token (11 / 600, uppercase, tracking). Inputs use `surface.sunken`, a
  `border.subtle` ring and the theme focus ring. Accessible names, bound-field bindings and the
  IME path are unchanged.
- Plugin panels get the same card header, and the panel wrapper applies the label and input
  treatment without changing their field logic. This is the only styling added to plugin output.
- A focused draft keeps the inspector mounted after the selected object is deleted, so the
  existing C-05 copy path still works.

## Phone

- The tool bar is a floating rounded bar (`radius.xl`, `shadow.float`) inset from the sides and
  above the safe area. Every entry keeps its icon and visible label; the active mode keeps
  `aria-pressed` and the `surface.primarySubtle` fill.
- Sheets use `radius.xl` top corners, `shadow.overlay`, the grab handle and the same collapsed
  field order as the desktop inspector. The body flexes and the footer stays fixed, so Done is
  reachable with the sheet at full height and large text.
- The sheet's own title remains the only object heading; the desktop header row is not repeated on
  phone.

## Public-type addition

`packages/rules/src/contracts.ts` gains an optional
`displayId(node: SceneNode): string | undefined` on `ShapeDefinition`. It is a UI hint only; the
inspector never falls back to the internal node ID. The Kanban card implements it by returning a
trimmed `taskId`, or `undefined` when the field is blank.

Tests: `packages/react/src/inspector-card.test.tsx` registers a test shape with the same contract,
shows `TR-46 · Walking time` for a card with `taskId: "TR-46"`, shows only the text for a sticky,
and asserts neither internal node ID appears. `plugins/kanban/src/display-id.test.ts` checks the
real card shape returns `TR-46` and `undefined` for empty or whitespace `taskId`. The real Kanban
header is also covered in `apps/demo/e2e/inspector-card.test.ts`.

## Tests

- New `packages/react/src/inspector-card.test.tsx`: absent with no selection, present with one,
  close clears it; the header omits the internal id; the disclosure is collapsed, shows the
  chevron, opens with Enter and Space, and its fields still submit one `node.place`; an inspector
  composition survives a remote update.
- New `packages/react/src/inspector-phone.test.tsx`: every phone bar entry has a visible label;
  the phone sheet keeps the same field order, collapsed pose and reachable Done.
- New `apps/demo/e2e/inspector-card.test.ts`: desktop card geometry, close, disclosure keyboard
  and commit; a plugin key reads `TR-46 · Walking time` with no UUID; phone labels and 44 px
  targets at 390 and 360; active-mode fill; Done at 360 × 640 full height with 200% text; Chinese
  text still resolves to Noto Sans TC.
- Existing `inspector.test.tsx` and `drafts.test.tsx` now open the disclosure where they exercise
  pose fields. Existing `drag-alternatives.test.ts` does the same where X/Y/W/H/Rotation moved.

## Mutations

- Showing the inspector with no selection: the absent-with-no-selection test failed, then the
  change was reverted.
- Dropping the Sticky label from the phone bar: the visible-label test failed, then the change was
  reverted.
- Rendering `node.id` as the header name: the display-id and sticky tests failed, then the change
  was reverted.

## Checks

```text
VITEST_MAX_WORKERS=3 npm run check
Test Files  127 passed (127)
     Tests  1401 passed (1401)
```

Formatting, lint and every workspace typecheck passed. All TASK-110 unit tests and all plugin tests
pass.

Ports 4173 and 4174 were busy, so browser suites used temporary configs:

```text
npm run e2e -w apps/demo -- --config /tmp/blanco-task110-playwright.config.mjs (port 4297)
202 passed (2.3m)

npm run e2e:shared -w apps/demo (free loopback ports)
31 passed (1.8m)

npm run e2e -w apps/demo -- --config /tmp/blanco-task110-offline.config.mjs (port 4298)
4 passed (3.8s)
```

## Screenshots

`/tmp/blanco-task110-evidence/`:

- `desktop-inspector-sticky.png`
- `desktop-inspector-plugin.png`
- `phone-390-sheet-toolbar.png`
- `phone-360-sheet-toolbar.png`

The four screenshots were retaken on the current tree after TASK-109 (`9c6d75e`), so they show the
single-row header, Insert in the rail and the new phone header. Physical devices were not verified;
these are Chromium desktop and phone-viewport screenshots. TASK-109's `board-chrome.tsx`,
`board.tsx`, `chrome-styles.ts` and `apps/demo/src` changes were left alone.
