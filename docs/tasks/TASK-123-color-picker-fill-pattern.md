# TASK-123: colour picker with default palette and custom colours; fill patterns (owner 2026-12-02; R-28 G-18; guide p13)

The owner asked on 2026-12-02: "Support both default color palette and custom color in color picker
and fill pattern." Read `docs/specs/guide-backlog.md` row G-18 and conflicts K-01, K-09, K-12, and
guide page 13 (`docs/design/guide/guide-p13.png`, text in `whiteboard-ui-guide.txt`). Hard rules
10 and 11 apply: the server revalidates every value; unknown plugin data stays untouched.

Today `packages/rules/src/core/shapes.ts` allows a sticky `color` of only `yellow`, `purple`,
`green`, and a shape `fill` of only a theme token name or `null`.

## Rulings for this task (coordinator, from the owner's request and the guide)

- The picker offers the default palette (Blanco's measured colours, by name) and a custom colour.
- Custom colours are stored as `#rrggbb` (lower case, validated by the rules on client and server).
  Existing names and token values stay valid and keep rendering as today.
- Fill pattern applies to closed shapes (rectangle, ellipse, diamond): None, Solid, Hatch, with
  fill opacity 25, 50, 75 or 100% on the fill layer only; outline and label stay opaque; leave a
  solid patch behind text when hatch hurts legibility (guide p13). Stickies stay opaque and solid
  (guide p13 "keep sticky notes opaque and reserve hatch for diagram shapes").
- Text on a custom fill must stay readable: pick dark (`text.primary`) or light text, whichever
  reaches 4.5:1 against the effective fill (Q-05); if neither does, use the higher one. Record this
  rule in `docs/design/design-system.md`.

## Owner decisions after the design review (2026-12-02)

- **More sticky colours.** Keep the three measured fills and add about eight brighter named sticky
  fills (for example orange, pink, red, blue, teal, lime, violet, grey), each a `sticky.*` token in
  `docs/design/tokens.json` with `source: proposed` and a contrast pair against `text.primary`
  (4.5:1) in the token file; regenerate the theme. The rules accept the new names. Record the
  ruling as an amendment to R-28 in `docs/specs/revisions.md`.
- **Swatch grid.** The picker is a compact grid of colour circles (about 24 px, 44 px targets on
  touch), the current colour shown with a check and its name beside the grid; every circle carries
  its name as its accessible name and tooltip. Colour is never the only cue (Q-01). This replaces
  the tall labelled rows; record the change in `docs/design/design-system.md`.

## Work

1. Rules (`packages/rules`): accept `#rrggbb` for sticky `color` and shape `fill`; add shape props
   `fillPattern` (`none` | `solid` | `hatch`, default as today's appearance) and `fillOpacity`
   (25 | 50 | 75 | 100). Reject anything else with a clear issue path. Mirror the change in
   `contracts-draft` (schemas, an example with a custom colour and a hatch) in the same commit.
2. Rendering (`packages/konva`) and export (`packages/export`, SVG and PNG): custom colours,
   hatch (a fixed screen-independent pattern that scales with the board), opacity on the fill
   only, readable text colour. Canvas and export must match.
3. Picker UI (`packages/react`): one colour picker component used by the selection bar's Fill
   menu and the inspector's colour and fill fields. Default swatches with names and a check on the
   current one; a "Custom" entry with a colour input and a hex field (validated, with an inline
   error that keeps the input); recently used custom colours for this person (browser storage,
   never in the scene); "Mixed" for differing selections. For shapes, a Pattern row
   (None, Solid, Hatch) and an Opacity row (25, 50, 75, 100%) with labelled options. One choice is
   one transaction and one undo across all selected objects. Keyboard: arrows move between
   options, Enter applies, Escape closes and returns focus (guide p5). Phone: a bottom sheet with
   labelled samples and 44 px targets (guide p13).

Write: `docs/design/tokens.json`, `packages/theme/src` (generated), `docs/specs/revisions.md`, `packages/rules`, `contracts-draft`, `packages/konva`, `packages/export`, `packages/react`
(a new `color-picker.tsx`, its wiring in `selection-bar.tsx` and `panels.tsx`, and the phone sheet),
`docs/design/design-system.md` (picker and text-contrast rule), new tests named
`color-picker*.test.ts(x)`, `fill-pattern*.test.ts`, `apps/demo/e2e/color-picker.test.ts`.
Never check out, restore or stash any file.

## Tests (cite the owner's request, G-18, hard rules 10 and 11, Q-05)

- Rules: `#a1b2c3` accepted; `red`, `#abc`, `#GGGGGG`, `rgb(…)` rejected; server rejects a raw
  `field.set` with an invalid colour (hard rule 10).
- A custom sticky colour renders on canvas and in SVG with readable text; contrast check for a
  dark and a light custom colour.
- Hatch and 50% opacity render on canvas and in SVG; outline and label stay opaque.
- Picker: palette, Custom with a valid and an invalid hex (input kept, error shown), recent custom
  colours survive reload and are not in the saved file, Mixed, one transaction and one undo for a
  multi-selection, keyboard path.
- Older files with named colours load and render unchanged.
- Mutations: accept `#abc`; apply opacity to the outline too. Each must fail.

`VITEST_MAX_WORKERS=3 npm run check` and all browser suites (disposable copy on other ports).
Screenshots: the picker with Custom open (desktop and phone), shapes with Solid, Hatch and 50%, and
a sticky in a custom dark colour with light text.

## Report

`docs/tasks/reports/TASK-123-<agent>.md`, Prettier-formatted, with the file list and contract
changes under their own heading.
