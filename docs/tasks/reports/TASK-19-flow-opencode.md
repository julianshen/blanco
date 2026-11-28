# TASK-19 U-05 Swimlane flowchart (flow) report

## Files

- `plugins/flow/package.json`: flow plugin workspace manifest (`@blanco/plugin-flow`, `./rules` export).
- `plugins/flow/tsconfig.json`: extends `../../tsconfig.dom.json`.
- `plugins/flow/src/index.ts`: `export {}` placeholder.
- `plugins/flow/src/rules/shapes.ts`: `blanco.flow.lane`, `blanco.flow.activity`, `blanco.flow.decision`, `blanco.flow.end` ShapeDefinitions (v1), plus internal edge shape registration placeholder not exported as domain object.
- `plugins/flow/src/rules/rules.ts`: `createFlowRules()` DomainRules for `blanco.flow.insertStep`.
- `plugins/flow/src/rules/rules.test.ts`: U-05 rule assertions and hard-rule tests.
- `plugins/flow/src/rules/index.ts`: exports shapes/rules/manifest.

## Exports

- `flowShapes` (`plugins/flow/src/rules/shapes.ts`): lane/activity/decision/end shapes. Step nodes have `laneId: string|null` (single lane, null allowed) `[draft]`. Step geometry exposes stable `in`/`out` ports `[draft]`.
- `createFlowRules()` (`plugins/flow/src/rules/rules.ts`): `pluginId="blanco.flow"`. `authorizeAndExpand` handles `blanco.flow.insertStep`: validates edge/ids/lane, adds new step node, replaces original edge with left edge targeting inserted step and new right edge from inserted step to original target in one transaction. Condition stays on source side (left/original edge); condition removed from right edge. `validateFinal` rejects invalid lane references; flags unconnected decision branches and missing decision outgoing condition labels as `severity:"warning"` (not rejected). `onTargetRemoved` returns `free-endpoint`.
- `FLOW_MANIFEST` (`plugins/flow/src/rules/index.ts`): flow manifest with lane/activity/decision/end shape types and `blanco.flow.insertStep`.

## Commands

- `npm install` — PASS (linked plugin workspace).
- `npx vitest run plugins/flow/src` — PASS, 1 file / 5 tests.
- `npm run typecheck -w @blanco/plugin-flow` — PASS.
- `npx eslint plugins/flow/src --max-warnings 0` — PASS.
- `npx prettier --check plugins/flow/src` — PASS (ran `npx prettier --write plugins/flow/src` for formatting).

## Guesses

- `[draft]` Flow step nodes expose stable ports `in`/`out`; insertStep binds edges to these ports. Real connector port semantics may need alignment with core connector/edge model.
- `[draft]` Edge type used in tests/rules is `blanco.flow.edge` for ownership in isolated rule set; command preserves original edge type when inserting. Integration with `core.connector` should be confirmed.
- `[draft]` “Activity belongs to at most one lane” modeled as single `laneId` prop (string|null); lane membership is by reference, not parentId.
- `[draft]` Missing decision label/unconnected branch detection runs in `validateFinal` and emits warnings (non-blocking). It is triggered when transaction affects flow-owned objects; empty-op validation is not asserted.
- `[draft]` insertStep creates step with default pose/order/label; host/UI can position/name afterward.

## Contract problems

- U-05 says “directed edges, condition labels”. Core connector shape/edge representation and where condition is stored (texts vs props) is not fully settled for flow plugin integration; implementation keeps condition on source edge texts.condition and removes from new right edge.
- `validateFinal` only runs for affected rule owners in pipeline; warning-only flagging on untouched existing scenes may require a touching op. Test uses a field.set touch to exercise warning.

## Not verified

- Desktop/phone UI flows, drag/branch drawing, lane move responsibility updates.
- Integration with core connector edges and editor tools.
- Raw-op bypass attempts beyond invalid lane reference/warning path covered.
- Full repo/workspace checks; only scoped plugin done-checks run.

## Fixes

Addressed Codex verification defects from `docs/tasks/reports/TASK-19-flow-verify-codex.md` in `plugins/flow/src/rules/` only (tests added first, then fixes).

- **F05-01 (lane reassignment responsible role, P2) [draft]:** Added `blanco.flow.setLane` command and manifest entry. Command validates `nodeId/laneId`, rejects unexpected keys, and when lane/step carry `responsibleRole` sets step `responsibleRole` to lane role (or `null` if lane role absent). `validateFinal` also rejects mismatched lane/step `responsibleRole` when both present as strings. Narrow draft: role is represented by optional `responsibleRole` prop on lane/step; raw `field.set laneId` without command is guarded by validation but role sync requires command.
- **F05-02 (free-endpoint branch warning, P2):** `validateFinal` now warns per outgoing decision edge when `edge.b.kind !== "bound"` (unconnected branch), in addition to missing-label warning.
- **F05-03 (core connector bypass, P2 integration) [draft]:** Added exported `createFlowAwareCoreRules(base)` wrapper that appends Flow decision warnings to wrapped core `validateFinal`. Draft integration boundary: hosts registering core+flow should use `createFlowAwareCoreRules(coreRules)` when core connectors may connect to flow decisions; flow rules alone cannot observe core-owned edge writes due pipeline owner scheduling.
- **F05-04 (runtime extra keys, P3) [draft]:** `authorizeAndExpand` rejects unexpected keys for `blanco.flow.insertStep` and `blanco.flow.setLane` at runtime command boundary.
- **F05-05 (shape bounds local, P2):** Step and lane shape `geometry.bounds` now return local `{x:0,y:0,w,h,r:0}`; hit tests unchanged.

**Checks:** `npx vitest run plugins/flow/src` PASS (1 file, 10 tests). `npm run typecheck -w @blanco/plugin-flow` PASS. `npx eslint plugins/flow/src --max-warnings 0` PASS. `npx prettier --check plugins/flow/src` PASS.

**Draft decisions listed:** `setLane` command/manifest addition; `responsibleRole` prop name/shape; core+flow integration via `createFlowAwareCoreRules`; strict runtime command key rejection.
