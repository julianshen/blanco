# TASK-07 — fixes after verification

## Files

- `packages/editor/src/create-editor.ts`: tool-context invalidation, unload cancellation, permission-denial preview cleanup, robust disposal, edge selection retention and command preflight.
- `packages/editor/src/registry.ts`: isolated activation failures, partial-registration rollback, complete cleanup execution and cancellation before tool deletion.
- `packages/editor/src/commands.ts`: built-in input preflight, camera-domain checks and edge selection admission.
- `packages/editor/src/cleanup.ts`: internal reverse-order cleanup executor that collects errors into AggregateError.
- `packages/editor/src/fixes.test.ts`: 16 regression/boundary tests, including a failing-before-fix case for each of EV7-01 through EV7-08.
- `docs/tasks/reports/TASK-07-fixes-codex.md`: this report.

No contracts.ts, entrypoint, dependency, configuration or other package was edited. No git staging/commit operations were run.

## Exports

No new package-entrypoint exports or public contract changes. Two internal module helpers were added:

- `runCleanups`: invokes every teardown in reverse order, flattens nested AggregateErrors, then throws one AggregateError containing all collected failures.
- `validateCoreInput`: validates built-in JSON payloads before contextual command availability, including fit viewport validity.

## Fixes

| Finding | Change                                                                                                                                                                                                                                                                                                                  | Regression evidence                                                                                                                                                                                                                                      |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EV7-01  | Tool unregistration calls the host while the outgoing definition is still registered. The host cancels it and switches to core.select; a finally block removes the definition even if cancellation throws.                                                                                                              | Counted active-tool cancel runs once, preview clears and fallback activates.                                                                                                                                                                             |
| EV7-02  | An active ToolContext.commit clears preview in finally, including PERMISSION_DENIED and failed/throwing session.submit attempts.                                                                                                                                                                                        | Viewer gesture creates a preview, attempts commit, makes zero submissions and ends with null preview.                                                                                                                                                    |
| EV7-03  | An activation exception becomes a plugin-named VALIDATION problem and failed status. Partial registrations roll back; subsequent plugins activate. Activation rollback/cleanup errors are also isolated. collectRuleSet converts its activation/cleanup exceptions to plugin-named failure Results.                     | Thrown activation leaves the next plugin active; a command registered before throwing is NOT_FOUND afterwards and core commands remain available.                                                                                                        |
| EV7-04  | Disposal marks the instance disposed before cancellation, runs tool cancellation, all plugin cleanups, session unsubscription and listener clearing despite failures, then raises one AggregateError. Repeated dispose is inert. Each registry cleanup runs both the plugin cleanup and automatic registration cleanup. | Throwing cleanup no longer skips earlier plugins or session unsubscribe. A second test throws from tool.cancel and two plugin cleanups, asserts all three errors and reverse plugin order, cleared preview, no later notifications and no session close. |
| EV7-05  | Tool contexts capture a per-editor generation. Cancellation increments it before invoking cancel; disposal also invalidates contexts. Stale setPreview/setView are inert and stale commit returns UNAVAILABLE without submitting or clearing a newer preview.                                                           | Retained contexts after dispose, pointer cancel, tool switch and unload cannot submit or restore a preview.                                                                                                                                              |
| EV7-06  | Selection admission and session-update filtering use node plus edge IDs. Group-path filtering remains node-only.                                                                                                                                                                                                        | A known edge can be selected and stays selected after an unrelated snapshot update.                                                                                                                                                                      |
| EV7-07  | Built-in payload validation happens before availability. Missing fields/non-object inputs return VALIDATION even when the command is unavailable for contextual reasons.                                                                                                                                                | Invalid fit/group inputs and non-object input for all nine built-ins return VALIDATION.                                                                                                                                                                  |
| EV7-08  | Pan/zoom/fit compute candidate cameras and validate finite offsets, GEOMETRY_MAX_MAGNITUDE and the geometry zoom range before changing camera/history. Zoom retains range clamping. Nonfinite/invalid fit viewport dimensions are rejected.                                                                             | Finite overflow, NaN viewport, nonfinite zoom inputs and out-of-domain results cannot corrupt the camera. At the coordinate boundary a refused pan leaves camera/history unchanged; min/max zoom and extreme fit are covered.                            |

Initial view arrays are also allocated separately per editor instead of reusing the static empty arrays.

## Commands

Test-first evidence: the new regression file initially ran 11 tests against the old implementation; nine failed, covering all eight findings (two numeric failure cases), and two passed as normal-path controls. Implemented the fixes, then added focused lifecycle and numerical-boundary cases.

Final scoped done-check:

```text
npx vitest run packages/editor
Test Files  4 passed (4)
Tests       28 passed (28)
(exit 0)

npm run typecheck -w @blanco/editor
> @blanco/editor@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json
(exit 0)

npx eslint packages/editor --max-warnings 0
(no output; exit 0)

npx prettier --check packages/editor
Checking formatting...
All matched files use Prettier code style!
(exit 0)
```

Formatting writes were limited to the five edited/new source files. The original 12 tests remain unchanged and pass alongside the 16 new tests.

## Guesses

- Camera operations refuse out-of-domain results with VALIDATION rather than clamping offsets. The ruling explicitly permits clamping or refusal. Refusal leaves the camera and previous-camera slot unchanged.
- setViewport's void contract is unchanged. Invalid dimensions are rejected when fit executes rather than silently replacing them with a valid viewport. No invalid camera is stored.
- During disposal, failures from session unsubscription are collected along with tool/plugin cleanup errors; listener clearing still runs. This follows the complete-teardown guarantee.
- A cancelled tool's captured context stays invalid even if that same tool is selected again. New pointer callbacks receive a new-generation context.

## Contract problems

None introduced by these fixes. The distinction in the ruling is preserved: editor plugin activation exceptions are isolated; no rules/model transaction callback behavior was changed.

The verification report's separate observation about missing custom-command view/write classification remains a future contract question. These changes preserve the existing built-in view-command classification without editing CommandDefinition.

## Not verified

- No DOM/renderer, physical input devices, real adapter persistence, keyboard/IME or host integration; this task remains the pure editor core.
- No exhaustive floating-point proof over every legal coordinate. Ordinary in/out anchor tests and clamped-limit examples pass; absolute world-coordinate rounding at very small zoom depends on screen magnitude. Domain validity and rejection paths are tested separately from precision.
- Arbitrary command/tool callback exceptions outside activation and disposal retain their existing propagation behavior. The added finally blocks still clear preview/invalidate contexts on cancellation failure.
- No new full mutation sweep. The regression suite demonstrates the eight original failures before the fixes and verifies the repaired behavior; this is implementation validation, not independent re-verification.
- No root-wide check and no changes to Antigravity's concurrent work.
