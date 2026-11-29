# TASK-38 accessibility verification

## Verdict

**Pass with fixes.** A11Y-38-01 through A11Y-38-03 pass independent checks. The changed phone and seeded Kanban controls have computed names that start with their visible label. The shipped axe scan catches both original label mismatches with no exclusions. The tested controls retain their 44 × 44 CSS px minimum at 390 × 844, and the Kanban move alternative submits the right operation by keyboard and touch. Two Kanban accessibility defects remain. A card with neither a task ID nor a usable title can now have an empty accessible name, and keyboard focus drops to the page body after confirming Move to.

WCAG 2.5.3 requires the name to contain the visible label. The requested prefix is the stronger W3C best practice. Symbolic glyphs such as the phone tool icons do not contribute to the human-language label. [W3C Understanding SC 2.5.3](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html)

## Done-check output

All checks ran in isolated copies outside the repository. The primary copy was `/tmp/blanco-task38-verify.zMCjEC`. The independent Playwright probes are in `apps/demo/e2e/task38-probe.test.ts` in that copy. The mutation runner and logs are in `/tmp/blanco-task38-mutants.xVzsps`.

| Command                                                                                                                                | Observed output                                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx vitest run packages/react/src plugins/kanban/src`                                                                                 | 10 files passed, 73 tests passed                                                                                                                      |
| `npm run typecheck -w @blanco/react -w @blanco/plugin-kanban -w @blanco/demo`                                                          | All three workspaces exited 0                                                                                                                         |
| `npx eslint packages/react/src plugins/kanban/src apps/demo/e2e/a11y.test.ts --max-warnings 0`                                         | Exit 0                                                                                                                                                |
| `npx prettier --check packages/react/src plugins/kanban/src apps/demo/e2e/a11y.test.ts apps/demo/src/start.css apps/demo/package.json` | All matched files use Prettier code style                                                                                                             |
| `npm run e2e -w @blanco/demo -- e2e/a11y.test.ts e2e/kanban.test.ts e2e/phone.test.ts e2e/start.test.ts`                               | 14 passed in 13.4s                                                                                                                                    |
| `npm run e2e -w @blanco/demo -- e2e/task38-probe.test.ts --timeout=9500` in the isolated copy                                          | 4 passed, 2 failed. The two failures are RV38-01 and RV38-02. The keyboard move committed the intended transaction before the focus assertion failed. |

## Invariant coverage

| Invariant                                                                | Test or evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Can it fail?                                                                                                                                                                                                                |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The unfiltered WCAG 2.1 AA scan covers the required demo states          | The `axe WCAG 2.1 AA across start, blank, 8 examples, inspector, dialogs, phone` case checks the start page, all eight example entries, selected Kanban inspector, blank board, export group, Clear dialog, and the phone More sheet. It scans the whole page for each state, uses WCAG tags including `wcag21a`, and accumulates every violation returned by axe. No `exclude`, `disableRules`, or rule-specific result filter is present.                                            | The exact old Kanban and phone implementations each fail with `label-content-name-mismatch`. The precise prefix must also be checked directly.                                                                              |
| Visible phone labels lead the computed accessible names                  | At 390 × 844 with touch emulation, the five toolbar buttons have exact accessible names Select, Sticky, Text, Insert and More. Text retains its exact name when More is open. The changed buttons use native content naming with decorative glyphs hidden from accessibility.                                                                                                                                                                                                          | Restoring the original attributes triggers the shipped axe failure. The direct checks compare the computed names.                                                                                                           |
| Visible Kanban labels lead the computed accessible names                 | All three seeded demo card buttons match their rendered task ID and title exactly. The independent edit to `路線 👩🏿‍🦽` updates the name correctly, and removing the task ID leaves the name equal to the nonempty title. The supplied `kanban.test.ts` also asserts exact names after drag and move.                                                                                                                                                                                     | Restoring the old card implementation triggers axe in both the example and inspector states. An added name prefix survives the axe scan. A whitespace-only title with no task ID exposes RV38-01.                           |
| Cards are keyboard-operable and the hard-rule-12 alternative still works | An independent walk Tabs to TR-46, observes its 2 px focus outline, selects it with Enter, selects another card and reselects TR-46 with Space. It activates Move to, chooses In Progress by native select type-ahead and activates Last. The captured submission is exactly one `blanco.kanban.move` for TR-46, `progress`, at `last`. `phone.test.ts` and the independent touch probe both exercise the phone sheet.                                                                 | The shipped `a11y.test.ts` survives disabling keyboard-only card activation. Removing the Move to opening action fails the supplied phone test. The independent keyboard move proves the effect and flags focus loss.       |
| Start, toolbar, board and sheet targets meet 44 × 44 at 390 × 844        | The shipped size audit checks the gallery, blank phone board and More state. The independent touch probe measures the import target and all five toolbar buttons, opens the file picker by tapping near the import target's upper edge, then measures all seeded card buttons and all visible native controls in the selected Kanban sheet with Move to open. Back, First and Last were at least 44 px in both dimensions. The supplied phone case also sizes a selected sticky sheet. | Restoring the old import CSS fails with 90 × 42 px. The shipped audit does not scan the Kanban state. Its selector and `offsetParent` filter are not a census of all possible focusable, fixed-position or custom controls. |
| Keyboard walk checks visible focus and completed effects                 | The shipped case activates a sticky and Export from the keyboard. It samples the active element for six toolbar Tab presses and presses Undo. The independent blank-board walk verifies that the edited sticky remains after Undo and the committed text is cleared.                                                                                                                                                                                                                   | Removing visible focus styling or making Undo a no-op survives the shipped walk. The brief's inspector position step is absent.                                                                                             |

## Mutants

Each code mutation started from the same temporary snapshot. The original-file comparisons used the pre-fix file contents only in that copy.

| Change                                                                      | Outcome                                                                                                                               |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Restore the original phone Sticky/Text markup                               | **Killed by the shipped axe test.** `phone-sheet-open` reports `label-content-name-mismatch` on `button[aria-label="Text"]`.          |
| Restore the original Kanban board surface and card view                     | **Killed by the shipped axe test.** TR-41, TR-43 and TR-46 are reported in both `example:Kanban task board` and `inspector-selected`. |
| Restore the old gallery input CSS                                           | **Killed by the shipped size audit.** It reports `Import file` at 90 × 42 px.                                                         |
| Suppress the card button's keyboard click while retaining pointer selection | **Survived the full `a11y.test.ts`.** The Kanban steps use a pointer click.                                                           |
| Make the Kanban Move to trigger cancel instead of open                      | **Killed by the shipped phone test.** The Column combobox never appears.                                                              |
| Suppress focus outlines and focus shadows with a CSS override               | **Survived the shipped keyboard walk.** Its Tab checks look at the active tag.                                                        |
| Return early for the desktop Undo action                                    | **Survived the shipped keyboard walk.** It checks no document state after pressing Undo.                                              |
| Override the fixed TR-41 name with `Open TR-41 Offline route map`           | **Survived the shipped axe test.** The name contains the label but does not start with it.                                            |

## Defects

### RV38-01 — Medium — A card can lose its accessible name when both label fields are blank

**Reproduction.** Open the Kanban example and select TR-46. Clear `props.taskId` through the test hook with `core.field.set` and set the Title field to three spaces. Wait for the title to settle. The button remains focusable and pressed, but Chromium's accessibility snapshot reports an unnamed button. Restoring both original Kanban presentation files in the isolated copy gives the same edited card the computed name “Mobile Maps” from its metadata. Moving metadata out of the button removed this incidental name for the blank-label case.

**Suggested fix.** When the trimmed task ID and title are both empty, render an explicit visible fallback such as “Untitled card” inside the button. Assert the same accessible name after editing to whitespace and after reopening a legacy record.

### RV38-02 — Medium — Focus falls to the page body after a keyboard Kanban move

**Reproduction.** Open `/e2e/kanban.html?surface=dom`. Tab to TR-46 and press Enter. Tab to Move to, press Enter, Tab to Column and type `i` to choose In Progress. Tab twice to Last and press Enter. The desired card moves and exactly one domain operation is sent. The confirmation closes and `document.activeElement.tagName` becomes `BODY`. The same focus loss reproduces with the pre-fix Kanban presentation files.

**Suggested fix.** Restore focus to the persistent Move to trigger when confirming or closing the controls, or deliberately focus the moved card in its destination. Assert the focus target and subsequent Tab navigation.

### RV38-03 — Medium — The shipped keyboard walk does not verify several required outcomes

**Reproduction.** Read the keyboard case in `a11y.test.ts`. It focuses selected elements directly, samples six Tabs, never opens an inspector to move the sticky, and asserts no settled state after Undo. Suppressing the focus ring or removing Undo execution leaves the case green. The tested blank host does not mount the inspector.

**Suggested fix.** Use a demo state that mounts the inspector. Traverse the toolbar from the actual tab order and verify a visible focus cue, sticky placement through position fields, undo settlement, and focus after the controls close. Add a keyboard-only Kanban assertion and a direct visible-label prefix assertion alongside axe.

## Rule violations

No shared type declarations or rules packages changed in the reviewed diff. The axe dev dependency is the one explicitly authorized by the TASK-38 brief. The reviewed fixes add no mutable global state, platform dependencies to pure rules, or index-derived record IDs. The phone and Kanban source changes are the cross-package follow-up named in the verification request. No production or test files were written in the shared checkout during verification.

## Not checked

Screen readers, speech control, hardware touch, physical IME, system large fonts, other browsers, and target sizes in every example and dialog state. Browser verification used Chromium and 390 × 844 touch emulation. This report does not establish WCAG conformance beyond the tested states and invariants.

## Re-verification

**Fail.** RV38-01 passes. RV38-02 passes for a single desktop editor and the original card, but the new focus lookup fails in embedded and phone views and on a valid quoted ID. RV38-03 is partially fixed. The shipped tests now catch absent focus styling and a no-op Undo, but the required inspector placement is still absent and the suite accepts an Undo that deletes the sticky instead of reverting its text.

### Done-check output

The current tree was copied to `/tmp/blanco-task38-reverify.VIDxGU`; the independent browser probes and fixture variations live there. The mutations ran in `/tmp/blanco-task38-remutants.jCIG01`. Repository writes were limited to this report's appended section.

| Command                                                                                                                                | Observed output                                                            |
| -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `npx vitest run packages/react/src plugins/kanban/src`                                                                                 | 10 files passed, 73 tests passed                                           |
| `npm run typecheck -w @blanco/react -w @blanco/plugin-kanban -w @blanco/demo`                                                          | All three workspaces exited 0                                              |
| `npx eslint packages/react/src plugins/kanban/src apps/demo/e2e/a11y.test.ts --max-warnings 0`                                         | Exit 0                                                                     |
| `npx prettier --check packages/react/src plugins/kanban/src apps/demo/e2e/a11y.test.ts apps/demo/src/start.css apps/demo/package.json` | All matched files use Prettier code style                                  |
| `npm run e2e -w @blanco/demo -- e2e/a11y.test.ts e2e/kanban.test.ts e2e/phone.test.ts e2e/start.test.ts`                               | 16 passed in 12.9s                                                         |
| `npm run e2e -w @blanco/demo -- e2e/task38-probe.test.ts --timeout=10500`                                                              | 6 passed and 3 failed in 7.3s. The failures are RV38-04 and RV38-05 below. |

### Original findings

| Finding                               | Result and evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RV38-01 — Empty card name             | **Fixed.** Replayed the original Unicode-to-whitespace edit, clearing the task ID separately. Both the visible title and the computed accessible name become “Untitled card”. The name survives a reload. Removing the visible fallback kills the shipped regression.                                                                                                                                                                                                                                                                          |
| RV38-02 — Focus after a keyboard move | **Partially fixed.** The original Tab/Enter/Space and native Column type-ahead sequence moves TR-46 to In Progress with one exact `blanco.kanban.move`. The moved button is focused after the animation frame and a subsequent Tab continues through the board. There is still a brief `BODY` focus interval after the submit button is removed. The shipped Cancel case returns focus to its trigger. Dual-mount, phone and quoted-ID focus probes fail.                                                                                      |
| RV38-03 — Keyboard walk coverage      | **Partially fixed.** The walk uses real Tab and Shift+Tab. Removing the ring or making Undo a no-op now fails. An independent replay confirmed the actual Undo retains the sticky and clears its text. The shipped assertion coalesces a missing node to an empty string. It still omits the inspector position step and does not assert the full toolbar path. The axe scan remains unfiltered and catches both original label regressions. Exact label prefixes were reconfirmed directly on the three seeded cards and five phone controls. |
| 390 × 844 targets                     | **Reconfirmed.** The import target opens the picker near its upper edge. The phone tools, seeded Kanban card buttons, and selected Kanban sheet controls including the new Cancel button all measured at least 44 × 44 CSS px in touch emulation.                                                                                                                                                                                                                                                                                              |

### Mutants

Each mutation was applied independently in the second isolated checkout.

| Change                                                         | Shipped test result                                                                                                       |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Remove the blank-card fallback from the card button            | **Killed.** The computed name is empty instead of “Untitled card”.                                                        |
| Focus the trigger instead of the moved card after confirmation | **Killed.** The moved-card focus assertion fails.                                                                         |
| Drop the focus restore from Cancel                             | **Killed.** The trigger is inactive after cancellation.                                                                   |
| Suppress focus outlines and shadows in the demo                | **Killed.** The keyboard walk fails its focus-ring check.                                                                 |
| Return early on Undo                                           | **Killed.** The committed body remains “Keyboard sticky”.                                                                 |
| Replace Undo with deletion of the sticky                       | **Survived.** No node satisfies the optional-chain assertion for empty text.                                              |
| Add the name prefix `Open ` to the fixed TR-41 button          | **Survived.** The axe scan checks the label as part of the name. The direct exact-name assertion distinguishes this case. |
| Restore the original phone markup                              | **Killed.** Axe reports the Text button in `phone-sheet-open`.                                                            |
| Restore the original Kanban surface and card view              | **Killed.** Axe reports all three seeded cards in both Kanban states.                                                     |

### Remaining defects

#### RV38-04 — Medium — Move to can send focus to another editor or behind the phone sheet

**Reproduction.** In the temporary Kanban fixture, render two BoardProviders for the same session. In the second editor move TR-46 to In Progress. Both views reflect the single successful operation, and focus lands on the card in the first editor because the new lookup searches the whole document. Separately, open TR-46 in the 390 × 844 phone sheet and activate Last with the keyboard. The sheet remains visible, but focus moves to the board button outside the dialog.

**Suggested fix.** Keep a focus target scoped to the initiating editor. Restore the Move to trigger while the sheet is open and use the card in the same view on desktop. Focus a persistent fallback before the commit button unmounts to avoid the brief jump to `BODY`.

#### RV38-05 — Medium — A valid quoted card ID makes the focus callback throw

**Reproduction.** Seed the ordinary Kanban fixture with ID `TR-"46` for Walking time; placement and selection accept that ID. Move it through the inspector. The card moves, then the animation frame throws `SyntaxError` from `document.querySelector` because the raw ID is interpolated into the selector. The fallback never executes.

