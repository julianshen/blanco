# TASK-184 — Reload barrier follow-ups

## Part A

On base `c178810`, both archived tests failed when reapplied by hand (`base-tests.log`). With two insertions pending, Update still named first.png after only second.png remained. The fix updates the notice from pending rows when their attributes or membership change. When the last row clears, a still-busy Update shows the existing “Saving before reload…” message. The test checks all three states. Its first green attempt incorrectly expected the alert to disappear while Update was busy (`a1.log`). With the correct final assertion, all 14 provider tests passed (`a1-final.log`). The stale-name patch was replaced by that regression test. The photo recovery contract now sits with the React SDK material and the user-facing strings are unchanged.

### Scalar refusal on real boards

Both browser probes edited a freehand object's Highlighter property from false to true, blurred the field, and used a waiting service worker in the production preview. The failure was injected at the storage or transport boundary. The inspector, session, rollback and Update ran normally.

| Observation                                    | Local board                                                                                                           | Shared board                                                                                                                                                                         |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Refusal                                        | Aborted the next local journal write. “Atomic write failed” appeared.                                                 | Returned a permanent permission rejection on the field-set WebSocket submit. “Scalar edit refused” appeared.                                                                         |
| After settlement                               | Field showed true, draft marker false, session snapshot false.                                                        | Field showed true, draft marker false, input defaultValue (from the corrected board prop) false.                                                                                     |
| Update                                         | Refused because local persistence had failed. The notice asked the user to keep the tab open and copy or export work. | Activated the waiting worker and reloaded. IndexedDB still held an isolated transaction draft for the original object containing the rejected set-to-true operation and its problem. |
| Evidence under `/tmp/blanco-task184-evidence/` | `probe.log`, `local.png`                                                                                              | `probe5.log`, `shared.png`                                                                                                                                                           |

The failed local transaction rolled back without a durable copy of that edit. Its value was still in the mounted field. The two adapters therefore present the same field discrepancy but give different recovery and reload outcomes. The owner decision on resyncing the field or retaining its blocker remains open. The original scalar patch remains in TASK-183-deferred. The browser probes were temporary and the scalar test was removed after reproduction.

## Part B

These tests document existing behavior. Each mutation was applied in isolation and restored before the gate.

| Case                        | What the test establishes                                                                                                                                                                                                           | Failing mutation logs                                 |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Photo panes                 | Only the origin shows a failed attachment. Closing it transfers the single notice to a remaining pane and Retry executes there using the original target and asset.                                                                 | `mut-origin.log`, `mut-fallback.log`, `mut-retry.log` |
| Separate photo scopes       | Removing a nested board with a different asset port leaves the outer board without that board's recovery operation.                                                                                                                 | `mut-ports.log`                                       |
| Inspector drag and reload   | The real pointer gesture commits its own displacement, preserves the typed X, and Update refuses until the pending choice is handled. Apply commits the retained X.                                                                 | `mut-drag.log`, `mut-barrier.log`                     |
| Canvas request              | Starting at 46°, requesting another quarter turn produces a rotation that changes on the degree round trip. The pending X still applies against the committed pose. Reinstating the requested-pose baseline fails the canvas case.  | `mut-canvas.log`                                      |
| Refused optimistic rotation | The controlled receipt rolls back the rotation and displays its save error. X remains 410. On Apply the conflict warning explains why the field returns to 400. Neither the refused angle nor X is written over the corrected pose. | `mut-refusal.log`, `mut-conflict.log`                 |

The focused run passed 15 unit cases and the Fab browser journey. During the shared probe, an invalid seed order key yielded an empty board, and two outline-based attempts did not open the scalar field (`probe.log`, `probe2.log`, `probe3.log`). Selecting the seeded stroke from the canvas opened the inspector (`probe4.log` and `probe5.log`). Focused lint found an unused import, a void-expression callback, an unbound fixture method and an unnecessary async callback. A first correction used a disallowed void annotation. The final corrections use a bound-independent arrow function and explicit callback bodies.

## Verification

The first gate at `7552eae` failed lint on the restored regression test: two void async callbacks and an unbound worker method. The default suite was stopped after 76 passes and its Vite server was stopped. Logs are in `first-gate/`. The test now waits for each observable notice and checks an explicit worker spy. Its 14 focused provider tests passed before the full gate restarted.

Evidence directory: `/tmp/blanco-task184-evidence/`. The committed verification tree is `11db8106a63788bf6ddda69f80841feab8c4a0dd`. Each gate log starts with that SHA. Port 4173 was checked before each serial browser suite, with zero retries.

The final check passed formatting, lint, typecheck and 1,887 tests across 203 files. The browser suites passed all 662 default, 40 shared and 34 offline cases.

Physical phones, real IME and screen readers: not verified.
