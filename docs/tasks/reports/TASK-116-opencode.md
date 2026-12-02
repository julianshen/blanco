# TASK-116 report: visual polish cleanup

Status: implemented and verified. No commit made. TASK-117's grid code was not edited; its View
group is `PhoneGridView`, so TASK-116 styles that component through shared CSS.

## Changes

- Phone More tools sheet: every entry now uses the `blanco-phone-tool` secondary style in a
  two-column grid, with visible icon and label. The active entry uses `surface.primarySubtle` and
  an indicator. Unavailable entries use no fill, lighter text and glyph, `aria-disabled`, and a
  visible reason; `aria-label` includes the visible reason so axe's label-in-name rule passes.
- Phone View: the existing `PhoneGridView` is styled as a segmented Dots / Lines / None control
  with a Snap to grid switch row and the active choice in `surface.primarySubtle`.
- Phone dock labels all use the caption type role. The sheet and More-tools Back buttons are ghost
  icon buttons with Lucide `ChevronLeft` and accessible name `Back`.
- Desktop and shared button vocabulary: disabled buttons have `aria-disabled`/native disabled,
  transparent fill, lighter text and glyph, and their reason in the tooltip/hidden description.
  This covers disabled Redo and tool buttons.
- Fill menu: the repeated current-colour heading is gone. "Mixed" remains a heading only for a
  mixed selection; the current swatch keeps its check.
- Kanban inspector: removed the repeated "Card properties" heading. `List view` uses theme-token
  secondary styling. The checklist item label is sentence case and body size.
- The other seven plugin inspectors/boards pick up the same secondary button treatment and
  unavailable state through their existing `controlsCss`.
- Inspector colour field: the sticky `color` prop and shape `fill` prop render named swatches with
  a check. One click executes one `core.field.set` transaction.

## File list

- `packages/react/src/phone-toolbar.tsx`
- `packages/react/src/phone-sheet.tsx`
- `packages/react/src/phone-styles.ts`
- `packages/react/src/ui/styles.ts`
- `packages/react/src/selection-bar.tsx`
- `packages/react/src/panels.tsx`
- `packages/react/src/polish-controls.test.tsx` (new)
- `packages/react/src/phone.test.tsx` (assertions)
- `plugins/kanban/src/inspector.tsx`
- `plugins/kanban/src/board-surface.tsx`
- `plugins/kanban/src/styles.ts`
- `plugins/architecture/src/styles.ts`
- `plugins/fab/src/styles.ts`
- `plugins/flow/src/styles.ts`
- `plugins/org/src/styles.ts`
- `plugins/rack/src/styles.ts`
- `plugins/sequence/src/styles.ts`
- `plugins/workshop/src/styles.ts`
- `apps/demo/e2e/polish-controls.test.ts` (new)
- `apps/demo/e2e/shared-server.test.ts` (assertions)

## Existing assertions changed

- `packages/react/src/phone.test.tsx`: disabled phone tool checks use `aria-disabled` instead of
  the native `disabled` property; Undo/Redo/Fit locators allow the visible reason in the
  accessible name.
- `apps/demo/e2e/shared-server.test.ts`: phone Undo/Redo locators match `/^Undo/`, `/^Redo/`
  because the visible reason is now part of the accessible name.

## Tests

- `packages/react/src/polish-controls.test.tsx`: More tools share one class, disabled Undo exposes
  `aria-disabled` and its reason, Snap to grid is a switch, disabled Redo names its reason, the
  Fill menu has no heading for a single colour, and the inspector colour swatches submit one
  `field.set`.
- `apps/demo/e2e/polish-controls.test.ts`: phone More tools at 390, disabled Redo computed
  background, segmented View, Fill heading/mixed behaviour, and the Kanban inspector without the
  repeated heading.

## Mutations

- Giving a disabled button the hover fill made the disabled-Redo e2e assertion fail with
  `rgb(238, 238, 243)`; reverted.
- Restoring the repeated Fill heading made the Fill-menu e2e assertion fail (expected no
  `.blanco-selection-mixed`, received one); reverted.

## Checks

```text
VITEST_MAX_WORKERS=3 npm run check
Test Files  133 passed (133)
     Tests  1419 passed (1419)
```

Browser suites:

```text
npm run e2e -w apps/demo -- --config /tmp/blanco-task116-playwright.config.mjs (port 4297)
235 passed (3.0m)

npm run e2e:shared -w apps/demo
31 passed (2.2m)

npm run e2e -w apps/demo -- --config /tmp/blanco-task116-offline.config.mjs (port 4298)
4 passed (4.9s)
```

## Screenshots

`/tmp/blanco-task116-evidence/`:

- `phone-390-more-tools.png`
- `desktop-disabled-redo.png`
- `fill-menu.png`
- `kanban-inspector.png`

Physical devices were not verified; these are Chromium desktop and phone-viewport screenshots.
