# TASK-34 U-07 Rack UI verification

## Verdict

**Fail.** The U-07 utilization, conflicting mount, slot tap and rack-drag acceptance checks pass, including an independent pair of claims on the final 2U. PaintPort registration and the shared text, field, unmount and slot-gesture hooks are present and exercised. The rack mount form can silently retarget a deleted selection. Photos that report ready are only staged, and annotations can overwrite one another when their timestamps match.

## Done-check output

| Command                                                                                                                                                            | Observed output                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| `npx vitest run plugins/rack/src plugins/fab/src`                                                                                                                  | 6 files passed, 50 tests passed           |
| `npm run typecheck -w @blanco/plugin-rack -w @blanco/plugin-fab -w @blanco/demo`                                                                                   | All three workspaces exited 0             |
| `npx eslint plugins/rack plugins/fab apps/demo/e2e/rack-page.tsx apps/demo/e2e/rack.test.ts apps/demo/e2e/fab-page.tsx apps/demo/e2e/fab.test.ts --max-warnings 0` | Exit 0                                    |
| `npx prettier --check plugins/rack plugins/fab apps/demo/e2e/rack* apps/demo/e2e/fab*`                                                                             | All matched files use Prettier code style |
| `npm run e2e -w @blanco/demo -- e2e/rack.test.ts e2e/fab.test.ts`                                                                                                  | 2 passed in 3.6s in the isolated copy     |

Independent probes and mutations ran in `/tmp/blanco-rack-fab.MJ88hS`. The browser fixture used the real local adapter. The temporary probe added selection, independent transaction and text-replacement controls. The supplied browser case generated the screenshot at `.claude/evidence/TASK-34-rack/rack-board.png` within that copy.

## Invariant coverage

“Panel” refers to the supplied jsdom test beginning “registers PaintPort painters, shows 45% utilization”. “Browser” refers to the supplied Playwright test beginning “U-07, PaintPort, hard rules 6 and 12”.

| Invariant                                                                 | Test or evidence                                                                                                                                                                                                                                                                          | Can it fail?                                                                                                                                    |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Register the room, rack and equipment painters, rules and inspector/sheet | Panel checks all three painter lookups and the panel ID. The browser loads the plugin through BoardProvider and uses the real sidebar. Source registers the existing rules and all three shapes.                                                                                          | Removing rack painter registration fails Panel. Empty paint and missing slot-gesture commits survive Panel.                                     |
| Render meaningful shapes and pair colours with text or shape              | The three PaintPort painters emit labelled rectangles and styles from theme tokens. Browser clicks rack geometry and asserts its inspector text. Slot preview uses both a token colour and “Drop to mount”.                                                                               | Browser's geometry hit alone does not demonstrate the actual painted labels. The independent drag probe checks the non-colour preview cue.      |
| Unique 19/42U utilization with explicit dual face                         | Panel and Browser assert 45% and the dual-face label.                                                                                                                                                                                                                                     | Dropping the badge fails Panel.                                                                                                                 |
| Conflicting claims are serialized and the loser stays Unassigned          | Panel and Browser reject U1 against a pre-existing mount. Independent browser probe adds a second contender and submits two front-face default-depth claims at U41 with height 2. The first stays at U41 and App Server stays unassigned.                                                 | The independent check tests the real winning transaction and retained record. It uses one adapter and ordered submissions.                      |
| Slot drag previews locally and sends one domain command on release        | Neither supplied test drags unassigned equipment onto a slot. Independent browser probe drags App Server to U3–U14, observes “Drop to mount” and zero submissions, then proves capture loss clears the preview and submits nothing. Repeating with release sends one `blanco.rack.mount`. | Disabling slot-drag release survives Panel. The independent release check asserts the command and count.                                        |
| Phone slot tap and add/find controls                                      | Panel invokes the sheet component directly. Independent Chromium at 390 × 844 with touch mounts App Server at U3 through the actual follow-selection sheet. Browser uses slot tap on desktop. Room search and Add equipment exist. The last-slot probe actually creates equipment.        | Ignoring the selected slot fails Panel. No supplied browser test covers the actual phone sheet or a photo.                                      |
| Plan drag preserves equipment placement                                   | Browser moves R02 and checks App Server's exact rack ID and starting U.                                                                                                                                                                                                                   | That test would catch changes to those two values. The fixture uses generic canvas placement, and there is no matching panel position control.  |
| Bound text/property edits and unmount review                              | Independent tests protect a newer Rack title against dirty IME, retain a later capacity on untouched and dirty blur, and close unmount review on an intervening edit to the equipment record or an away/back selection change.                                                            | The tests assert the final values and absence of submitted operations where appropriate. Panel only checks ordinary selection and confirmation. |
| Stable selection and identity                                             | The equipment panel resolves the exact destination rack. The rack-level equipment chooser falls back to another record, and annotation IDs use a timestamp.                                                                                                                               | Both wrong-target and same-timestamp cases reproduce below.                                                                                     |
| Writable fields only and durable photos                                   | Core field writes cover title/capacity/equipment asset ID and attachments/annotations. Mount and unmount use the domain command for command-owned placement fields. Existing rule tests run as part of the scoped suite.                                                                  | A valid real photo was staged, then the browser observed no asset relation.                                                                     |

