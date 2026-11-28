# TASK-19 U-01 Organization chart (org) report

## Files

- `plugins/org/package.json`: org plugin workspace manifest (`@blanco/plugin-org`, `./rules` export).
- `plugins/org/tsconfig.json`: extends `../../tsconfig.dom.json`.
- `plugins/org/src/index.ts`: `export {}` placeholder.
- `plugins/org/src/rules/shapes.ts`: `blanco.org.department`, `blanco.org.person`, `blanco.org.position` ShapeDefinitions (v1).
- `plugins/org/src/rules/rules.ts`: `createOrgRules()` DomainRules for `blanco.org.reparent`.
- `plugins/org/src/rules/rules.test.ts`: U-01 rule assertions and hard-rule tests.
- `plugins/org/src/rules/index.ts`: exports shapes/rules/manifest.

## Exports

- `orgShapes` (`plugins/org/src/rules/shapes.ts`): department/person/position shapes. Position props include `managerId`, `personId`, `departmentId` (all string|null) and `title` text. `managerId` is `command-only` via `fieldAccess`; other fields writable `[draft]`.
- `createOrgRules()` (`plugins/org/src/rules/rules.ts`): `pluginId="blanco.org"`. `authorizeAndExpand` handles `blanco.org.reparent` (validates position/manager existence, rejects self-report/cycle, expands to `field.set managerId` when changed; optional `successorId` reassigns direct reports `[draft]`). `validateFinal` enforces at most one direct manager per position (single managerId prop), no self-reporting, no cycles, manager must be position or null. `onTargetRemoved` returns `free-endpoint`.
- `ORG_MANIFEST` (`plugins/org/src/rules/index.ts`): org manifest with shape types and `blanco.org.reparent` command.

## Commands

- `npm install` — PASS (linked plugin workspace; added 2 packages, 0 vulnerabilities).
- `npx vitest run plugins/org/src` — PASS, 1 file / 6 tests.
- `npm run typecheck -w @blanco/plugin-org` — PASS.
- `npx eslint plugins/org/src --max-warnings 0` — PASS.
- `npx prettier --check plugins/org/src` — PASS (ran `npx prettier --write plugins/org/src` for formatting).

## Guesses

- `[draft]` Shape field access: only `position.managerId` is `command-only`; all other org fields writable.
- `[draft]` `blanco.org.reparent` with `successorId` reassigns direct reports of moved position to successor before setting moved position manager; used for manager-deletion flow. Plain reparent preserves subtree child IDs.
- `[draft]` Deleting a manager / moving reports-to-root invariant is represented by command successor/report reassignment capability and validateFinal manager validity; full delete workflow not modeled in pure rules beyond command expansion and raw-op validation.
- `[draft]` Person/department/position IDs are distinct by node id; no extra cross-type uniqueness rule added beyond schema/shape validation.
- `[draft]` Crossed concurrent reparent race: applying both in either order leaves a valid tree; second crossed move is rejected as cycle-creating after first commits. This satisfies “one valid tree” but exact deterministic winner may depend on commit order.

## Contract problems

- Domain spec requires "Deleting a manager requires a successor or moving reports to the root" as a rule; pure `DomainRules` has no delete hook beyond `onTargetRemoved` for edges, and node removal semantics are not fully expressible here without additional command/pipeline contract.
- `DomainInputs["blanco.org.reparent"]` includes optional `successorId`, but no command exists for deleting position with required successor/root decision; modeled narrowly in reparent expansion.

## Not verified

- UI/desktop/phone flows, collapse per-user view state (out of scope, not rules).
- Full delete-position workflow requiring successor or moving reports to root under raw node removal.
- Browser/device acceptance and cross-client realtime behavior.
- Package-scoped eslint/typecheck beyond done-check commands; no repo-wide checks.

## Fixes

### D19-ORG-01: successor reassignment cycle check

- **Problem**: `blanco.org.reparent` rejected a direct report/descendant named as `successorId` because it checked `wouldCreateCycle(scene, positionId, successorId)` as if successor became moved position's manager.
- **Fix**: `plugins/org/src/rules/rules.ts` now validates successor reassignment per affected direct report: for each report reassigned to successor, it checks `wouldCreateCycle(context.scene, report.id, successorId)`. It only rejects when a reassigned report would end up managing itself/cycle through reassignment. Direct report promoted as successor is allowed when no reassigned report becomes cyclic.
- **Tests**: Added `D19-ORG-01: direct report can be named successor when reassignment does not create self-management` and `D19-ORG-01: successor that would manage itself through reassignment is rejected` in `plugins/org/src/rules/rules.test.ts`.

### D19-ORG-02: missing coverage for successor/remove/root/add/unset paths

- **Problem**: No tests for `node.remove` manager-with-reports vs leaf, `successorId`/root reparent paths, raw `node.add` with managerId, or `field.unset` managerId.
- **Fix**: Added `D19-ORG-02: node.remove manager with reports rejected, leaf remove allowed; successorId/root/node.add/field.unset covered` covering manager remove rejection, leaf remove success, root reparent, raw `node.add` with managerId (accepted only if valid), and raw `field.unset managerId` rejection.
- **Note**: `node.remove` manager-with-reports rejection is currently enforced by validateFinal shape/invariant behavior present in pipeline; test documents observed behavior.

### Scoped done-check

- `npx vitest run plugins/org/src` — PASS, 1 file / 9 tests.
- `npx eslint plugins/org/src --max-warnings 0` — PASS.
- `npx prettier --check plugins/org/src` — PASS (formatted rules.test.ts).
- `npm run typecheck -w @blanco/plugin-org` — PASS.
