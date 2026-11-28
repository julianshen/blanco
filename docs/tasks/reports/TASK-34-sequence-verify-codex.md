# TASK-34 U-06 Sequence UI verification

## Verdict

**Fail.** The supplied tests pass, and Sequence registers and paints its node types through PaintPort. Participant placement survives normal drag and the TASK-36 stale-pose and lost-capture probes. The editor can still overwrite a newer text value during composition, reuse stale branch confirmation, and leave a branch without review. Canvas arrow endpoints and vertical message positions can disagree with the records, and the shipped phone fixture has no event-list sheet.

## Done-check output

I ran the scoped checks in a temporary checkout with the TASK-35 fixes and TASK-36 present. The full browser run wrote screenshots and test output there. All Sequence mutations and independent probes also ran there.

| Command                                                                                                           | Observed output                                                                    |
| ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `npx vitest run plugins/sequence/src`                                                                             | 3 files passed, 25 tests passed                                                    |
| `npm run typecheck -w @blanco/plugin-sequence`                                                                    | Exit 0                                                                             |
| `npx eslint plugins/sequence/src apps/demo/e2e/sequence-page.tsx apps/demo/e2e/sequence.test.ts --max-warnings 0` | Exit 0                                                                             |
| `npx prettier --check plugins/sequence apps/demo/e2e/sequence*`                                                   | All matched files use Prettier code style                                          |
| `npm run e2e -w @blanco/demo`                                                                                     | 54 passed on the final full demo run, including the supplied Sequence browser test |

The independent Chromium checks returned 7 passes and 11 failing assertions across 18 probes. Similar failures are grouped below.

## Invariant coverage

“Panel” refers to the single jsdom case `registers PaintPort painters, edits call details, shows branch-exit impact, and rejects return before call`. “Browser” refers to the supplied `U-06, PaintPort, hard rules 6 and 12: renders via Board.Canvas, preserves calls on lifeline drag, guards branch exit` case.

| Invariant                                                                                                        | Test or evidence                                                                                                                                                                                                               | Can it fail?                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Activation registers shape definitions, rules, reorder command and painter; presentation registers the inspector | Panel asserts painter lookup for participant, event and fragment. Browser mounts the real registered sidebar.                                                                                                                  | Removing event registration killed Panel. There is no supplied test of the registered phone sheet.                                                                                |
| PaintPort renders the visible timeline and non-colour semantics                                                  | Browser checks canvas existence, a canvas hit and inspector text. Source pairs event labels and arrow directions with return dashes.                                                                                           | An empty event painter survived Browser because hit testing still used the geometry. No assertion checks arrows, visible labels, or asynchronous versus synchronous presentation. |
| Participant drag changes placement only, with one commit on release                                              | Browser checks DB moved left and that POST still has App and API IDs. Independent probes observed zero writes before release, exactly one release write retaining an intervening pose update, and zero writes on capture loss. | The supplied test checks only the POST endpoint fields. Independent probes make stale-pose and cancellation behaviour observable.                                                 |
| Every drag has a non-drag alternative                                                                            | Panel and Browser exercise event Move up and fragment selection. Independent inspection of the DB panel found no participant X or horizontal move control.                                                                     | Event controls are covered in part. The participant alternative is missing.                                                                                                       |
| Vertical drag uses domain event ordering; non-drag order matches the diagram                                     | No supplied vertical drag case. Independent root-message drag submitted only a pose change. A separate Move up changed list order without changing message Y.                                                                  | Both independent probes failed their order assertions.                                                                                                                            |
| Source, target and name edit the correct writable fields                                                         | Browser reads endpoints. Panel checks that a plain selection switch shows the other label. Independent Source edit updated the correct record, with no change in the canvas bitmap.                                            | Source-to-target write mutant survived supplied tests. No supplied edit-driven arrow assertion.                                                                                   |
| Linked return cannot precede its call                                                                            | Panel and Browser hit the real reorder command and authority rejection.                                                                                                                                                        | Swapping the direction of the before reorder killed Panel.                                                                                                                        |
| Branch exit shows impact and binds confirmation to the reviewed object and revision                              | Panel and Browser exercise the Fragment select's review and commit. Independent probes checked arrow controls, intervening revisions, selection changes, and disappearing destinations.                                        | Skipping the review or retaining the old parent killed Panel. Removing the confirmation ID guard survived.                                                                        |
| Hard rule 7 and TASK-36 input failures                                                                           | Independent Chromium probes preserved untouched blur, and switching to another event discarded the old composition. Same-event concurrent edits and binding lifecycle failed.                                                  | Removing the key survived Panel's plain selection change. The independent IME probes exercise the actual composition lifecycle.                                                   |
| Phone list supports add, move and fragment selection                                                             | Panel invokes a component directly with `surface="sheet"`; it does not load phone chrome. Temporary real phone host showed controls after selecting an event, while the delivered phone page did not.                          | No supplied browser test exercises the real sheet.                                                                                                                                |
| Create twice does not reuse identity                                                                             | Independent fixed-clock test used Add event twice and found two different IDs.                                                                                                                                                 | Positive check passed. Add-event mutation killed Panel on node count.                                                                                                             |
| Branch results and export retain order and direction                                                             | Seed contains 201 and 200 and two branch labels. Independent public SVG export returned placeholders for all eight Sequence nodes and omitted event labels and direction markers.                                              | Browser never invokes SVG export.                                                                                                                                                 |

