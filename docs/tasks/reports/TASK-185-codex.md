# TASK-185 · Refused scalar property saves

**Observed.** Submitting Highlighter as `true` and refusing that submission left the stored value `false`. Before the fix, the inspector still displayed `true`. With Part A (`55d1ee2`) it displays `false`, has no pending-text attribute, and names the field, rejected value and reason. The screenshots and logs below are in `/tmp/blanco-task185-evidence/`.

## Scalar field and reload

| Session | Observed after refusal                                                                                                                                                                                                                        | Observed on Update                                                                                                                               |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Local   | A real local session received a quota failure on its IndexedDB journal write. The field returned to false and reported “Highlighter was not changed to true. Atomic write failed”.                                                            | The independent local write failure kept the page open and offered copying or exporting work.                                                    |
| Shared  | A real shared session received an injected permanent refusal for that transaction. The field returned to false and reported “Highlighter was not changed to true. Scalar edit refused”. The isolated draft notice offered Review and Dismiss. | The board reloaded. The inspector showed false. The rejected operation setting Highlighter to true remained in the IndexedDB transaction drafts. |

**Observed.** `local-1440.png`, `shared-1440.png`, `local-390.png` and `shared-390.png` show the inspector at 1440 × 900 and 390 × 844. The shared-phone capture precedes the switch to the desktop layout used to reselect the object after reload. The temporary Playwright probes are preserved in `browser-probes.ts`.

**Observed.** On base `4b78eaa` all three new unit cases failed (`base.log`). On the fix all 24 inspector tests passed (`part-a.log`). An unchanged submitted value follows the corrected snapshot, including a subsequent same-field remote change. Newer typing or an active simulated composition survives the refusal with its pending marker. The input retains focus and DOM identity. The refusal remains through a remote change and clears on a successful edit.

**Inferred from the diff.** The existing object-and-field key scopes the message to the selected field. The read-only branch displays the scene value and the multi-selection editor uses a separate component. The inspector feature-map expectation still describes its placement. The obsolete patch expecting the refused value to remain pending was removed in Part A.

## Other fields

**Observed in temporary component probes.** These probes used controlled refusals. Only the scalar case above exercised both real storage adapters.

| Field         | Result                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------- |
| Board title   | The failed rename left the typed title in its input, marked pending, with the error visible.                        |
| Object link   | A refused removal closed the dialog, reported the error and left the original URL on the node.                      |
| Colour        | After refused Purple, Yellow was still pressed and the error appeared.                                              |
| Free endpoint | After submitting 42 for Start X, the refused edit showed its error and the input displayed the board coordinate 10. |
| Move by       | An accepted dispatch closed the offset form. Its later refusal appeared in the phone feedback.                      |
| Bound text    | After blur and refusal the field showed the board value “old” and the problem message.                              |

**Inferred from code.** Move by takes a relative offset, so there is no persisted offset input to resynchronise. For an object title, the inspector binds to session text. The binding reports a refused replacement, and the unfocused input synchronises to the scene text on correction. This conclusion is from reading the binding and the inspector; the title probe above exercised the board rename form. The colour field takes its selected swatch from the node. These paths received no product edits.

## Reload and photo queue tests

**Observed.** Part B (`09e8783`) changed tests only. All 24 focused cases passed (`part-b.log`). Direct calls to `offlineReload` showed that subsequent insertion notifications preserve a refusal, save error, generic timeout or edit warning. A timeout naming a waiting insertion continues to follow the remaining rows.

| Mutation                                       | Observed failing assertion                                                                                  |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Remove reset at apply start (`mut-start.log`)  | A new filename replaced the edit warning after an earlier named timeout.                                    |
| Remove reset in catch (`mut-catch.log`)        | A filename replaced both the refusal and the save error.                                                    |
| Remove reset in else (`mut-else.log`)          | A filename replaced the generic waiting message in the no-worker case.                                      |
| Remove timer reset (`mut-timer.log`)           | A filename replaced the generic timeout.                                                                    |
| Share sibling photo queues (`mut-sibling.log`) | When the right picker closed, the remaining scope had multiple alerts instead of only its own failed photo. |

**Observed.** The sibling test uses different asset ports and distinct failed photos. No Part B probe exposed another product bug requiring a deferred patch.

## Verification and unsuccessful runs

**Observed.** The first browser probe passed on desktop and timed out twice on phone looking for the desktop Details action (`probe.log`). Using the phone Edit action produced all four screenshots. The shared-phone post-reload probe then attempted selection before the restored desktop toolbar was ready (three passed, one failed in `probe2.log`). Waiting for the toolbar made that case pass (`probe3.log`). Neither adjustment changed the product.

**Observed.** Five of six scratch field probes passed on their first run. The Move by probe clicked before availability resolved (`field-audit.log`, `field-audit3.log`); the intervening invocation could not create Vite's cache under sandbox permissions (`field-audit2.log`). Waiting for the action to become available exercised the refusal successfully (`field-audit4.log`). The intentional base and mutation failures are recorded above.

**Not verified.** Physical phones, real IME and screen readers. Phone evidence uses Chromium viewport emulation, and composition coverage uses DOM composition events.

**Observed release gate.** The committed tree was `09e87832bb0d1cc143e5800b5f150786876f82e2`, recorded on the first line of each log. `npm run check` passed with the CI 6144 MB heap (203 test files, 1,895 tests). The default suite passed 662/662, shared passed 40/40, and offline passed 34/34. The three suites ran serially after checking port 4173, with zero retries. Logs are `check.log`, `e2e.log`, `e2e:shared.log` and `e2e:offline.log`. The subsequent commit contains this report only.

## Fix round 1

**Observed.** On `dcd9c4e`, a synchronous refusal left Highlighter at the submitted `true` while the board held `false`. A refused receipt restored the board value but left the pending-text attribute absent. Both assertions failed before the change (`fix1/base.log`). On `18bce92`, either refusal shows the board value and the error naming the rejected input. A clean field now explicitly sets `data-blanco-pending-text="false"`; newer typing and active composition still set it to `"true"`. This supersedes the original report’s observation about the absent attribute.

**Inferred from the Update barrier.** Its generic changed-field check applies only outside an explicit pending-text marker. Keeping the false marker identifies a clean scalar even when a previous input event was recorded.

**Observed.** All 27 inspector tests passed (`fix1/focused.log`). Removing the latest-submission guard showed the first refusal while the second edit was pending (`fix1/latest.log`). Removing the composition guard caused blur to submit once before composition ended (`fix1/composition.log`). Each mutation failed its dedicated test. Focused lint initially flagged six test callback style errors; it passed after correcting the callbacks.

**Observed release gate.** All four logs under `/tmp/blanco-task185-evidence/fix1/` start with the tested commit `18bce929d309246df7326cc0a51c3a6eccd37f42`. With the CI heap, `npm run check` passed all 1,898 unit tests. The default, shared and offline browser suites passed 662/662, 40/40 and 34/34 respectively. They ran serially after checking port 4173, with zero retries.
