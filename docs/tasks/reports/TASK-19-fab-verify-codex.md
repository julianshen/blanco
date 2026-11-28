# TASK-19 U-08 Fab verification

## Verdict

**Fail.** Both supplied U-08 acceptance tests pass. Raw writes can move equipment between alternatives or cause a hard overlap through a parent transform. A placement command that changes the input unit also changes the physical footprint and clearance. These failures affect the plan isolation and geometry that the acceptance fixtures exercise only in simpler cases.

## Done-check output

| Command                                   | Result                                            |
| ----------------------------------------- | ------------------------------------------------- |
| `npx vitest run plugins/fab`              | Exit 0, 1 file, 6 tests passed                    |
| `npm run typecheck -w @blanco/plugin-fab` | Exit 0, no diagnostics                            |
| `npx eslint plugins/fab --max-warnings 0` | Exit 0, no diagnostics                            |
| `npx prettier --check plugins/fab`        | Exit 0, all matched files use Prettier code style |

External probes produced **3 passes and 10 failures**. Two failures test conservative expectations for open policies, default clearance and route intersections. They are described accordingly below. The probes, configuration, and per-mutant logs are under `/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task19-fab-79xcieto`.

```sh
p=/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task19-fab-79xcieto
node node_modules/vitest/vitest.mjs run --root "$p" --config "$p/vitest.config.mjs" fab/probe.test.ts
```

## Invariant coverage

| Invariant                                                   | Test                                                                                                                                                                                        | Can it fail?                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan B rotation preserves Plan A record and source identity | Supplied `U-08 acceptance: rotating equipment in plan B leaves plan A's record unchanged`                                                                                                   | Yes. M1 and M3 fail. The same sourceId appears in both plans, while distinct node IDs localize the edit. Raw membership transfer fails independently.                                                                                                                   |
| Hard overlap rejects and clearance intrusion warns          | Supplied `U-08 acceptance: a hard overlap is rejected and a clearance intrusion is a warning`                                                                                               | Yes. M4, M5 and M9 fail. A warning-only path case proves that the transaction can succeed.                                                                                                                                                                              |
| Raw operations retain authority checks                      | Supplied `hard rule 10: raw node.place cannot create a hard overlap and emits clearance warning` and external raw field/edge/ancestor probes                                                | Direct raw pose overlap rejects. Raw unit change that introduces overlap rejects, raw clearance increase warns, and removing a plan referenced by equipment rejects. A fake bound port `0` rejects. Raw reparent and foreign ancestor movement bypass footprint checks. |
| Model units and clockwise rotated collision                 | Supplied `U-08 product p21: unit conversion across m and mm detects rotated overlap and host options apply` and external `90 degree rotation creates collision where zero degrees is clear` | M6 fails. M7 survives the supplied suite, whose two command rotations are both zero. The external rotation-only collision passes. Input unit changes distort physical dimensions.                                                                                       |
| Stable IDs and valid plan references                        | Supplied `hard rule 5 & permissions: shapes, manifest, cross-plan, and viewer rejections` plus external raw transfer and creation                                                           | M2 fails. Cross-plan commands and viewer writes reject. M8 survives, and area membership accepts nonexistent plan IDs.                                                                                                                                                  |
| Preserve unknown data                                       | Supplied `hard rule 11: unknown props survive blanco.fab.placeEquipment`                                                                                                                    | Directly checks the moved equipment's serial property.                                                                                                                                                                                                                  |
| v1 shapes, target removal and rule options                  | Supplied manifest/default validation assertions and inspection                                                                                                                              | Five v1 shapes are registered. Default free endpoint matches the brief. Rule version is copied from options. Supplied tests never assert the version or exercise a default-clearance warning.                                                                           |
| Independent copy and reference remapping                    | Distinct records exercised in supplied plan-isolation test                                                                                                                                  | Copy construction and remapping have no tests or implementation here. The draft command only places existing equipment. The report assigns copy creation to a higher-level workflow.                                                                                    |

## Mutants

All ran against the six supplied tests in the temporary copy. Every mutation was restored and copied production/test files matched the workspace afterward.

| ID  | Change                                                      | Result   |
| --- | ----------------------------------------------------------- | -------- |
| M1  | Invert command rotation sign                                | Killed   |
| M2  | Remove command's equipment/plan match check                 | Killed   |
| M3  | Check collisions across all plans together                  | Killed   |
| M4  | Remove hard overlap rejection                               | Killed   |
| M5  | Strip clearance warning severity                            | Killed   |
| M6  | Change metre conversion from 1000 to 1                      | Killed   |
| M7  | Ignore rotation in the cosine term of the rectangle corners | Survived |
| M8  | Accept spatial objects referencing absent plans             | Survived |
| M9  | Ignore the first equipment's explicit clearance             | Killed   |