## Mutants

Each mutant ran separately against `rack-ui.test.tsx` in the isolated copy and was reverted there.

| Change                                         | Outcome                                                             |
| ---------------------------------------------- | ------------------------------------------------------------------- |
| Omit rack painter registration                 | **Killed.** Rack painter lookup returned undefined.                 |
| Suppress the dual-face badge                   | **Killed.** Panel could not find the explicit occupancy label.      |
| Start at U4 when the user taps the U3 range    | **Killed.** Stored starting U was 4 instead of 3.                   |
| Cancel instead of opening Unmount confirmation | **Killed.** Panel could not find the confirmation group.            |
| Return an empty rack paint list                | **Survived.** The panel checks the registered function's existence. |
| Return before committing a slot drag           | **Survived.** Panel never uses the slot gesture.                    |

## Defects

### RV34-RACK-01 — High — A deleted mount selection is silently replaced

**Reproduction.** On R02 choose Core Switch in the Equipment selector. Tap the U32–U42 range. Remove `eq-switch` through a separate committed transaction, then click Mount equipment. One domain operation mounts `eq-server` (App Server) on R02 at U32 for 2U. The form falls back from the explicit `equipId` to the first unassigned item.

**Suggested fix.** Distinguish an untouched initial default from an explicit selection. Resolve the captured equipment ID again before submitting and require the user to choose again when it has disappeared.

### RV34-RACK-02 — High — Photo reports ready without committing its bytes

**Reproduction.** Attach a real 2 × 2 PNG to R02. The inspector lists the staged digest as “ready”. The node has a `props.photos[id]` entry, an empty `assetIds` array and an empty `scene.assets` array. The local adapter includes staged bytes in a write group when an `asset.attach` op is present. This UI only writes the photo property, so the committed scene cannot provide the bytes on reopen.

**Suggested fix.** Commit the asset attach, node asset relation and photo metadata together using the existing asset write path. Observe settlement before showing success and test reopening the board.

### RV34-RACK-03 — Medium — A second annotation can overwrite the first

**Reproduction.** Freeze `Date.now()` at 12345 and submit rack notes “First” and “Second”. The only record is `annotations["ann-12345"]` containing “Second”.

**Suggested fix.** Allocate a stable unique ID for each new annotation using the host's ID mechanism and assert that both records survive equal timestamps.

### RV34-RACK-04 — Medium — The floor-plan drag has no non-drag alternative

**Reproduction.** Drag R02 on the canvas and observe its plan pose move. Select R02 using the room's rack list or canvas. The custom inspector can change capacity and mounts but exposes no plan position control. Mounting a unit is a separate action. The supplied browser case uses the generic demo `node.place` drag, because the rack domain command covers mounting.

**Suggested fix.** Provide equivalent plan position controls that preserve the rack ID and all equipment slots. Cover them in the sheet. Keep equipment mounting on `rack.mount` and settle the brief's domain-command requirement for simple rack plan placement.

### RV34-RACK-05 — Medium — The free-slot scan scales with the declared rack capacity

**Reproduction by inspection.** The Capacity field and shape accept any positive safe integer. `availableContiguousSlots` walks each U through that value synchronously on render, and expands occupied ranges into a set of individual U values. A valid capacity such as 1,000,000,000 would require one billion iterations even on an empty rack. I did not deliberately freeze the test browser.

**Suggested fix.** Compute free ranges by merging occupied intervals and subtracting them from the capacity range. Use interval overlap for the dual-face badge as well.

## Rule violations

The inspected UI diff is in the plugin presentation directory, its permitted React/theme package metadata and the fixture; no rack rule or shared declaration changes were attributable to it. No module-level mutable interaction state or pure-package platform import was introduced. Asset IDs and rack/equipment identities come from stable records, except for the timestamp annotation collision and chooser substitution described above. Control styles use the theme's touch-target token. The implementer's report names no new `[draft]` policy. The plan placement affordance remains incomplete under hard rule 12.

## Not checked

Physical camera and IME, actual upload retry, multi-client simultaneous slot claims, persisted photo reopen and assistive technology. Photo persistence failed the earlier scene-attachment check. Final-slot submissions were through the same local authority.