**Suggested fix.** Resolve the button through a view-scoped reference keyed by the exact record ID, or compare dataset values without interpolating raw IDs into selectors. Exercise a quoted imported ID and a repeated mount in Chromium.

#### RV38-03 — Medium — Inspector placement and exact Undo are still missing from the keyboard regression

The position step is still absent because the walk opens the blank host without an Inspector. The Undo mutation that deletes the sticky passes the walk. A separate check should read the original stable sticky ID, assert it remains present, and compare the cleared body only after Undo settles. Use a fixture with Canvas and Inspector to verify a keyboard position edit and resulting scene change. A permanent direct accessible-name prefix assertion would cover the surviving prefix mutant.

### Scope and limits

No shared declarations, rule-package dependencies, or production files were edited during re-verification. “Untitled card” is a readable fallback for an otherwise unnamed control, and neither source nor spec prescribes a different string. Real-device screen readers, physical touch and system large fonts remain unverified.

## Re-verification 2

**Pass with fixes.** The original cross-editor, phone-sheet and quoted-ID focus failures are fixed, and the revised Undo assertion compares the exact canonical scene. Using TR-46 as the inspector placement exercise is appropriate for this demo. The shipped move case proves a column change, while choosing the column with `selectOption` and checking focus alone leave gaps in keyboard and exact placement coverage. A separate timing probe reproduced a desktop focus steal after the user had already tabbed away.

