# TASK-45: presence UI (C-07)

Write directories: `packages/react/src/`, `packages/konva/src/`, and new files under
`apps/demo/e2e/` (`presence*`). Do not edit `packages/session`, `packages/model`,
`packages/editor/src/contracts.ts` or `packages/shared-client`; report missing declarations as
contract problems. Never check out, restore or stash any file.

Read: `docs/specs/product.md` C-07 and E-01 (Follow, p4); `docs/design/screens.md` "collab.presence";
`docs/design/design-system.md` presence colours (lines 55 to 75), the remote states table (around
line 89 and 99), the avatar stack and presence cursor rows (around line 243); `packages/model/src/wire.ts`
`PresenceValue`; `packages/session/src/contracts.ts` `PresencePort` (`set` returns `Result<void>`);
`packages/editor/src/contracts.ts` (view `following`, selection, text focus). CLAUDE.md hard rules 2,
3, 6, 7, 12.

## Behaviour

- **Publish:** when the session has `presence`, the provider publishes this view's `PresenceValue`:
  device, selection, world cursor while the pointer is over the canvas, the focused text field with
  its anchor (from the text binding, never raw indices), and `following`. Publish on change only;
  the adapter throttles. Clear with `set(null)` on unmount. Drag previews and IME composition are
  never published (hard rules 6, 7): publish the committed selection and the anchor at composition
  start.
- **Members:** header avatar stack, up to four then "+n" on desktop, two then "+n" on phone; colour
  by join order from the `presence.*` tokens, always with name or initial (never colour alone).
  Selecting an avatar offers Follow; following moves this view's camera with that member's view and
  stops on any local camera gesture or Esc (E-01). The local user is not shown as a cursor.
- **Canvas overlays (konva):** a separate non-listening overlay layer draws each remote member's
  cursor (arrow plus name tag) and a 1 px outline in their colour around objects they selected, with a
  name tag at the top-left, no handles. Overlays never enter export (product p6) and never affect
  hit testing.
- **Remote text editing:** a field another member is editing is outlined in their colour with a
  "Name · device" label; a local focused input is never remounted by a presence update (hard rule 7).
- Expired or null presence removes the member everywhere at once. A presence update re-renders only
  presence UI (no scene re-plan, no availability notification).
- Colours, sizes and copy come from `@blanco/theme` and the Copy table only.

## Tests

- Unit (react, jsdom): publishing on selection and focus change, never during a drag preview or IME
  composition; `set(null)` on unmount; avatar stack limits and "+n"; Follow starts and stops on a
  local pan and on Esc; two providers on one page publish independently (D-05).
- Unit (konva): overlay items for cursors and selections from a member list; the overlay layer is
  not listening and is absent from SVG and PNG export; a presence change does not rebuild the scene
  index (count builds as in TASK-41).
- Playwright: a new `apps/demo/e2e/presence.html` page runs two shared sessions in one page against
  the in-memory authority from `@blanco/shared-client` testing support (check the package exports;
  if it is not exported, report a contract problem rather than importing a private path). One view
  selects and moves the pointer; the other shows the cursor, outline and avatar; closing the first
  removes them. Also check 44 px avatar targets at 390 × 844 and an axe scan of the header with two
  members.

## Report

`docs/tasks/reports/TASK-45-codex.md`, Prettier-formatted, with the scoped done-check output. State
plainly that touch, IME and physical devices are not verified.

## Contract rulings (TASK45-C01 to C03)

- **C01:** `PresenceValue.view?: { center, zoom }` (world point at the centre of the member's
  canvas, and zoom) in `packages/model/src/wire.ts` and the draft schema. Publish it with the other
  fields whenever this view's camera changes (the adapter throttles). A follower shows the same
  centre and zoom in its own viewport.
- **C02:** add a `./testing` export to `packages/shared-client/package.json` pointing at
  `src/testing/authority.ts` (the boundary rule accepts declared subpaths), and import it only from
  `apps/demo/e2e/` pages. Your write scope now includes that `package.json` line and the C03 change
  below in `packages/shared-client/src`.
- **C03:** `PresencePort.subscribe` calls the listener once synchronously with the current members,
  then on every change. Update the shared adapter's presence and its test accordingly.
