# TASK-08 Report: `@blanco/rules` built-in shapes and core rules

## Files

- `packages/rules/src/core/defaults.ts`
- `packages/rules/src/core/shapes.ts`
- `packages/rules/src/core/rules.ts`
- `packages/rules/src/core/index.ts`
- `packages/rules/src/core/core.test.ts`
- `packages/rules/src/index.ts` (added `export * from "./core";`)

## Exports

- `CORE_SHAPE_DEFAULTS` (`core/defaults.ts`, `[draft]`): Default `pose`, `props`, and `texts` for all 9 `core.*` shapes (`core.text`, `core.sticky`, `core.rect`, `core.ellipse`, `core.diamond`, `core.freehand`, `core.image`, `core.section`, `core.group`).
- `coreShapes` (`core/shapes.ts`, `[draft]`): `readonly ShapeDefinition[]` for all 9 built-in `core.*` shapes (v1), implementing `defaults`, `validate`, `migrateOne`, `geometry` (`bounds`, `hitTest`, `ports`), `accessibleName`, `exportSvg` (for rect, ellipse, diamond, freehand, sticky), and `fieldAccess`.
- `coreRules` (`core/rules.ts`, `[draft]`): `DomainRules` with `pluginId: "core"` owning `core.connector`, `onTargetRemoved: () => "free-endpoint"` (E-04), `authorizeAndExpand` refusing unknown commands with `NOT_FOUND`, and `validateFinal` flagging empty `core.group` nodes and invalid `core.connector` props.

## Commands

- `npx vitest run packages/rules/src/core`: `Test Files  1 passed (1) / Tests  7 passed (7)`
- `npm run typecheck -w @blanco/rules`: `> @blanco/rules@0.0.0 typecheck / > tsc --noEmit -p tsconfig.json` (exit 0)
- `npx eslint packages/rules/src/core packages/rules/src/index.ts --max-warnings 0`: exit 0 (0 errors, 0 warnings)
- `npx prettier --check packages/rules/src/core packages/rules/src/index.ts`: `All matched files use Prettier code style!` (exit 0)

## Guesses

- `CORE_SHAPE_DEFAULTS`, `coreShapes`, and `coreRules` are tagged `[draft]`.
- `core.image` defaults `assetId` to `null` (and `validate` requires `assetId` to be in `node.assetIds` when non-null) so a default `core.image` node with `assetIds: []` passes `validate` and `runTransaction`.
- `core.freehand` defaults `pose` to `100 × 100` with `points: [0, 0, 100, 100]` and `width: 2` so its default node passes `validate`.
- `accessibleName` uses `"Sticky note"` from the Copy table and `[draft]` type labels `"Text"`, `"Rectangle"`, `"Ellipse"`, `"Diamond"`, `"Freehand"`, `"Image"`, `"Section"`, and `"Group"`, followed by `": <first line>"` when the main text field is non-empty.
- `core.rect` / `core.ellipse` / `core.diamond` default `stroke` to `"border.strong"` and `fill` to `null`; `core.sticky` defaults `color` to `"yellow"`.
- `core.section` `exportSvg` is omitted (matching text/image fallback); `core.section` `hitTest` checks the top `min(32, h)` local strip.

## Contract problems

None. `ShapeDefinition` and `DomainRules` in `packages/rules/src/contracts.ts` and `runTransaction` in `packages/rules/src/pipeline.ts` support all 9 built-in shapes and `coreRules` cleanly.

## Not verified

- Other files in `packages/rules/src/` (currently being verified by OpenCode; untouched).
- Rendering via `@blanco/konva` or SVG/PNG export via `@blanco/export` (not yet implemented).
- Root `npm run check` (prohibited by `docs/tasks/README.md` while other agents share the working tree).
