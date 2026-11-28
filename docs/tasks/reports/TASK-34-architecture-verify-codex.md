# TASK-34 U-04 Architecture UI verification

## Verdict

**Fail.** The existing suite passes, and an independent check confirmed one directed connection on desktop port-drag release. The UI can also delete a different service from the one initially reviewed, silently substitute a deleted link target, and overwrite a newer event name when an untouched field blurs. The delivered phone page has no search or connection flow. SVG drops names, event labels and direction markers.

## Done-check output

I ran these commands in a temporary copy of the working tree, with Chromium on a separate localhost port. Additional fixture instrumentation, probes, screenshot output and mutants stayed in that copy.

| Command                                                                                                                   | Observed output                                   |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `npx vitest run plugins/architecture/src`                                                                                 | `Test Files 2 passed (2)`, `Tests 26 passed (26)` |
| `npm run typecheck -w @blanco/plugin-architecture`                                                                        | `tsc --noEmit -p tsconfig.json`, exit 0           |
| `npx eslint plugins/architecture apps/demo/e2e/architecture-page.tsx apps/demo/e2e/architecture.test.ts --max-warnings 0` | Exit 0                                            |
| `npx prettier --check plugins/architecture apps/demo/e2e/architecture*`                                                   | `All matched files use Prettier code style!`      |
| `npm run e2e -w @blanco/demo -- e2e/architecture.test.ts`                                                                 | `1 passed (1.7s)`                                 |

## Invariant coverage

“Browser” is the supplied test `U-04, hard rules 6 and 12: move worker across boundaries preserving links, rename event, and connect without drag`. “Panel” is the supplied jsdom test `preserves links on boundary move and icon change, connects endpoints without drag, and lists dependencies on delete`.

| Invariant                                                                        | Test or evidence                                                                                                                                                                                              | Can it fail?                                                                                                                |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Plugin activates shapes, rules and connect command; presents inspector and views | Browser executes the registered command and uses the registered desktop inspector. Panel renders the inspector directly.                                                                                      | Yes for command and desktop panel availability. Removing the Worker view or sheet passed.                                   |
| Konva paints Architecture components and directed links                          | None. The fixture mounts the HTML surface. The shared view registry discards registrations.                                                                                                                   | No supplied Canvas assertion.                                                                                               |
| Boundary authoring and member movement                                           | Browser drags an existing component between existing boundaries. No supplied action or test for drawing a boundary or moving a boundary with its children.                                                    | Changing the move's parent killed the mutant. Boundary authoring remains uncovered.                                         |
| Move preview, zero preview writes, one release transaction                       | Browser checks the preview marker, empty submit log before release and one sequence increment after release.                                                                                                  | Removing the preview killed the mutant. A newer placement can still be overwritten on release.                              |
| Worker queue and storage links retain exact bindings on move                     | Browser checks only edge count. Panel also checks counts. Existing rules tests cover structural bindings.                                                                                                     | Rebinding the queue edge to Worker `io`, within the same move transaction, survived the UI suite.                           |
| Directed port drag and compatibility                                             | No supplied port-drag test. Independent Chromium drag checked zero submissions until release, then one exact domain command and the final source/out and target/in bindings. Rules tests cover compatibility. | Independent normal-ID case passed. Removing port release survived the supplied suite. A colon ID fails.                     |
| Non-drag alternatives for both drags                                             | Panel uses Boundary and Connect endpoints and checks scene results. Browser creates a link through the desktop panel.                                                                                         | Yes. Disabling connect killed the panel test. Stale targets survive the supplied tests.                                     |
| Phone search, inspect inputs and outputs, tap source then target                 | No supplied phone test. In a temporary host using `Board.Phone followSelection`, service search and both dependency lists worked. Tapping source and target ports logged zero commands.                       | The sheet removal mutant survived. Independent tests distinguish the missing host and missing tap interaction.              |
| Writable name/icon and event fields preserve identity                            | Panel checks the same worker ID after Icon changes. Browser renames an incoming event and checks the rendered dependency. Name uses the text binding at the node's name field.                                | Wrong icon and wrong event value killed. No supplied Name, IME or concurrent event test.                                    |
| Deleting a service lists affected edges and applies chosen dispositions          | Panel checks two affected dependencies, removes the component, and inspects the surviving edge's point endpoint.                                                                                              | Forcing all edges to be removed killed the mutant. The current interaction can apply stale confirmation to another service. |
| Appearance conveys kinds, status and direction without colour alone              | Source and fixture show kind text, port names, labeled boundaries and arrows in the dependency list. The active drop/port highlight changes only colour.                                                      | No supplied non-colour cue assertion.                                                                                       |
| Reopen and SVG preserve names, direction and legible labels                      | No supplied test. Independent close/reopen on the same adapter preserved a Unicode event and both bound port IDs. Export listed all seven nodes as `no-exporter` and omitted the event and arrow markers.     | Close/reopen passed. Export failed independently.                                                                           |
| Escape and capture loss cancel cleanly                                           | No supplied cancellation test. Removing Escape cleanup survived. Independent capture-loss case left the target highlighted.                                                                                   | No supplied guard against either failure.                                                                                   |

