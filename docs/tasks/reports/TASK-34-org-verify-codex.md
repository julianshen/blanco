# TASK-34 U-01 Org chart UI verification

## Verdict

**Fail.** The tested desktop drag previews the subtree and commits one reparent on release. The registered phone sheet also completed a one-transaction manager change when mounted in a temporary phone host. The delivered fixture omits that host, manager deletion offers no successor or root flow, and both pending confirmation and IME composition can apply an edit to the wrong position after selection changes.

## Done-check output

Commands ran in a copy of the working tree. For Playwright, the copy used localhost port 4185 and wrote screenshots and test results there.

| Command                                                                                                                                     | Observed result                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `npx vitest run plugins/org/src`                                                                                                            | `Test Files 3 passed (3)`, `Tests 17 passed (17)`    |
| `npm run typecheck -w @blanco/plugin-org`                                                                                                   | Exit 0, `tsc --noEmit -p tsconfig.json`              |
| `npx eslint plugins/org/src apps/demo/e2e/org-page.tsx apps/demo/e2e/org.test.ts --max-warnings 0`                                          | Exit 0                                               |
| `npx prettier --check plugins/org/src plugins/org/package.json apps/demo/e2e/org-page.tsx apps/demo/e2e/org.test.ts apps/demo/e2e/org.html` | Exit 0, `All matched files use Prettier code style!` |
| `npm run e2e -w @blanco/demo -- e2e/org.test.ts`                                                                                            | `2 passed (2.2s)`                                    |

## Invariant coverage

“Drag” and “Escape” below refer to the two tests in `apps/demo/e2e/org.test.ts`. “Panel” refers to `edits writable fields, handles cross-department confirmation, rejects cycles, and keeps collapse local` in `plugins/org/src/org-ui.test.tsx`. Temporary Chromium probes used the same fixture data and local adapter as the delivered test page.

| Invariant                                                                            | Test or evidence                                                                                                                                                                                                                                                                                                     | Can it fail?                                                                                                                                                                              |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Activation registers org shapes, rules and command; presentation registers inspector | Drag and Panel apply live rules and reparent. Drag opens the real registered desktop inspector.                                                                                                                                                                                                                      | Yes. Drag requires an available command and the corresponding inspector.                                                                                                                  |
| Presentation registers org views and paints through Konva                            | No supplied test mounts or inspects the Konva-rendered org nodes.                                                                                                                                                                                                                                                    | Removing the position view survived. The current registry implementation discards view registration.                                                                                      |
| Preview covers the whole subtree and performs zero writes                            | Drag checks both child markers, the count and an empty submission log.                                                                                                                                                                                                                                               | Yes. Preview mutant killed.                                                                                                                                                               |
| Release submits one domain command and preserves child IDs and their manager         | Drag checks the exact first submission, one sequence increment, and both named child records.                                                                                                                                                                                                                        | Yes. Duplicate release mutant killed. Existing rule test independently checks child IDs.                                                                                                  |
| Cancellation leaves no transaction                                                   | Escape checks preview disappearance and zero submissions. Temporary `pointercancel` probe passed.                                                                                                                                                                                                                    | Yes for Escape. Capture loss leaves the preview stuck.                                                                                                                                    |
| Desktop non-drag manager search, both names, explicit confirmation, one transaction  | Drag and Panel search and check both names before confirmation. Drag checks the next sequence and exact second submission.                                                                                                                                                                                           | Yes. Skipping confirmation killed. Stale source and stale manager context have no supplied test. Desktop suite also skips the assertion of an unchanged submission log before confirming. |
| Phone uses the sheet with manager search and confirmation                            | No supplied phone case. At 390 CSS px the unmodified page offers no manager controls. With `Board.Phone followSelection` added in the temporary fixture, a touch-emulated probe searched with mixed-case text, saw both names, checked zero writes before confirmation and saw exactly one reparent submit after it. | Missing sheet registration survived the supplied tests. The independent phone probe requires the sheet.                                                                                   |
| Panels edit only writable fields                                                     | Panel checks Holder → Vacant. Temporary department probe checks an exact `field.set` on `departmentId`. Title uses the address for `texts.title`. Both reparent routes submit `domain.run`; committed rule test checks managerId is command-only.                                                                    | Holder path mutant killed. No supplied title or department test.                                                                                                                          |
| Focused title survives reparent, with IME local until completion                     | No supplied test. Temporary Chromium probe kept the exact focused element and unconfirmed CJK draft when a separate submit reparented the selected position. Final title and new manager both persisted.                                                                                                             | Yes for the independent probe. A different selection during composition exposes a wrong-record write.                                                                                     |
| Cycle rejection and valid crossed manager changes                                    | Panel checks the word “cycle”. Committed rule tests `reparenting a position onto its own descendant is rejected` and `two crossed manager changes commit as one valid tree` check tree validity.                                                                                                                     | The panel's precheck removal survived via the real rule error. Crossed commands are covered at the rule layer.                                                                            |
| Collapse is view state                                                               | Panel checks report visibility before/after and that sequence stays unchanged. Source stores a per-mounted-surface set.                                                                                                                                                                                              | Yes. Ignoring collapse killed. No supplied two-surface isolation test.                                                                                                                    |
| Colour paired with a non-colour signal                                               | Source review found textual vacancy/holder and department labels, the subtree announcement, target manager name, and rule reason. Selection also sets `aria-pressed` and opens the position inspector on desktop.                                                                                                    | No supplied assertion requires these cues as a set. Canvas cues remain unverified because the registered views never paint.                                                               |
| Deletion of a manager with reports offers successor or root                          | Committed rules reject bare removal. No supplied UI case. Temporary host tried the core delete command and found only the rejected `node.remove`, with no follow-up UI. A separate atomic root-route transaction succeeded.                                                                                          | Independent probes distinguish rejection from an actual resolution flow.                                                                                                                  |

