# TASK-19 U-01 (org) Verification Report

## Verdict

**fail** — Core cycle prevention and crossed concurrent reparents work, and `src/rules` respects package/import boundaries. However, `blanco.org.reparent` with `successorId` has a bug that rejects promoting any direct report (or descendant) of the moved position as successor, `node.remove` on a manager with reports and `successorId` reassignment have zero test coverage, and 5 of 7 tested mutants survive against the existing 6-test suite.

## Done-check output

Ran `npx vitest run plugins/org/src && npm run typecheck -w @blanco/plugin-org && npx eslint plugins/org/src --max-warnings 0 && npx prettier --check plugins/org/src`:

- `npx vitest run plugins/org/src`: `Test Files  1 passed (1)`, `Tests  6 passed (6)`, `Duration  131ms` (`plugins/org/src/rules/rules.test.ts`: 6 passed)
- `npm run typecheck -w @blanco/plugin-org`: `tsc --noEmit -p tsconfig.json` exited 0
- `npx eslint plugins/org/src --max-warnings 0`: exited 0
- `npx prettier --check plugins/org/src`: `All matched files use Prettier code style!`

## Invariant coverage

| Invariant (brief / `domains.md` U-01 / `acceptance.md` U-01)                                                   | Test in `plugins/org/src/rules/rules.test.ts`                                                                          | Can it fail?                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reparenting a position onto its own descendant is rejected                                                     | `U-01 acceptance: reparenting a position onto its own descendant is rejected`                                          | Yes, if both `authorizeAndExpand` and `validateFinal` omit cycle checks                                                                                         |
| Two crossed manager changes commit as one valid tree                                                           | `U-01 acceptance: two crossed manager changes commit as one valid tree`                                                | Yes, if `field.set` expansion or cycle rejection fails                                                                                                          |
| Hard rule 10: raw `field.set` / `field.unset` / `node.add` cannot bypass `managerId` command-only access       | `hard rule 10: raw managerId write is command-only` (covers `field.set` only; `node.add` and `field.unset` not tested) | Yes, if `positionShape.fieldAccess` allows `managerId`                                                                                                          |
| Hard rule 10: no reporting cycles / self-report / invalid manager under any raw op order (`validateFinal`)     | `hard rule 10: raw field.set managerId cannot create self-report/cycle/invalid manager`                                | **No** (for `validateFinal`): `field.set` on `managerId` is blocked earlier by `fieldAccess` (`command-only`), so `validateFinal` is never reached by that test |
| Moving a subtree preserves child position IDs                                                                  | `U-01: moving a subtree preserves child position IDs`                                                                  | Yes, if reparent drops/rewrites child `managerId` or omits `field.set`                                                                                          |
| Hard rule 11: unknown props survive `blanco.org.reparent`                                                      | `hard rule 11: unknown props survive reparent command`                                                                 | Yes, if reparent replaces `props` instead of using `field.set`                                                                                                  |
| Deleting a manager with reports requires a successor or moving reports to root (`node.remove` / `successorId`) | **None**                                                                                                               | N/A                                                                                                                                                             |
| `blanco.org.reparent` validation errors (self-report, unknown position/manager, `managerId: null` to root)     | **None**                                                                                                               | N/A                                                                                                                                                             |

## Mutants

Mutated temporary copies of `plugins/org/src/rules/rules.ts` and `plugins/org/src/rules/shapes.ts` in `/tmp/org-verify` and ran `rules.test.ts` (6 tests):

| Mutant | Change                                                                                               | Result                                                                                                                             |
| ------ | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| M1     | `rules.ts`: disable `wouldCreateCycle(context.scene, positionId, managerId)` in `authorizeAndExpand` | **Survived** (`validateFinal` still catches the cycle; test does not inspect `problem.code` or test `authorizeAndExpand` directly) |
| M2     | `rules.ts`: disable `while (cur)` cycle-check loop in `validateFinal`                                | **Survived** (`authorizeAndExpand` catches command cycles and `fieldAccess` blocks raw `field.set` before `validateFinal` runs)    |
| M3     | `shapes.ts`: `positionShape.fieldAccess` returns `"writable"` for all paths                          | **Killed** (2 tests fail: `hard rule 10: raw field.set managerId...` and `hard rule 10: raw managerId write is command-only`)      |
| M4     | `rules.ts`: disable `if (managerId === positionId)` in `authorizeAndExpand`                          | **Survived** (`wouldCreateCycle` and `validateFinal` also reject self-reporting; no test covers self-report via command)           |
| M5     | `rules.ts`: skip pushing `field.set` for `positionId` in `authorizeAndExpand`                        | **Killed** (2 tests fail: `two crossed manager changes` and `moving a subtree preserves child position IDs`)                       |
| M6     | `rules.ts`: disable entire `if (successorId !== undefined)` block in `authorizeAndExpand`            | **Survived** (no tests use `successorId`)                                                                                          |
| M7     | `rules.ts`: disable `if (managerId !== null)` non-position/missing manager check in `validateFinal`  | **Survived** (no tests remove a manager with reports; raw `field.set` is blocked by `fieldAccess`)                                 |

## Defects

### D19-ORG-01 (Major): `blanco.org.reparent` rejects promoting a direct report (or descendant) as `successorId`

- **Location:** `plugins/org/src/rules/rules.ts:172`
- **Reproduction:** Scene with `root -> mgr`, `mgr -> emp1`, `mgr -> emp2`. Run `blanco.org.reparent` with `{ positionId: "mgr", managerId: null, successorId: "emp1" }`.
  - Expected: `emp2` is reassigned to `emp1` (and `mgr` is moved to `null`).
  - Actual: `wouldCreateCycle(context.scene, "mgr", "emp1")` walks up from `emp1` to `mgr` and returns `true`, rejecting with `RULE_VIOLATION: "Successor would create a cycle"`.
- **Suggested fix:** Do not pass `(positionId, successorId)` to `wouldCreateCycle` as if `successorId` were becoming `positionId`'s manager. Instead, verify that `successorId` is not a descendant of any _other_ direct report `report` (`report.id !== successorId`) that will be reassigned to `successorId` (and if `positionId` is not being removed, `emp1` stays under `mgr` or is reparented per host flow).

### D19-ORG-02 (Major): Deleting a manager with reports and `successorId` path have no tests

- **Location:** `plugins/org/src/rules/rules.test.ts`
- **Details:** No test verifies that raw `node.remove` on a manager with direct reports is rejected by `validateFinal` (while `node.remove` on a leaf position succeeds), nor are there any tests for `blanco.org.reparent` with `successorId`, `managerId: null` (move to root), `node.add` with non-null `managerId`, or `field.unset` on `managerId`.

## Rule violations

None observed:

- `plugins/org/src/rules/*.ts` (non-test code) imports only `@blanco/model` and `@blanco/rules` (no `@blanco/editor`, `@blanco/react`, Konva, Yjs, DOM, or Node APIs).
- `plugins/org/package.json` dependencies match `plugins/kanban/package.json`.
- No module-level mutable state, no array index used as identity, no edits to existing shared declarations.
- `[draft]` guesses in `docs/tasks/reports/TASK-19-org-opencode.md` align with `docs/specs/domains.md` U-01, except for the `successorId` cycle-check defect (D19-ORG-01) and the fact that `validateFinal` actually does block raw `node.remove` on a manager with remaining reports.

## Not checked

- UI / desktop drag / phone panel flows and per-user collapse view state (out of scope for pure rules).
- Root-level repo checks (`npm run format`, `npm run check`) per `VERIFY.md`.