## Mutants

Each change was tested and reverted independently in the temporary copy.

| Change                                                      | Outcome                                                                                      |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Write the original parent on boundary-drop release          | **Killed.** Browser expected the new boundary.                                               |
| Suppress the boundary drop preview                          | **Killed.** Browser never saw the preview marker.                                            |
| Force the worker icon to stay Worker                        | **Killed.** Panel expected the new icon.                                                     |
| Save a fixed event label on blur                            | **Killed.** Browser never saw the intended label.                                            |
| Ignore Create link in the desktop panel                     | **Killed.** Panel never received the new edge.                                               |
| Remove every affected dependency during component deletion  | **Killed.** Panel could not find the unbound edge.                                           |
| Disable port-drag release                                   | **Survived.** No supplied test drags a port.                                                 |
| Replace the phone sheet with an empty component             | **Survived.** The suite never opens it.                                                      |
| Drop Worker view registration                               | **Survived.** No supplied test observes the registered view.                                 |
| Leave the gesture active on Escape                          | **Survived.** No supplied cancellation test.                                                 |
| Rebind the Job queue link to Worker `io` alongside the move | **Survived.** Parent, edge count and event rename assertions all passed with a changed port. |

## Defects

### RV34-ARCH-01 — High — A stale delete confirmation deletes another service

**Reproduction.** In the supplied fixture select Image Worker and click Delete component. Leave “Affected dependencies” open. Select Job queue, which also has dependencies. The still-open Confirm delete now deletes Job queue and its default-disposition edges. The Chromium probe confirmed Job queue was removed from the scene. The unkeyed delete panel retains confirmation state across selections and builds operations using the new node.

**Suggested fix.** Bind confirmation to the original component and the reviewed set of dependencies. Reset it on selection change and require a new review if incident endpoints change. Test that switching selection or changing incident edges produces zero deletion operations from the old confirmation.

### RV34-ARCH-02 — High — Blurring an untouched event field overwrites a newer value

**Reproduction.** Select Image Worker and focus Event for link-q-wrk. Leave the field untouched. Through the adapter submit a separate `field.set` of `props.event` to `remote.event`. The dependency display updates. Blur the input and the scene reverts to `image.ready`. The uncontrolled field commits its stale value on every blur.

**Suggested fix.** Track dirtiness and the baseline value by edge ID. Synchronize untouched inputs from the scene and preserve focused identity. On a conflicting dirty edit use an explicit reconciliation path. A focus/blur cycle alone should submit zero operations.

### RV34-ARCH-03 — High — Unconfirmed Name composition can edit a different service

**Reproduction.** Select Image Worker, dispatch composition start on Name and fill `画像処理`. Select Job queue and dispatch composition end on the reused Name element. Job queue's stored name becomes `画像処理`. This violates hard rule 7's identity by object and field.

**Suggested fix.** Key Name and its binding by node ID and field. Preserve the element for same-node scene updates. Release the binding on cleanup and add tests for both same-node updates and selection switches during composition.

### RV34-ARCH-04 — High — Connect silently falls back to a different target

**Reproduction.** In Image Worker's Connect endpoints panel choose Client. Remove Client using a separate adapter submit. Click the still-enabled Create link. The recorded command connects Image Worker to Upload API, with no selection of Upload API. The panel uses the first remaining option whenever the remembered target disappears.

**Suggested fix.** Preserve explicit source/target identity throughout a pending connection. Require a new target selection after disappearance instead of treating a fallback as consent. Revalidate both ports on submit and clear the draft on a source selection switch.

### RV34-ARCH-05 — High — A boundary drag restores an obsolete pose

**Reproduction.** Start dragging Image Worker toward Application services until the drop marker appears. While the pointer is down, submit a separate `node.place` for the worker in its original boundary with `pose.x = 123`. Release over Application services. The move operation submits the snapshot captured at pointer-down and restores `pose.x = 220`.

**Suggested fix.** Resolve the latest record at release and preserve the required placement context, or cancel on a source placement change and ask the user to retry. Include a test for explicit ordering of the two placement changes.

### RV34-ARCH-06 — High — Creating a second link can overwrite the first link's identity

**Reproduction.** Freeze `Date.now()` in Chromium. Use Create link twice from Image Worker to Client, with event labels `first.created` and `second.created`. After the second action there is only `second.created`; the original new edge ID is reused and the command updates it. Both connection routes derive IDs from the endpoint IDs and the timestamp.

**Suggested fix.** Allocate a fresh ID via the host's ID allocator or the existing core connection path where applicable. Use an existing edge ID only in an explicit edit flow. Test same-timestamp creates and preserve both edge records.