## Mutants

Only the temporary copy was mutated. Every mutant ran independently.

| Change                                         | Outcome                                                                                     |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Suppress subtree preview on move               | **Killed.** Both browser tests failed waiting for the banner.                               |
| Execute `blanco.org.reparent` twice on release | **Killed.** Drag failed its one-sequence-increment assertion.                               |
| Leave the pointer gesture active on Escape     | **Killed.** Escape failed.                                                                  |
| Bypass the cross-department confirm branch     | **Killed.** Panel failed waiting for the confirmation group.                                |
| Ignore collapsed IDs                           | **Killed.** Panel still found Platform team.                                                |
| Send Holder change to `departmentId`           | **Killed.** Panel still found the original holder on the position.                          |
| Remove the panel's cycle precheck              | **Survived.** Panel received a cycle error from the rules. The invariant is still enforced. |
| Remove sheet registration                      | **Survived.** Both supplied browser tests passed.                                           |
| Remove position view registration              | **Survived.** Both supplied browser tests passed.                                           |

## Defects

### RV34-ORG-01 — High — Manager deletion has no resolution flow

The product p14 mockup notes say, “Before deleting a manager, choose who takes the reports or move them to the root.” U-01 also requires one of those dispositions. The Org panel shows Direct teams and Change manager, with no removal action or successor picker. The existing command registration exposes only reparent.

**Reproduction.** On the org fixture, select Engineering director, who has Platform and Applications reporting to them. In a temporary host button run `editor.execute("core.node.delete", { ids: ["pos-eng"] }, "host")`. The only submitted op was `node.remove` for Engineering. The director remained and there was no resolution UI. The rule-level rejection protects the tree. In a separate probe, one transaction with domain reparent of both direct reports to `managerId: null`, followed by the director's removal, succeeded and preserved both report IDs.

**Suggested fix.** Add a manager-removal flow to the position panel and sheet. Offer a valid successor or placement at root, show the affected direct reports, and submit the resolved reassignment and deletion atomically. Use existing domain commands and validate against the current tree at submission. Test both choices, cancellation, and a failed reassignment leaving the original tree intact.

### RV34-ORG-02 — High — Confirmation can reparent the wrong position

`ChangeManager` stores the target and display labels in state, while its Confirm handler takes the source from the current `position` prop. Selecting another org position keeps the same component instance. An intervening change to the source manager also leaves the old text in the confirmation.

**Reproduction.** Select Engineering director, choose Change manager → Operations director and leave confirmation open. Click Product director on the tree, then click the still-visible Confirm move. The logged transaction is `blanco.org.reparent` with `{ positionId: "pos-pm", managerId: "pos-ops" }`. In a second probe, keep Engineering selected and submit a reparent to Product through the same session while confirmation is open. Confirmation continues to say General manager.

**Suggested fix.** Bind the pending action to source ID, expected current manager ID and target ID. Reset the flow on selection change and invalidate the confirmation if the relationship changes. Resolve display labels against the current scene and require a new confirmation for a changed action.

### RV34-ORG-03 — High — An unconfirmed title composition can write to another position

`PositionTitleInput` is unkeyed across position selections. The DOM input and its composition ref persist, while the commit closure starts addressing the newly selected position. Hard rule 7 requires input identity by object and field.

**Reproduction.** Select Engineering, dispatch `compositionstart` on Position and fill `編集中`. Select Product through the editor while composition is active. Dispatch `compositionend` on the still-mounted input. Engineering retains its old title, and Product's title becomes `編集中`. A same-position reparent during composition passed a separate identity test.

