# TASK-123 implementation report

## Behaviour

- Kept Yellow, Purple and Green and added eight brighter named sticky fills with proposed tokens.
  The new names are Orange, Pink, Coral, Blue, Teal, Lime, Violet and Grey. Coral keeps the name
  distinct from the CSS colour `red`, which the rules reject. Each new fill has a 4.5:1 contrast
  pair against `text.primary`. The owner decisions are recorded in R-28 and the design system.
- The selection bar and inspector use the same swatch picker. The grid shows the selected name
  and a check, with accessible names, tooltips and 44 px touch targets. Custom has a colour input,
  a hex field and inline validation. Recent custom choices are browser-profile data and stay out
  of the scene. The phone exposes the picker in its existing Edit sheet. A mixed selection can
  apply one fill change as one transaction and undo it together.
- Canvas, SVG and PNG render solid and hatched closed shapes with fill-only opacity. Hatch spacing
  is eight board units. Hatched labels have a solid patch, and both renderers use the fill over
  `surface.canvas` to select dark or light text. Stickies remain solid and opaque. The in-place
  canvas text editor still uses its previous sticky palette while editing; its overlay styling
  sits outside this task's React write list. Canvas display, the inspector and export support the
  new colours.

## Draft contract changes

- Sticky `color` and closed-shape `fill` accept canonical lowercase six-digit hex. The closed-shape
  fill validator accepts current colour tokens and the historical values `accent`, `danger`,
  `surface.brand` and `warning`. The picker normalises valid uppercase input before it submits.
- Rectangles, ellipses and diamonds accept optional `fillPattern` (`none`, `solid`, `hatch`)
  and `fillOpacity` (25, 50, 75 or 100). Without those properties, a null fill stays empty and a
  configured fill stays solid at 100%. Selecting None retains the colour for later reuse.
- The draft scene schema constrains these fields on known version-1 core nodes. Unknown versions
  and plugin props remain opaque. The schema test and example cover custom and hatch data along
  with rejection and compatibility cases. The server uses the same rule validation on ordinary
  `field.set` operations. No wire format bump is needed.

## Verification

The disposable overlay used `b90077b` plus the TASK-123 paths below. In the two shared renderer
files it carried the TASK-123 paint and export hunks. It excluded TASK-122's text-wrapping and
other changes. The default and offline copies of the Playwright configs used ports 4432 and 4433.
The shared harness allocated its own ports. The checked overlay included the existing
`tools/perf/fixtures/board-39.blanco` fixture.

| Command                              | Result                                                                                |
| ------------------------------------ | ------------------------------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check` | Formatting, lint and type checks passed. 1,455 tests passed across 142 files, exit 0. |
| `npm run e2e -w apps/demo`           | 246 passed in 7.2 minutes, exit 0                                                     |
| `npm run e2e:shared -w apps/demo`    | 31 passed in 6.1 minutes, exit 0                                                      |
| `npm run e2e:offline -w apps/demo`   | 4 passed in 17.2 seconds, exit 0                                                      |

The first full check found three compatibility failures. The editor lock and field-path case
used `surface.brand`, the server's last-writer Undo case used `warning`, and its checkpoint
sequence case used `danger`. The new rule and schema probes failed before the fix (four failed,
139 passed). The rules and schema now keep all four historical fill names, including `accent`.
Their fill-token lists agree on all 51 current and historical names.
The focused rerun passed nine tests, including all three existing cases.

The test-first run gave eight expected failures and one pass across the rule and canvas tests.
The focused rule and schema run passed 143 tests. The browser cases cover keyboard and mixed
selection, one-step Undo, inline validation, reload persistence of recents, editable-file
exclusion, touch targets, server rejection of raw `#abc`, and semi-transparent pixels in an
actual PNG export. Canvas tests cover both dark and light custom sticky fills and a legacy
named fill. The browser checks the dark custom sticky in SVG. The two TASK-122 wrapping
suites also passed with both sets of renderer changes present in the working tree (7 tests).

Both isolated mutations were rejected by the intended tests.

| Mutation                          | Test command                                               | Result                                                                           |
| --------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Accept `#abc`                     | `npm test -- packages/rules/src/core/fill-pattern.test.ts` | Exit 1. Four tests failed on missing `color` or `fill` issues.                   |
| Apply fill opacity to the outline | `npm test -- packages/konva/src/fill-pattern.test.ts`      | Exit 1. The outline opacity assertion received `0.5` instead of the unset value. |

## Screenshots

- [Desktop Custom picker](/private/tmp/blanco-task123-evidence/color-custom-desktop.png)
- [Phone Custom picker](/private/tmp/blanco-task123-evidence/color-custom-phone.png)
- [Solid, hatch and 50% hatch](/private/tmp/blanco-task123-evidence/fill-patterns.png)
- [Dark custom sticky with light text](/private/tmp/blanco-task123-evidence/color-sticky-dark.png)

## File list

- `apps/demo/e2e/color-picker.test.ts`
- `contracts-draft/examples/fill-pattern-scene.json`
- `contracts-draft/schemas/model.schema.json`
- `contracts-draft/verify.test.ts`
- `docs/design/design-system.md`
- `docs/design/tokens.json`
- `docs/specs/revisions.md`
- `packages/export/src/fill-style.ts`
- `packages/export/src/svg.ts`
- `packages/konva/src/fill-pattern.test.ts`
- `packages/konva/src/fill-style.ts`
- `packages/konva/src/painters.ts`
- `packages/konva/src/stage.ts`
- `packages/react/src/color-picker.tsx`
- `packages/react/src/panels.tsx`
- `packages/react/src/selection-bar.tsx`
- `packages/rules/src/core/fill-pattern.test.ts`
- `packages/rules/src/core/shapes.ts`
- `packages/rules/src/core/style-colors.ts`
- `packages/theme/src/tokens.ts`
- `docs/tasks/reports/TASK-123-codex.md`

In `packages/konva/src/painters.ts`, TASK-123 owns the fill-style import, sticky surface and ink,
and the closed-shape fill, label backing, outline and ink layers. In `packages/export/src/svg.ts`,
TASK-123 owns the fill-style import, sticky surface and ink, and the closed-shape fill, hatch
definition, outline and label backing. The wrapping changes in those files belong to TASK-122.