### RV34-ARCH-07 — Medium — The delivered phone flow has neither service search nor tap-to-connect

**Reproduction.** Open the supplied page at 390 × 844 with Chromium touch emulation and tap Image Worker. No search or dependency sheet appears. With a responsive layout and `Board.Phone followSelection` in a temporary host, the registered sheet did show inputs, outputs and search, including a mixed-case search for Upload API. Tapping Image Worker out and Client in separately still produced zero submissions. Port buttons only handle pointer-down to begin a possible drag.

**Suggested fix.** Mount a phone host and add explicit source and target port controls with tap and keyboard activation. Keep source selection local, submit one directed domain command once a compatible target is chosen, and cover the shipped page's search and connect flow with touch emulation.

### RV34-ARCH-08 — Medium — Port hit testing truncates IDs containing a colon

**Reproduction.** In the temporary fixture change Client's node ID to `svc:client`. The rules accept the fixture. Drag from Image Worker out to Client in. No edge is added. The DOM value is `svc:client:in`; the target parser splits on every colon and reads `svc` as the node ID and `client` as the port. The same drag to the original ID produced the exact expected edge.

**Suggested fix.** Store node and port IDs in separate DOM attributes or capture them in a structured lookup. Test with delimiter-bearing and Unicode IDs.

### RV34-ARCH-09 — Medium — SVG loses Architecture names, event labels and direction

**Reproduction.** Rename the queue-to-worker event to `画像.ready` and invoke the public SVG exporter with the fixture scene, the editor's shape lookup and placeholder fallback. The exporter lists all seven architecture nodes as `no-exporter`. The output lacks “Image Worker” and `画像.ready`, and its three dependency paths have no end markers. A separate probe closed and reopened the adapter and verified the renamed event and exact port IDs survived in storage.

**Suggested fix.** Provide Architecture vector rendering and use a representation or export interface that supplies event labels and terminal arrows. The current generic exporter reads edge text labels and arrow props, and Architecture writes the event to `props.event`. Add a reopened-scene SVG test for actual names, direction markers and labels. This may need a shared exporter or committed rule contract change.

### RV34-ARCH-10 — Medium — Lost capture leaves active drop feedback

**Reproduction.** Start a worker drag to Application services, release the active pointer capture from the worker's element, move the pointer outside the surface, then release. The submission log remains empty, but the boundary retains its drop-target marker. There is no lost-capture handler. Boundary and port drop feedback on the HTML surface changes only border and fill colour.

**Suggested fix.** Cancel the matching gesture on lost capture and release all gesture resources on unmount. Add a visible non-colour cue for a drop candidate, with a separate cancellation assertion.

### RV34-ARCH-11 — Medium — Registered views do not paint in Konva

The presentation registers five React views. The shared panel registry's `registerView` returns inert success, and the stage uses its core painters without consuming these registrations. The fixture shows the separate HTML surface. Removing the Worker view registration did not affect its browser test. The HTML rendering `[draft]` is feasible as an additional view, with the shared painting requirement still open.

**Suggested fix.** Agree on and use a shared renderer registration path. Exercise the native stage in a browser with named component and boundary labels and directed dependencies.

### RV34-ARCH-12 — Medium — The desktop fixture offers no boundary authoring

The desktop U-04 flow requires drawing boundaries. The fixture renders seeded boundaries and can drag cards between them. It presents no boundary create/draw control, and the plugin activates no boundary tool. Drag handlers act on components and ports only.

**Suggested fix.** Wire a boundary authoring interaction into the desktop host, with a non-drag alternative and one transaction per drawn boundary. Verify moving an existing boundary retains its member IDs, placements and dependency bindings.

## Rule violations

- Hard rule 7 fails on selection change. The Name text binding also lacks a release path by source inspection.
- The delivered phone fixture cannot exercise the promised alternative. Active boundary/port destination feedback lacks an equivalent visible non-colour cue. The registered painter requirement remains open.
- Architecture UI changes are confined to the plugin outside `src/rules/`, package metadata, the three new fixture files and its own report/evidence. I found no Architecture rule or shared declaration changes attributable to this task. The package declares React and the internal theme dependency used for tokens. UI state is per instance. Keys use IDs, with the timestamp collision recorded separately. No pure-rule imports cross into UI or platform APIs.
- Colours use theme tokens. The literal `minWidth: 260` in the surface bypasses the token convention. The single jsdom test has a generic name and combines several requirements. Test-first chronology is unavailable from the working tree.

## Not checked

Physical touch or IME, assistive technology, non-Chromium engines, and live shared-room concurrency. Intervening updates in the tests used committed adapter writes from the fixture host. Close/reopen used the same memory-backed adapter, and SVG output was inspected as generated markup. Architecture code and existing fixtures were left untouched.