## Defects

1. **FB08-01 (P1) — Raw plan reassignment bypasses alternative isolation.** Seed plans A and B with equipment E belonging to A. Raw `field.set E.props.planId = B` commits and removes E from A's membership. Placement explicitly rejects that same equipment/plan pairing, while generic writes can silently change it. Preserve an existing object's plan membership through final validation, or define an explicit authorized transfer with independent-copy semantics. A fix should still allow valid creation in a plan. `rules.ts`, plan existence and per-plan bucketing. `shapes.ts`, writable field access.
2. **FB08-02 (P1) — Collision checks ignore parent transforms and ancestor-only changes.** Place equipment E at x=0 with width 100 and an obstacle at x=250 in the same plan. Raw-reparent E into an area at x=200 without changing its local pose. The operation commits although its composed interval is [200,300]. In the reverse probe, an obstacle at x=0 falsely blocks an edit to E nested at x=200. All collision rectangles use the bare local pose. A separate mixed-rule probe moves a core group containing E from x=0 to x=200 and also commits. The transaction pipeline dispatches final checks to touched owners, so composing coordinates alone will not cover a foreign ancestor move. Use a consistent plan coordinate composition with validation on affected descendants, or explicitly enforce a hierarchy that excludes unsupported transforms.
3. **FB08-03 (P1) — Input unit changes resize existing equipment.** Place a 100 × 60 mm footprint with 30 mm clearance using x=1, y=2 and `unit: "m"`. The command records x=1, y=2, unit metres, and retains w=100, h=60 and clearance=30. That turns the footprint into 100 × 60 metres with a 30 metre envelope. Normalize incoming coordinates to the existing storage unit or convert all dimensional fields together. Check hard and warning outcomes after switching units as well as the physical size. `rules.ts`, command expansion.
4. **FB08-04 (P2) — A finite oversized clearance can suppress its own warning.** Put a 100 mm wide equipment at x=0 and an obstacle at x=120. Set equipment clearance to `Number.MAX_VALUE` with a raw field write. The value passes finite/nonnegative validation and the transaction commits without warning. Doubling it when padding overflows, and projection over the resulting corners can leave invalid extrema. Bound normalized geometry and validate derived dimensions before projection. Reject unsupported values or return a defined diagnostic.
5. **FB08-05 (P2) — Process areas can reference nonexistent plans.** Raw-add a fab area with `planId: "ghost"` when only plan A exists. The transaction commits. Areas have a plan reference in the chosen data model, but only equipment, obstacles and paths enter the plan-reference check. Apply the membership check to areas independently of the collision matrix. `rules.ts`, `isSpatialFabNode` and `validateFinal`.
6. **FB08-06 (P3) — Command accepts keys the draft schema forbids.** Add `extra: true` to a valid placement input. The command commits although the schema sets `additionalProperties: false`. Reject additional keys at the runtime boundary or align the schema with the intended extension behavior.

Two policy gaps surfaced in the probes:

- **Default envelope policy.** With 0 clearance, an obstacle 20 mm beyond the footprint, and `defaultClearanceMm: 30`, the transaction succeeds with no warning. Zero counts as explicit for equipment, and non-equipment envelopes are never used in any comparison. Consequently the option has no effect on a valid scene. The source leaves the host's site rule policy open. Define an absent/default equipment clearance that can select the configured value or remove the ineffective option.
- **Route intersection policy.** Two overlapping raw-added path rectangles produce a hard rejection. The same pairwise footprint rule applies to every path, obstacle and equipment combination, with no host option for different classes. The supplied acceptance case does not settle path/path behavior. Product p21 distinguishes material routes from equipment footprints and assigns site rules to the host. Confirm and document the collision matrix, including envelope/envelope behavior and the fixed 1e-6 mm tolerance, before treating every path intersection as a hard overlap.

## Rule violations

Production rules use only relative imports and model/rules types. Workspace dependencies match Kanban. The five shapes and manifest use explicit stable IDs. Array indices iterate collision pairs rather than identify records. No renderer, CRDT, DOM or Node API imports or module-level mutable state were found. No protected declaration change was attributable to this plugin.

Separate plan records with shared source identity fit U-08. Rectangular footprints and uniform padding are reasonable draft geometry behind that design. Degrees-to-radians conversion matches the draft command and model rotation path. The ordinary placement contract still needs consistent input units and coordinate frames. The plan-copy remapping requirement remains an integration deliverable, as cloning is outside this command's input contract.

## Not checked

Desktop and phone interaction, fixed-zoom visuals, copy/export with legend and units, and performance on large plans. U-08 defines no simultaneous-claim outcome. The verification wrote only this report in the workspace.