### Done-check output

All commands ran in `/tmp/blanco-task38-reverify2.HNQUda`; source mutations ran in `/tmp/blanco-task38-remutants2.nACLXw`. The independent fixture extensions and probes exist only in the temporary copies.

| Command                                                                                                                                | Observed output                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `npx vitest run packages/react/src plugins/kanban/src`                                                                                 | 10 files passed, 74 tests passed                                                     |
| `npm run typecheck -w @blanco/react -w @blanco/plugin-kanban -w @blanco/demo`                                                          | All three workspaces exited 0                                                        |
| `npx eslint packages/react/src plugins/kanban/src apps/demo/e2e/a11y.test.ts --max-warnings 0`                                         | Exit 0                                                                               |
| `npx prettier --check packages/react/src plugins/kanban/src apps/demo/e2e/a11y.test.ts apps/demo/src/start.css apps/demo/package.json` | All matched files use Prettier code style                                            |
| `npm run e2e -w @blanco/demo -- e2e/a11y.test.ts e2e/kanban.test.ts e2e/phone.test.ts e2e/start.test.ts e2e/task38-probe.test.ts`      | 26 passed in 17.8s, including all 17 shipped cases and 9 original independent probes |
| Independent first-editor and post-animation-frame phone assertions                                                                     | 2 passed                                                                             |
| Independent durable Undo and deferred-focus probes                                                                                     | Exact Undo passed. The deferred-focus case failed with RV38-06.                      |

