# TASK-19 U-05 Flow fixes

## Files

- `plugins/flow/src/rules/rules.ts` enforces lane-role consistency, initializes the role on insert, and assigns decision warning ownership to a single validator.
- `plugins/flow/src/rules/shapes.ts` validates the optional role on lanes and steps.
- `plugins/flow/src/rules/rules.test.ts` ports the re-verification probes and adds regressions for assigned-lane insertion, invalid lane role values, and mixed writes involving removed edges.
- `docs/tasks/reports/TASK-19-flow-fixes-codex.md` records the results.

## Exports

Existing signatures are preserved. `createFlowRules` validates the final association between a step and its lane role for raw and command writes. `setLane` changes or clears the role along with the lane. `insertStep` initializes the role for a step inserted into an assigned lane.

`createFlowAwareCoreRules(coreRules)` still serves as the replacement core rules for a mixed rule set. With the wrapper installed, a transaction affecting a Flow node or edge present before or after the write gets its decision warnings from Flow. Other transactions that dispatch to wrapped core get their decision warnings from the wrapper. This covers core-only connector writes, mixed node/edge writes, removal of a Flow edge, and writes that add and remove a temporary Flow edge. The original core validation still runs.

## Commands

The first regression run produced **7 failures and 12 passes**. The failures reproduced the raw role bypasses, duplicate warnings, missing initial role, and invalid lane role values. The temporary-edge regression was added later and reproduced duplicate warnings before the ownership check was shared between validators.

| Command                                      | Result                                            |
| -------------------------------------------- | ------------------------------------------------- |
| `npx vitest run plugins/flow`                | Exit 0, **19 passed**                             |
| `npm run typecheck -w @blanco/plugin-flow`   | Exit 0, no diagnostics                            |
| `npx eslint plugins/flow --max-warnings 0`   | Exit 0, no diagnostics                            |
| `npx prettier --check plugins/flow`          | Exit 0, all matched files use Prettier code style |
| External original and re-verification probes | **14 passed, 2 original expectations still fail** |

The original raw reassignment probe expects a lane-only write to update the role. It now rejects stale data. The ported test confirms the same move succeeds through `setLane` and updates both fields. The original core connector probe still uses unwrapped core rules. The ported regression verifies that the wrapped configuration reports exactly one warning. External scripts and output are in `/tmp/task19-flow-post.et3xr2`.

## Guesses

- **[draft] Lane role.** A string is a role. Missing and null both mean no role. The step's role matches its assigned lane, and a roleless or unassigned step has no role. Raw edits remain possible when the final transaction is coherent. A lane-role change with existing steps must update those steps in the same transaction. This follows the existing optional role field and the previous command's clearing behavior.
- **[draft] Diagnostic ownership.** In a wrapped rule set, affected Flow objects visible in either snapshot assign warning ownership to Flow. An object created and removed within the transaction does not count toward warning ownership. This keeps warnings on the final graph and preserves the warnings from Flow-only edits.

## Contract problems

- F05-03 remains conditional on host composition. The stock editor registration constructs its rule set with the built-in core owner. A core-only connector transaction never calls Flow's validator in that configuration. The scoped changes make the replacement wrapper work without duplicate warnings, but installing it in the stock host or changing shared owner dispatch requires a change outside `plugins/flow/src/rules/`.
- Existing scenes with stale or malformed stored roles may require a coherent repair before Flow transactions can pass validation. No migration was specified.

## Not verified

Stock host integration, UI warning presentation, and migration of existing scenes. The scoped tests exercise the shared transaction pipeline with Flow alone and with explicitly wrapped core rules.
