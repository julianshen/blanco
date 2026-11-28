# TASK-19 U-06 UML sequence diagram (sequence) report

## Files

- `plugins/sequence/package.json`: workspace manifest (`@blanco/plugin-sequence`, `./rules` export, same dependency set as `plugins/kanban/package.json`).
- `plugins/sequence/tsconfig.json`: extends `../../tsconfig.dom.json`.
- `plugins/sequence/src/index.ts`: `export {};` placeholder.
- `plugins/sequence/src/rules/shapes.ts`: `blanco.sequence.participant`, `blanco.sequence.activation`, `blanco.sequence.fragment`, `blanco.sequence.event` (`v: 1`).
- `plugins/sequence/src/rules/rules.ts`: `createSequenceRules()` for `blanco.sequence.reorder`.
- `plugins/sequence/src/rules/index.ts`: pure exports and `SEQUENCE_MANIFEST`.
- `plugins/sequence/src/rules/rules.test.ts`: U-06 acceptance, hard rule 5, hard rule 10, hard rule 11, and anchor/permission tests.

## Exports

- `sequenceShapes` (`participantShape`, `activationShape`, `fragmentShape`, `eventShape`): `v: 1` shapes for U-06 objects; `fragment` stores `branches` keyed by stable ID (never arrays); `participant` and `activation` expose stable port IDs (`lifeline`, `bar`).
- `createSequenceRules()`: `pluginId: "blanco.sequence"`, handles `blanco.sequence.reorder` (computes `OrderKey` via `keyBetween` for `first`/`last`/`before`/`after`/`key` anchors within `fragmentId` or top-level `null`, emits `node.place`, and emits a non-blocking `severity: "warning"` when moving an event out of a fragment). `validateFinal` enforces that linked returns (`kind: "return"` with `callEventId`) never precede their call in the effective timeline (including across fragments and under raw `node.place`/`field.set`), and that event participant references are valid. `onTargetRemoved` returns `"free-endpoint"`.
- `SEQUENCE_MANIFEST`: manifest with all 4 shape types and `blanco.sequence.reorder`.

## Commands

- `npm install --ignore-scripts --fetch-retries=0 --fetch-timeout=30000` — PASS (`added 1 package in 223ms`).
- `npx vitest run plugins/sequence/src` — PASS (`Test Files 1 passed (1)`, `Tests 6 passed (6)`).
- `npm run typecheck -w @blanco/plugin-sequence` — PASS (`tsc --noEmit -p tsconfig.json`).
- `npx eslint plugins/sequence/src --max-warnings 0` — PASS.
- `npx prettier --check plugins/sequence/src` — PASS (`All matched files use Prettier code style!`).

## Guesses

- `[draft]` Sequence calls (`sync`, `async`) and returns (`return`) are modeled as `blanco.sequence.event` nodes ordered by `(parentFragment.order, ..., node.order)` with tie-breaker `id`, so `node.place` + `OrderAnchor` works uniformly across top-level and fragment containers.
- `[draft]` Moving an event out of a fragment emits a non-blocking `FieldIssue` (`severity: "warning"`) in `RulePlan.warnings` so callers can surface branch-impact confirmation without blocking valid reorders.
- `[draft]` `participant` horizontal reordering is layout-only (`node.place` changing `pose.x` / `order`) and never mutates `event.props.fromParticipantId` / `toParticipantId`.

## Contract problems

- None blocking. `blanco.sequence.reorder` takes `fragmentId: Id | null`; individual branch labels within a fragment are stored in `fragment.props.branches` keyed by stable `branchId` and referenced by `event.props.branchId`.

## Not verified

- Desktop message/participant drag UI, phone event-list UI, and SVG export agreement (out of scope for pure rules).
- Root-level repo checks.