### Original findings

| Finding                            | Result and evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RV38-03 — Inspector placement      | **Partial test coverage.** The separate Kanban a11y case Tabs to TR-46 and through the inspector, uses Enter on Last, and asserts focus on the moved card in In Progress. That demonstrates real placement in the intended column, and Kanban is the demo host that mounts an inspector. The destination combobox uses Playwright `selectOption`, and changing Last to First survives the shipped keyboard test. The independent all-keyboard replay chose In Progress by typing `i` in the focused native combobox and checked exactly one `blanco.kanban.move` with card TR-46, column `progress`, and position `last`. It kills that mutant. |
| RV38-03 — Exact Undo               | **Fixed.** The revised case commits “First”, captures the scene, edits the same sticky to “Keyboard sticky”, and compares `canonicalJson(snapshot)` to the full captured scene after Undo. Both the no-op and delete-on-Undo mutants fail. The independent replay typed both strings and also waited for “Saved locally” before the snapshot and after Undo.                                                                                                                                                                                                                                                                                    |
| RV38-04 — Embedded and phone focus | **Original reproductions fixed.** Moving the same card in either of two BoardProviders focuses the moved card in the initiating editor. In the 390 × 844 touch-emulated phone sheet, confirming Last leaves the open sheet's Move to trigger focused after two animation frames. The original desktop move still issues exactly one operation. The new deferred-focus race is described below.                                                                                                                                                                                                                                                  |
| RV38-05 — Quoted card ID           | **Fixed.** The real local-adapter fixture places and focuses the card with ID `TR-"46` and emits no page error. Reintroducing selector interpolation kills the independent quoted-ID case.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Earlier checks                     | The unnamed-card fallback still survives reload. The original computed-name and phone target-size probes, including the new Cancel control, all passed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