**Suggested fix.** Key the title field by position ID and text field. Keep the draft, binding and composition lifecycle attached to that identity. Test both selection changes and same-position remote updates while composing.

### RV34-ORG-04 — Medium — The supplied page has no usable phone flow

The supplied org page mounts `Board.Inspector`, which returns null on phones. The Org plugin registers a sheet panel, and the page omits the phone host that opens it.

**Reproduction.** Open `/e2e/org.html` at 390 × 844 and select Engineering director. The position is selected, with no Change manager control or sheet. Mount `Board.Phone followSelection` in a temporary copy and repeat with touch emulation. The registered sheet opens and its manager search and confirmation work.

**Suggested fix.** Mount phone chrome for the tree host and give the fixture a phone layout. Add a 390-pixel browser case that opens the sheet, searches, checks both manager names and zero submissions before confirmation, then checks one transaction and both preserved reports.

### RV34-ORG-05 — Medium — Org views never reach a Konva painter

The brief requires painting through the Konva extension point. `plugins/org/src/index.ts` registers three React views. `packages/react/src/panels.tsx` implements `registerView` as an inert success, and the Konva stage calls its core `nodePaint` without those registrations. The submitted page mounts the HTML tree directly. Dropping the position view registration leaves its browser tests green.

**Suggested fix.** Resolve the renderer contract with the coordinator and wire the registered org presentation into the supported painter path. Add a browser assertion on an org node rendered through that path, including its readable holder/vacancy cue. The HTML tree is reasonable for the parallel, accessible reporting view. Its `[draft]` treatment alone leaves the painting requirement open.

### RV34-ORG-06 — Medium — Losing pointer capture leaves a stale drag preview

**Reproduction.** Start the desktop drag from Engineering to Product and wait for the preview. Release the active pointer capture from the Engineering button, move the pointer outside the tree and release. Chromium still shows “Moving subtree”. Sending `pointercancel` before release cleared it in a separate probe. The surface handles pointer up, pointer cancel and Escape, and has no lost-capture handler.

**Suggested fix.** Clear the active gesture on `lostpointercapture` for the tracked pointer and clean it up on unmount. Make cancellation idempotent and assert no write and no preview after capture loss followed by release outside the tree.

### RV34-ORG-07 — Medium — Title edit bindings leak and failed settlements are silent

**Reproduction.** Select Engineering, then enter `技術 lead` and `技術 lead 2` in sequence. A wrapper around the real local `session.text` saw two acquisitions and zero releases. The local binding retains the created anchors until release or session close. In a separate probe, return a successful immediate TextBinding receipt whose `settled` resolves to a failure with “test write refused”. The position panel shows no alert.

**Suggested fix.** Release each short-lived binding in a finally block, or retain one binding per field and release on cleanup. Observe the receipt settlement and expose the rejection through the field's feedback. Scope late settlement feedback to the position and edit that produced it.

### RV34-ORG-08 — Low — Cross-department confirmation mislabels the current manager

**Reproduction.** With the original Engineering fixture, select Operations director from manager search. The prompt reads “Current manager: General manager (Engineering)”. The General manager belongs to Product division, while Engineering belongs to the selected director. The target department is looked up from the target manager, so the rows present inconsistent meanings.

**Suggested fix.** Look up both displayed departments from the respective manager records. If the source position's department matters for deciding whether to confirm, keep it as a separate value. Test the full manager-and-department pairs.

## Rule violations

- The renderer requirement and phone fixture coverage fail as described in RV34-ORG-04 and RV34-ORG-05. The unkeyed title identity violates hard rule 7. The binding lifetime issue is in RV34-ORG-07.
- The task's Org changes are confined to `plugins/org/src/` outside `rules/`, `plugins/org/package.json`, the new Org fixture files and its report/evidence. No Org rule or shared declaration diff was present. The package adds the permitted React declarations and the existing internal `@blanco/theme` workspace dependency for token imports. No additional external runtime dependency was introduced.
- The inspected Org UI uses ID keys and per-mount state. No module-level mutable state or impurity in `plugins/org/src/rules/` was introduced.
- Colours come from theme tokens. The tree's literal `minWidth: 200` is a layout size in component code. The design rule directs UI sizes to theme. Use a token-derived width or a responsive size based on available space.
- The supplied jsdom test combines multiple requirements under a generic name. Title, phone integration, deletion and painting have no supplied requirement-named test. Test-first chronology cannot be verified from this working tree.

## Not checked

Physical touch, real phone IME and keyboard behavior, non-Chromium engines, accessibility with assistive technology, and simultaneous shared-server clients. The same-position IME probe used synthetic composition events, and the concurrent tree case was checked through the committed rule test. Verification changes in the shared checkout are limited to this report.