## Mutants

Mutants ran independently and were reverted in the temporary checkout.

| Change                                                         | Outcome                                                                      |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Remove the event painter registration                          | **Killed.** Panel could no longer look up its painter.                       |
| Make Move up request placement after the preceding event       | **Killed.** Panel did not see the expected linked-return rejection.          |
| Skip branch-exit review on fragment selection                  | **Killed.** The confirmation group was absent.                               |
| Confirm to the current fragment instead of the reviewed target | **Killed.** Panel expected the event to leave its parent.                    |
| Add a participant in place of an event                         | **Killed.** Event count stayed unchanged.                                    |
| Remove the event text input key                                | **Survived.** Panel tests only an ordinary selection switch.                 |
| Make editing Source write the Target field                     | **Survived.** The supplied tests only read the endpoint values.              |
| Return an empty event paint list                               | **Survived.** Browser still hit the invisible event and read its inspector.  |
| Drop the confirmation's captured event ID check                | **Survived.** Neither supplied test changes selection with a review pending. |

## Defects

### RV34-SEQ-01 — High — Completing a same-event IME edit overwrites newer text

**Reproduction.** Select POST /favorites and start composition in Call. Enter `編輯中` without completing it. Through the same adapter, submit and settle a separate text replacement to `Remote label`. The original DOM draft correctly remains visible during composition. Dispatch composition end. The scene label becomes `編輯中`, replacing the newer value without a conflict. The handler reads fresh anchors but replaces the entire field with its stale text.

**Suggested fix.** Use `useBoundText` with the object/field key and conflict checking. Cover a newer same-event write, ordinary untouched blur, and cross-event selection with a composition in progress.

### RV34-SEQ-02 — Medium — The text input leaks bindings and ignores failed settlement

**Reproduction.** Edit the Call field twice while counting the real session bindings. The wrapper recorded two acquisitions and zero releases. For the second edit, use a text binding that returns an accepted receipt whose settlement resolves to failure with “test write refused”. No alert appears. The code handles only the immediate result.

**Suggested fix.** Reuse the TASK-36 binding lifecycle and show failed settlements for the active field. Test disposal and failure after the optimistic receipt.

### RV34-SEQ-03 — High — Branch confirmation survives a changed or abandoned review

**Reproduction.** Select 201 Created, choose Main timeline, and leave Confirm branch impact open. Select POST /favorites and then 201 Created. The old confirmation returns. In a separate attempt, keep 201 selected, open the same review and change its label through a separate committed edit. Clicking the still-active Confirm move moves 201 out of its fragment. Only the ID and parent are checked.

**Suggested fix.** Use `useBoundConfirmation` with the event and reviewed fragment or branch records. Invalidate on a selection change, even if the user later returns to that event, and surface the reason for stale review.

### RV34-SEQ-04 — High — Move up can leave a branch before any review

**Reproduction.** Select 201 Created in the seeded `frag-alt` and click Move up once. The preceding event is outside the fragment. The action immediately commits the reorder, sets the event's parent and branch to null, and never shows Confirm branch impact. The current browser test expects this unreviewed path later in its flow.

**Suggested fix.** Route fragment selection, Move up/down and any future vertical drag through the same branch-impact review when the operation leaves a branch. Bind the reviewed destination and insertion position to the single transaction. Update the browser case to assert no submission before confirmation.

### RV34-SEQ-05 — High — Canvas and the event list disagree about vertical order