### Mutants

| Change                                                          | Result                                                                                                                                                       |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Replace editor-keyed focus maps with one shared map             | The second-editor-only probe **survived** because the shared map could resolve that editor's button. The first-editor replay **killed** it.                  |
| Run desktop card focus on the phone after focusing the trigger  | The shipped phone focus assertion **survived** by observing the immediate trigger focus. The independent assertion after two animation frames **killed** it. |
| Reintroduce raw CSS selector interpolation for a quoted card ID | **Killed** by the independent Chromium probe with a page `SyntaxError`.                                                                                      |
| Make Undo a no-op                                               | **Killed** by the shipped canonical scene equality.                                                                                                          |
| Replace Undo with sticky deletion                               | **Killed** by the shipped canonical scene equality.                                                                                                          |
| Suppress visible focus outlines and shadows                     | **Killed** by the shipped keyboard walk.                                                                                                                     |
| Submit First when the keyboard activates Last                   | **Survived** the shipped move case. The independent exact-operation check **killed** it.                                                                     |

### Remaining defects

#### RV38-03 — Medium — The inspector regression stops short of an exact keyboard placement

The substitution of a Kanban card for a sticky covers the intended inspector path. Switch the column using the keyboard in the permanent test and verify TR-46 at the requested end of its destination, or compare the exact committed operation as the independent test does. For the phone regression, verify focus after the pending frame so the temporary trigger focus cannot mask a delayed jump to the board.

