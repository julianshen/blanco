# TASK-08: built-in shapes and core rules in `packages/rules/src/core/`

Write directory: `packages/rules/src/core/` only (a new folder), plus one `export * from
"./core"` line in `packages/rules/src/index.ts`. Depends on `@blanco/model` and
`@blanco/geometry`. No DOM. The server imports this, so it must stay pure.

Read: `docs/specs/product.md` "Editing" (E-03, E-04, E-06) and "Plugin contract" (P-01, P-02);
`docs/specs/architecture.md` "Document model", "Plugins"; `packages/rules/src/contracts.ts`;
`docs/specs/revisions.md` R-24 (known types: edges are owned by rules); `docs/design/tokens.json`
`color.sticky.*` and `docs/design/design-system.md` Copy table for accessible names.

Product p11: built-in features use the same registration interfaces as plugins. Everything here
is an ordinary `ShapeDefinition` or `DomainRules` with plugin id `core`.

## Shapes (all `v: 1`)

| Type            | Props (`[draft]` except where cited)                                 | Hit test                                                     | Ports              |
| --------------- | -------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------ |
| `core.text`     | `align: "left" \| "center" \| "right"`; text field `body`            | local bounds                                                 | none               |
| `core.sticky`   | `color: "yellow" \| "purple" \| "green"` (tokens); text field `body` | local bounds                                                 | `n`, `e`, `s`, `w` |
| `core.rect`     | `fill`, `stroke` as token names or null; text field `label`          | local bounds                                                 | `n`, `e`, `s`, `w` |
| `core.ellipse`  | as rect                                                              | ellipse equation, tolerance added to radii                   | `n`, `e`, `s`, `w` |
| `core.diamond`  | as rect                                                              | `\|x/w − ½\| + \|y/h − ½\| ≤ ½` with tolerance               | the four vertices  |
| `core.freehand` | `points: number[]` flat local `x, y` pairs; `width`                  | distance to the polyline ≤ width/2 + tol                     | none               |
| `core.image`    | `assetId`; `alt` text field                                          | local bounds                                                 | `n`, `e`, `s`, `w` |
| `core.section`  | text field `title`                                                   | the title strip only, 32 local units high                    | none               |
| `core.group`    | none                                                                 | never (children are hit, the group is selected through them) | none               |

- `defaults()` sizes are `[draft]` constants in one file `core/defaults.ts`: sticky 200 × 200,
  text 240 × 48, rect, ellipse and diamond 160 × 120, section 800 × 600, freehand and image
  supplied by the caller. Defaults carry no colour value other than a token name.
- `ports` return local coordinates at edge midpoints (`n` top centre, and so on) and ids that
  never change with size (hard rule 5). `accepts` is `both`.
- `validate`: props have the declared types; `points` has even length and finite values; the
  `assetId` of an image is listed in `node.assetIds`; unknown extra props are an issue
  (core types are ours, so strictness is fine; hard rule 11 is about other plugins' data).
- `fieldAccess`: every `props` path of a core shape is `writable`.
- `migrateOne`: no earlier version exists; any call returns `INCOMPATIBLE_VERSION`.
- `accessibleName`: type name plus the first line of the main text field, for example
  "Sticky note: Ship the demo"; "Sticky note" when empty. Take the type names from the Copy
  table where it has them, otherwise tag them `[draft]`.
- `exportSvg`: rect, ellipse, diamond, freehand and sticky return one SVG element string in local
  coordinates, with text escaped. Text and image return nothing (the exporter falls back).

## Core rules (`DomainRules` with `pluginId: "core"`)

- Owns edge type `core.connector`, props `route: "straight" \| "elbow"`, `startArrow` and
  `endArrow`: `"none" \| "arrow"`; label text field `label`.
- `onTargetRemoved`: always `free-endpoint` (E-04 "Deleting a generic shape leaves the endpoint in
  place").
- `authorizeAndExpand`: no core domain commands yet; every command is refused with
  `NOT_FOUND`.
- `validateFinal`: a `core.group` with no children is an issue (an empty group is removed by
  the ungroup command, not left behind) `[draft]`; connector props have the declared types.

Export `coreShapes: readonly ShapeDefinition[]`, `coreRules: DomainRules` and
`CORE_SHAPE_DEFAULTS`.

## Tests

- P-02: for every shape, a point at each corner and centre of the local bounds agrees between
  `hitTest` and the analytic rule; points 1 unit outside miss with tolerance 0 and hit with
  tolerance 2; the ellipse corner `(0, 0)` misses.
- P-02: `bounds(node)` encloses every port and, for freehand, every point plus half the width.
- hard rule 5: port ids are identical for two sizes of the same shape; positions scale.
- Every `defaults()` passes `validate`; a defaults node passed through `runTransaction` with
  `createRuleSet({ shapes: coreShapes, rules: [coreRules] })` as a `node.add` is accepted.
- E-04: removing a sticky with a bound connector through `runTransaction` frees the endpoint at
  its fallback and keeps the edge.
- `exportSvg` escapes `<`, `&` and `"` in text.
- `validateFinal` flags an empty group.

## Review ruling (after verification)

From `reports/TASK-08-verify-opencode.md`.

- **RV8-01:** one `describe` per shape covering hit test (inside, edge, outside, tolerance),
  ports (ids, positions at two sizes), bounds, `validate` (one valid and one invalid props case)
  and `accessibleName`.
- **RV8-02:** `exportSvg` escapes `&`, `<`, `>`, `"` and `'` and drops characters that XML 1.0
  does not allow. Test each.
- **RV8-03:** a `core.connector` created, changed and removed through `runTransaction` with
  `createRuleSet({ shapes: coreShapes, rules: [coreRules] })`.
