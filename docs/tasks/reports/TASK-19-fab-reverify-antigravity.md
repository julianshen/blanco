# TASK-19 U-08 (fab) Re-verification Report

## Verdict

**pass** — All six defects (`FB08-01` through `FB08-06`) and both policy gaps (`defaultClearanceMm` when omitted, route-route intersection policy) from `TASK-19-fab-verify-codex.md` are resolved, and all 24 tests in `plugins/fab/src` pass.

## Done-check output

- `npx vitest run plugins/fab/src`: Exit 0 — `Test Files  2 passed (2)`, `Tests  24 passed (24)` (`namespace.test.ts`: 5, `rules.test.ts`: 19, `125ms`).
- `npm run typecheck -w @blanco/plugin-fab`: Exit 0 (`tsc --noEmit -p tsconfig.json`).
- `npx eslint plugins/fab/src --max-warnings 0`: Exit 0.
- `npx prettier --check plugins/fab/src`: Exit 0 (`All matched files use Prettier code style!`).

## Invariant coverage

| Invariant / Defect                                                                              | Coverage in `plugins/fab/src/rules/rules.test.ts`   | Can it fail?                                                                                         |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| FB08-01: raw `field.set planId` cannot transfer existing objects between plans                  | `FB08-01` regression                                | Yes (killed by `F-M1`)                                                                               |
| FB08-02: spatial fab objects require top-level `parentId: null`                                 | `FB08-02` regression                                | Yes (killed by `F-M2`)                                                                               |
| FB08-03: `placeEquipment` converts `x`/`y` to stored unit without resizing `w`/`h`/`clearance`  | `FB08-03` regression                                | Yes (killed by `F-M3`)                                                                               |
| FB08-04: oversized `clearance` / derived coordinates exceeding `Number.MAX_VALUE / 16` rejected | `FB08-04` regression                                | Yes (note: `F-M4` survived because `Number.MAX_VALUE` still overflows in `toMmPose`/`obbIntersects`) |
| FB08-05: `blanco.fab.area` validates `planId` against existing plans                            | `FB08-05` regression                                | Yes                                                                                                  |
| FB08-06: `blanco.fab.placeEquipment` rejects extra input keys                                   | `FB08-06` regression                                | Yes (killed by `F-M5`)                                                                               |
| Namespace & type continuity (`validateFinal`)                                                   | `plugins/fab/src/rules/namespace.test.ts` (5 tests) | Yes                                                                                                  |

## Mutants

Mutated temporary copies of `plugins/fab/src/rules/rules.ts` in `/tmp/reverify`:

| Mutant | Change                                                       | Result                                                                           |
| ------ | ------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| F-M1   | Allow changing `planId` of existing object                   | **Killed**                                                                       |
| F-M2   | Allow nested `parentId !== null` on spatial fab nodes        | **Killed**                                                                       |
| F-M3   | Drop unit conversion `factor` on `x`/`y` in `placeEquipment` | **Killed**                                                                       |
| F-M4   | Drop `Math.abs(n) > Number.MAX_VALUE / 16` headroom check    | **Survived** (`Number.MAX_VALUE` still triggers non-finite/SAT overflow in test) |
| F-M5   | Allow extra keys in `placeEquipment` input                   | **Killed**                                                                       |

## Defects

None.

## Rule violations

None (`plugins/fab/src/rules/` imports only `@blanco/model`, `@blanco/rules`, and relative modules).

## Not checked

- Desktop/phone UI and SVG export (out of scope for pure rules).