#### RV38-06 — Medium — Deferred desktop focus can override a newer keyboard action

**Reproduction.** In the temporary fixture, defer just the Move to animation-frame callback. Commit Last in the desktop inspector. Focus first returns to Move to. Press Shift+Tab, which focuses the checklist checkbox. Let the deferred callback run. Focus jumps back to the moved card. This probe controls the frame ordering while using actual browser keyboard input for navigation.

**Suggested fix.** Run the deferred handoff only if the initiating trigger still owns focus in the same live editor. Cancel or ignore the handoff after subsequent navigation or unmount.

### Rule violations and limits

The editor-keyed registry successfully isolates the two tested editors. It is still a module-level mutable `WeakMap` in `focus-targets.ts`, which conflicts with the explicit wording of hard rule 3. Use a view-owned focus registry or keep restoration local to the inspector. No shared declarations or dependencies changed in this follow-up. Only this report was written in the shared checkout. Physical device and assistive technology tests remain unverified.

## Re-verification 3

**Fail for Fixes 5.** The module-level `WeakMap` is gone, the ordinary two-`BoardProvider` layout isolates focus in both directions, and the original RV38-02, RV38-04 and RV38-06 browser reproductions pass. Four counterexamples remain in the new registration lifecycle and in the bridge between explicit editors and ambient providers.

### Done-check output

I tested a temporary snapshot of the main checkout, based on `9f98471` with the relevant React, Kanban, demo and Konva working files copied into it. The demo server ran on free port 4178 because 4173 was in use. The prior two-view and quoted-ID fixture extensions and the new deferred-frame probe were applied only in the copy.

