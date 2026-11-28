# TASK-19 Sequence and Fab fixes

## Files

- `plugins/sequence/src/rules/rules.ts` validates command and anchor input, includes fragments in event placement, and checks branch and activation references.
- `plugins/sequence/src/rules/rules.test.ts` covers S06-01 through S06-04, raw operations, and stable branch and port IDs.
- `plugins/fab/src/rules/rules.ts` protects plan membership, enforces a flat collision frame, converts incoming coordinates, and validates clearance geometry.
- `plugins/fab/src/rules/shapes.ts` allows omitted equipment clearance for the host default.
- `plugins/fab/src/rules/rules.test.ts` covers FB08-01 through FB08-06, clearance defaults and route policy, plus rotation-only collision and raw operation checks.

## Exports

No public signatures changed.

- `createSequenceRules` includes sibling fragments in timeline placement. Changing fragments clears the old branch in the same transaction. Final validation rejects references outside the containing fragment and reports branch impact for both command and coherent raw writes. Activation references resolve to participants and events, with endpoints in timeline order. The command rejects extra keys in the payload and its anchor variant.
- `createFabRules` prevents transfer of existing objects between plans and validates area plan references. Equipment, obstacles and material routes must be top-level, so a generic ancestor cannot move a valid footprint. The command converts x/y into the stored unit and preserves footprint dimensions and clearance. Final validation rejects unsupported numeric ranges before collision projection. The command rejects extra keys.

## Commands

The regression run before production changes yielded 18 failing assertions and 18 passes across both suites. The failures reproduced the reported reference, ordering, overwrite, coordinate, and geometry problems as well as the two Fab policy cases.

| Scoped command                               | Sequence                    | Fab                         |
| -------------------------------------------- | --------------------------- | --------------------------- |
| `npx vitest run plugins/<name>`              | 17 passed                   | 19 passed                   |
| `npm run typecheck -w @blanco/plugin-<name>` | Exit 0                      | Exit 0                      |
| `npx eslint plugins/<name> --max-warnings 0` | Exit 0                      | Exit 0                      |
| `npx prettier --check plugins/<name>`        | All matched files formatted | All matched files formatted |

The acceptance fixtures still pass. The added tests also check that a valid raw Sequence branch exit emits exactly one warning, that Fab detects a collision introduced solely by rotation, and that both plugins reject a raw binding to an array-index port ID.

## Guesses

- **Sequence [draft]** Direct sibling fragments occupy a slot in the timeline. Anchors refer to siblings in the selected container. An event moving to another fragment arrives unassigned to a branch because the command input only names the fragment. A raw write may supply a valid branch in that fragment.
- **Sequence [draft]** An empty activation may have no participant while it has no endpoints. Supplied endpoints must resolve to events and may coincide. The rules allow an open-ended activation using null.
- **Fab [draft]** Spatial objects use a flat coordinate frame and reference the plan by ID. Existing valid memberships stay fixed. A host creating a copy uses fresh object IDs and assigns their plan membership at creation. A nested legacy footprint is rejected on a Fab-validated edit until it is moved into the supported frame.
- **Fab [draft]** Omitted equipment clearance uses the host default. Explicit zero means no padding, including the existing equipment shape default. Routes may cross other routes. Pairs involving equipment or obstacles keep the prior hard-footprint policy.
- **Fab [draft]** The numeric guard leaves headroom for corner and projection arithmetic. The prior contact tolerance remains in effect.

## Contract problems

- The Sequence command has no destination branch ID. Branch-impact feedback now comes from final validation so the same rule covers raw writes. A host showing impact before submission needs to preview the transaction and surface its warnings.
- Cross-owner validation still depends on what the shared pipeline schedules. The Fab flat-frame guard prevents new spatial children under foreign nodes. A board that already contains invalid nested spatial objects needs repair before normal editing. Fab rules alone cannot intercept a core-only write on such a legacy board.

## Not verified

Browser warning presentation, legacy board migration, plan-copy workflow, and SVG export. The scoped checks exercise the pure rules and shared transaction pipeline.