**Reproduction.** Drag Look up favorite from canvas Y 175 to 90. There are zero submissions during preview. Release submits one raw `node.place` for `ev-lookup` at Y 75 with its original order `b2`, so the event list still places it after POST. In a separate run, select Look up favorite and use Move up. The event list correctly puts it before POST, with order `6` versus `b1`. The canvas still uses Y 160 for Look up favorite and Y 110 for POST.

**Suggested fix.** Convert vertical message release to a single `blanco.sequence.reorder` request. Derive diagram Y from the authoritative event order or have the domain layout update positions with the order. Use the same mapping for inspector order and export. Cover both pointer and non-drag changes.

### RV34-SEQ-06 — High — Arrows do not follow their source and target participants

**Reproduction.** Select POST /favorites and change Source from App to DB. The node now records `fromParticipantId: "p-db"`. The main canvas bitmap is identical before and after. The painter constructs arrows from the message rectangle and hardcodes leftward direction for returns. Participant endpoints and horizontal positions never affect that geometry.

**Suggested fix.** Resolve both lifelines in the diagram projection and paint each arrow from the source to the target, including after participant moves. Preserve endpoint IDs across layout operations. Test actual arrowheads and positions as well as scene properties.

### RV34-SEQ-07 — Medium — The shipped phone page offers no event-list sheet

**Reproduction.** Open `/e2e/sequence.html` in Chromium at 390 × 844 with touch emulation and tap the POST message. No Event list appears. The page mounts the desktop inspector, which is hidden at that width. Adding a phone host in the temporary fixture and selecting an event exposes Add event, Move down and Fragment in a real sheet.

**Suggested fix.** Mount phone chrome and make the event list reachable on the shipped phone path. Test opening it and adding or reordering an event with real touch emulation and exact transaction assertions.

### RV34-SEQ-08 — Medium — Participant dragging lacks a non-drag alternative

**Reproduction.** Select DB and inspect the Sequence panel. The Participant name editor and event list appear. There is no X position or horizontal move control. The custom panel takes the place of the ordinary object inspector, so the generic position fields are unavailable there.

**Suggested fix.** Add a keyboard/tap placement control or left and right controls that preserve event identities and commit one placement operation. Exercise it in the panel and phone where the participant appears.

### RV34-SEQ-09 — Medium — SVG omits the sequence diagram's labels and arrows

**Reproduction.** Export the seeded scene using the public SVG exporter with the editor's shape lookup and placeholder fallback. All eight nodes are reported as `no-exporter`. The markup contains type-name placeholders but no POST /favorites, 201 Created, 200 OK, or arrow markers.

**Suggested fix.** Share the scene-aware layout with a vector export path, or provide equivalent vector definitions. Check the arrow direction, branch labels, responses and order in the exported SVG after rearrangement.

## TASK-36 replay results

- Untouched Call blur submitted no replacement after a newer text update, and selecting another event discarded the old composition. Same-event stale completion still reproduced RV34-SEQ-01.
- Branch review failed on selection away/back and same-event update. Choosing an existing second fragment and deleting it mid-confirmation preserved the original parent and reported “Unknown fragment”. It did not substitute another destination.
- Participant drag used the latest pose, committed once on release and cancelled on lost capture. Fixed-time Add event allocated distinct IDs through the core command. Those probes did not reproduce the Architecture stale pose and ID collisions.

## Rule violations

- Scoped Sequence changes are in the UI package outside `src/rules/`, its package metadata and the three fixture files. No Sequence rule or shared declaration change is attributable to the UI assignment. React is declared as a peer and the theme dependency supplies colours and typography. No UI/platform imports were added to the pure rules.
- Call/participant/fragment inputs are keyed, but same-object conflict handling and release still violate the expected input lifecycle. The missing participant alternative and shipped phone path leave hard rule 12 incomplete.
- The implementation report lists no `[draft]` choice for geometry. The fixed-pose rendering cannot satisfy the U-06 endpoint and timeline invariants demonstrated above. The lifeline visibly extends 330 units past its participant body's reported bounds, which is also at odds with arch p10's requirement that bounds enclose visible content. I did not measure culling of that extension.
- The single generic jsdom case bundles several requirements. The supplied browser test checks hit testing and Inspector text and survives removal of all event painting.

## Not checked

Physical phone and IME behavior, assistive technologies, other browsers, real shared-room concurrency and export/reopen across clients. Intervening updates were independent writes through the local fixture adapter. No Sequence code, tests or screenshot were changed in the shared checkout.