| Check                                                                                          | Observed result                                                                                                                                          |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx vitest run packages/react/src plugins/kanban/src`                                         | 10 files, 76 tests passed.                                                                                                                               |
| `npm run typecheck -w @blanco/react -w @blanco/plugin-kanban -w @blanco/demo`                  | Exit 0 in all three workspaces.                                                                                                                          |
| `npx eslint packages/react/src plugins/kanban/src apps/demo/e2e/a11y.test.ts --max-warnings 0` | Exit 0, no warnings.                                                                                                                                     |
| `npx prettier --check packages/react/src plugins/kanban/src apps/demo/e2e/a11y.test.ts`        | All matched files passed.                                                                                                                                |
| Demo Playwright suite for accessibility, Kanban, phone and start, plus the independent probes  | 28 passed in 18.8 s, including 17 shipped and 11 supplementary browser cases.                                                                            |
| Separate registry probes                                                                       | Normal isolation and double cleanup passed. Four lifecycle or routing cases failed. A separate real React ref detach reproduced the card-retention case. |

### Invariant coverage

| Invariant                                 | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Hard rule 3, instance-local state         | **Pass.** The Kanban map is allocated by the view factory, and the fallback set is created within `BoardProvider`'s instance factory. The module-level React contexts hold no shared target map.                                                                                                                                                                                                                                                             |
| RV38-02, desktop keyboard move and Cancel | **Pass.** The original Tab/Enter/Space replay used native type-ahead to select In Progress, activated Last, and asserted exactly one `blanco.kanban.move` with `position: { at: "last" }`. Focus followed TR-46 and Tab continued through the board. The shipped Cancel case returned focus to Move to.                                                                                                                                                      |
| RV38-04, two board views and phone sheet  | **Pass on the original paths.** With one session mounted in two separate BoardProviders, a move started from either view focused that view's button. A separate direct probe registered the same ID in both providers and confirmed that neither lookup dispatched into the other. On the 390 × 844 phone, focus stayed on Move to after two animation frames. An explicitly supplied editor under a different provider breaks isolation as described below. |
| RV38-06, newer focus wins                 | **Pass.** The original case now restores focus in the layout effect when possible. The browser probe forced the fallback, held the actual queued frame, used real Shift+Tab to reach the checklist checkbox, then delivered the frame. Focus stayed on the checkbox.                                                                                                                                                                                         |
| Hard rule 4, registration cleanup         | **Partial.** The provider returns a cleanup and its ordinary double invocation is harmless. Re-registering the same function between calls breaks idempotency. Provider disposal leaves escaped handles live, and the Kanban ref detach can retain the removed element.                                                                                                                                                                                      |

### Mutants

All six mutants were killed by assertions in a separate disposable copy.

| Change                                               | Killing test                                                         |
| ---------------------------------------------------- | -------------------------------------------------------------------- |
| Share the BoardProvider target set between instances | Independent direct two-provider test focused the wrong button.       |
| Make the returned provider cleanup a no-op           | Independent direct test still found the target after cleanup.        |
| Share one card map across Kanban views               | Shipped two-surface test focused the other surface.                  |
| Remove the newer-focus guard                         | Shipped RV38-06 test moved focus from the checkbox back to the card. |
| Enable the desktop focus handoff in the phone sheet  | Shipped RV38-04/05 test moved focus from the trigger to the card.    |
| Disable provider focus dispatch                      | Independent direct test failed to focus its own registered target.   |

### Defects

#### RV38-07 — Medium — A stale cleanup deletes a newer registration

Register callback `f`, call its cleanup, register `f` again, then call the old cleanup a second time. `focusTarget(id)` returns false instead of reaching the new registration. The set uses callback identity as registration identity. Give each registration its own token or wrapper and make its cleanup remove only that registration. [BoardProvider registration](../../../packages/react/src/board-provider.tsx)

#### RV38-08 — Medium — A disposed provider can still dispatch through a retained handle

Capture the new context, register a spy, unmount the provider, and call the captured `focusTarget`. It returns true and invokes the spy. The provider teardown leaves the target set intact. Clear the set during disposal and make registration and dispatch inert on that disposed instance. [BoardProvider disposal](../../../packages/react/src/board-provider.tsx)

#### RV38-09 — Medium — A card ref detach leaves a strong reference to the old element

The Kanban registry's null-ref branch deletes only if the previous button is already disconnected. In an actual React unmount, the ref receives null while its button is still connected. After removal, reattaching the same DOM node outside the view made `focus("card")` focus it again, proving the registry had retained it. Elements removed through deletion or filtering can stay in the map for the view's lifetime. Return a cleanup from card registration and remove the specific element even if it is still connected, without deleting a replacement for the same ID. This also makes the card registration satisfy hard rule 4 directly. [Kanban registry](../../../plugins/kanban/src/focus-targets.ts) · [Card ref](../../../plugins/kanban/src/board-surface.tsx)

#### RV38-10 — Medium — The ambient context bridge does not match the supplied editor

Mount a `KanbanBoardSurface` with editor A inside a BoardProvider that owns editor B, representing an embedded surface with its own explicitly passed editor. It registers A's card buttons in B's lookup. Calling B's `focusTarget("card")` returns true and focuses A's button. The inspector also takes the ambient target lookup without checking which editor owns it. Match the explicit editor to the provider before registering or resolving there. Use the separate Kanban focus provider or explicit wiring for externally supplied editors. [Surface registration](../../../plugins/kanban/src/board-surface.tsx) · [Inspector resolution](../../../plugins/kanban/src/inspector.tsx)

### Public API

Keep `useOptionalBoardContext` and `BoardContextValue` internal. A cross-package focus hook is reasonable because Kanban's standalone UI and provider-hosted UI need different wiring. Export a narrow hook for the two focus operations, scoped to a matching editor and returning no port outside its provider. That exposes the behavior Kanban needs while keeping the shape and panel stores, phone interaction internals and problem callback out of the public API. [React export](../../../packages/react/src/index.ts) · [Board context](../../../packages/react/src/board-provider.tsx)

Only this report was written in the checkout. The tests cover Chromium and jsdom, with the phone sheet tested at 390 × 844 under touch emulation.
