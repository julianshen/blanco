# TASK-19 U-08 Semiconductor fab layout (fab) report

## Files

- `plugins/fab/package.json`: workspace manifest (`@blanco/plugin-fab`, `./rules` export, same dependency set as `plugins/kanban/package.json`).
- `plugins/fab/tsconfig.json`: extends `../../tsconfig.dom.json`.
- `plugins/fab/src/index.ts`: `export {};` placeholder.
- `plugins/fab/src/rules/shapes.ts`: `blanco.fab.plan`, `blanco.fab.area`, `blanco.fab.equipment`, `blanco.fab.obstacle`, `blanco.fab.path` (`v: 1`).
- `plugins/fab/src/rules/rules.ts`: `createFabRules(options?)`, `FabRulesOptions`, `FabUnit`.
- `plugins/fab/src/rules/index.ts`: pure exports and `FAB_MANIFEST`.
- `plugins/fab/src/rules/rules.test.ts`: U-08 acceptance, unit conversion, hard rule 5, hard rule 10, hard rule 11, and permission/cross-plan tests.

## Exports

- `fabShapes` (`planShape`, `areaShape`, `equipmentShape`, `obstacleShape`, `pathShape`): `v: 1` shapes for U-08 objects with `unit` (`mm` | `m` | `in` | `ft`), `clearance`, `planId`, `sourceId`, `scale`, `planVersion`, `sourcePlanId`.
- `createFabRules(options?)`: `pluginId: "blanco.fab"`, `version: options.ruleVersion ?? "1.0.0"`. `authorizeAndExpand` handles `blanco.fab.placeEquipment` (validates finite coordinates/rotation, unit, plan/equipment existence, and plan ownership; converts `rotation` degrees clockwise to radians and emits `field.set unit` + `node.place`). `validateFinal` converts all spatial objects per `planId` to millimeters and evaluates rotated-rectangle (2D SAT) intersections: hard footprint overlaps reject, while maintenance-envelope clearance intrusions emit non-blocking `FieldIssue`s with `severity: "warning"`. `onTargetRemoved` returns `"free-endpoint"`.
- `FAB_MANIFEST`: manifest with all 5 shape types and `blanco.fab.placeEquipment`.

## Commands

- `npm install --ignore-scripts --fetch-retries=0 --fetch-timeout=30000` — PASS (`added 1 package in 608ms`).
- `npx vitest run plugins/fab/src` — PASS (`Test Files 1 passed (1)`, `Tests 6 passed (6)`).
- `npm run typecheck -w @blanco/plugin-fab` — PASS (`tsc --noEmit -p tsconfig.json`).
- `npx eslint plugins/fab/src --max-warnings 0` — PASS.
- `npx prettier --check plugins/fab/src` — PASS (`All matched files use Prettier code style!`).

## Guesses

- `[draft]` Alternatives (Plan A, Plan B) are represented by separate `blanco.fab.plan` nodes and per-plan spatial nodes referencing `props.planId` and optional `props.sourceId` (and `sourcePlanId` on plans), isolating edits in Plan B from Plan A.
- `[draft]` Maintenance envelopes are modeled as uniform `clearance` padding (in the node's model units, or `options.defaultClearanceMm` when `0`/unset on non-equipment) around the equipment's rotated `pose`.
- `[draft]` `blanco.fab.placeEquipment` converts clockwise `rotation` degrees to radians on `node.pose.r` and updates `props.unit` + `pose.x`/`pose.y`.

## Contract problems

- None blocking. `blanco.fab.placeEquipment` operates on an existing equipment node in `planId`; copying/cloning a plan with remapped IDs is a higher-level workflow outside pure single-command expansion.

## Not verified

- Desktop drag/rotate/snap-to-grid/layer-switch UI, phone coordinate/photo/comment UI, and SVG export with legend/units/plan name (out of scope for pure rules).
- Root-level repo checks.
