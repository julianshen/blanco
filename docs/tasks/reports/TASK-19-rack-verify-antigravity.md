# TASK-19 U-07 (rack) Verification Report

## Verdict

**pass** — All U-07 acceptance assertions, hard rule 10 raw-op protections, unmount semantics (`rackId: null` without `startU`/`face`), and `src/rules` import boundaries hold. No blocking defects found (two minor test-coverage gaps noted from surviving mutants M1 and M4).

## Done-check output

Ran `npx vitest run plugins/rack/src && npm run typecheck -w @blanco/plugin-rack && npx eslint plugins/rack/src --max-warnings 0 && npx prettier --check plugins/rack/src`:

- `npx vitest run plugins/rack/src`: `Test Files  1 passed (1)`, `Tests  15 passed (15)`, `Duration  194ms` (`plugins/rack/src/rules/rack.test.ts`: 15 passed)
- `npm run typecheck -w @blanco/plugin-rack`: `tsc --noEmit -p tsconfig.json` exited 0
- `npx eslint plugins/rack/src --max-warnings 0`: exited 0
- `npx prettier --check plugins/rack/src`: `All matched files use Prettier code style!`

## Invariant coverage

| Invariant (brief / `domains.md` U-07 / `acceptance.md` U-07)                                                                                                  | Test in `plugins/rack/src/rules/rack.test.ts`                                                                                                                          | Can it fail?                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 19U used of 42U reports 45% after rounding (unique U across faces/depth groups)                                                                               | `U-07 product p20: 19 unique U of 42 round to 45 percent across faces and depth groups`                                                                                | Yes (fails if utilization sums instead of merging intervals, or computes wrong percentage) |
| Two overlapping mounts on one face commit one, loser stays Unassigned (`rackId: null`)                                                                        | `U-07 arch p21: last 2U race commits exactly one in either order (false/true)`                                                                                         | Yes (fails if overlap check or concurrency order rejects both or allows both)              |
| Moving the rack on the plan changes no `startU` or equipment metadata                                                                                         | `U-07 product p20: moving rack plan pose leaves all slot metadata unchanged`                                                                                           | Yes (fails if `node.place` on rack mutates equipment slot props)                           |
| Dual-face (`both`) conflicts with `front` and `rear`; separate faces coexist                                                                                  | `U-07 product p20: both faces conflict with front and rear, while separate faces coexist`                                                                              | Yes (fails if `facesConflict` ignores `both`, killed by M2)                                |
| Out-of-bounds, non-integer, unsafe numbers, and occupied interior slots reject atomically                                                                     | `U-07 arch p21: occupied interior units, bounds and non-integer slots reject atomically`                                                                               | Yes (fails if bounds or integer checks are wrong, killed by M3)                            |
| Hard rule 10: raw `field.set`, `field.unset`, `node.add`, `node.place`, `edge.put`, rack shrink/remove cannot create overlap or dangling/out-of-bounds mounts | `hard rule 10 U-07: raw mounting fields, nested paths and initial props cannot bypass mount`, `raw rack shrink or removal...`, `validateFinal sees slot violations...` | Yes (killed by M5; `validateFinal` runs on any scene mutation)                             |
| Unmount with `rackId: null` needs no `startU` or `face` (and rejects extra slot fields)                                                                       | `hard rule 11 U-07: mount, remount and unassign preserve unknown props...`, `strict command schema...`                                                                 | Yes (killed by M6)                                                                         |
| Hard rule 11: unknown props, photos, annotations survive mount/remount/unassign                                                                               | `hard rule 11 U-07: mount, remount and unassign preserve unknown props, photos and annotations`                                                                        | Yes (fails if command overwrites node props/pose)                                          |

## Mutants

Mutated temporary copies of `plugins/rack/src/rules/rules.ts`, `data.ts`, and `shapes.ts` in `/tmp/rack-verify` and ran `rack.test.ts` (15 tests):

| Mutant | Change                                                                                                | Result                                                                                                                                                                                                                     |
| ------ | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1     | `rules.ts`: overlap check `m.startU <= mount.startU + mount.heightU - 1` changed to `<`               | **Survived** (existing tests have `m` starting strictly before `mount.endU`, e.g. `1..2` vs `2..2` where `m.startU=1 < 2`; no test places `m` starting on `mount`'s exact last U, e.g. `a` at `2..3` before `b` at `1..2`) |
| M2     | `data.ts`: `facesConflict` ignores `"both"` (`a.face === b.face` only)                                | **Killed** (`both faces conflict with front and rear...`)                                                                                                                                                                  |
| M3     | `rules.ts`: out-of-bounds `mount.startU > capacity` changed to `>=`                                   | **Killed** (`occupied interior units, bounds...` where `startU=42, heightU=1` on 42U rack)                                                                                                                                 |
| M4     | `rules.ts`: `rackUtilization` uses `Math.floor` instead of `Math.round`                               | **Survived** (`19/42 * 100 = 45.238...` rounds down to `45` under both `round` and `floor`; no test exercises a `.5+` fraction such as `20/42 -> 48`)                                                                      |
| M5     | `shapes.ts`: `equipmentShape.fieldAccess` returns `"writable"` for mounting fields                    | **Killed** (`raw mounting fields, nested paths and initial props cannot bypass mount`)                                                                                                                                     |
| M6     | `rules.ts`: disable `rackId === null` branch in `allowed` keys (requiring `startU`/`face` on unmount) | **Killed** (`mount, remount and unassign...`)                                                                                                                                                                              |
| M7     | `data.ts`: drop `a.depthGroup === b.depthGroup` in `facesConflict`                                    | **Killed** (`19 unique U of 42...` where `"default"` and `"shallow"` coexist on `"front"`)                                                                                                                                 |

## Defects

None blocking. (Minor test-hardening note: adding a single-unit boundary-touching overlap test in reverse order `2..3` then `1..2` and a rounding-up utilization case like `20/42 -> 48%` would kill M1 and M4.)

## Rule violations

None observed:

- `plugins/rack/src/rules/*.ts` (non-test code) imports only `@blanco/model` and `@blanco/rules` (no `@blanco/editor`, `@blanco/react`, Konva, Yjs, DOM, or Node APIs).
- `plugins/rack/package.json` matches `plugins/kanban/package.json` dependencies.
- No module-level mutable state, no array index used as identity (`photos` and `annotations` are keyed maps), no changes to existing shared declarations.
- `[draft]` guesses in `docs/tasks/reports/TASK-19-rack-codex.md` match `docs/specs/domains.md` U-07 and `contracts-draft/src/domains.ts`.

## Not checked

- UI / desktop drag preview / phone workflows and attachment upload retry (out of scope for pure rules).
- Root-level repo checks (`npm run format`, `npm run check`) per `VERIFY.md`.
