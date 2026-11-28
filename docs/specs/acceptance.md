# Acceptance test plan

Working draft, 2026-11-28. Responds to review finding OC-08: the source names each acceptance item
and its pass condition, and leaves fixture, steps and environment to the implementer.

The pass conditions come from the source. Fixtures, steps and the choice of test level are
proposed, and some assertions are stated more strictly than the source does (equal canonical
digest, byte-equal fields) so that they can be checked by a machine. Nothing in this file is implemented yet.

## Demo-grade backend

R-22: the reference backend is for demonstration. Rows below marked **reduced (R-22)** keep the
cases that protect the adapter contract and drop the production-operations cases. The owner
confirmed the reduction on 2026-11-28.

The owner also put the frontend first. Rows that need no running service come first: D-01 to
D-05, A-01, T-01, the rule assertions for U-01 to U-08, and every `contract` row run against the
local adapter. Rows that need the reference service come later: B-01 to B-05, A-02, A-03, A-05,
T-04, T-07 and the collaboration half of A-09.

## Test levels

| Level        | Runs in                                                      | Proves                                                       | Cannot prove                                   |
| ------------ | ------------------------------------------------------------ | ------------------------------------------------------------ | ---------------------------------------------- |
| **unit**     | Vitest, no DOM                                               | Model, geometry and rule invariants                          | Anything involving a browser                   |
| **contract** | Vitest against an adapter                                    | Session behaviour, identical for every adapter (product p12) | Rendering                                      |
| **service**  | Vitest against the server with PostgreSQL and object storage | Durability, authorization, crash points                      | Client behaviour                               |
| **browser**  | Automated desktop browser, two contexts where needed         | UI flows, focus, two views, offline cache                    | IME candidates, on-screen keyboard, safe areas |
| **device**   | Physical iPhone and Android phone, by hand                   | IME, keyboard, camera, backgrounding (product p25, arch p24) | Repeatability                                  |
| **measured** | Baseline dataset on named hardware                           | Performance targets                                          | Nothing until a baseline exists                |

An item marked **device** cannot be signed off from a desktop run. Record it as not verified until
someone has done it on hardware.

## Shared fixtures

| Fixture                                                                            | Location                                                 | Used by                      |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------- | ---------------------------- |
| TR-46 scene                                                                        | `contracts-draft/examples/scene.json`                    | A-02, A-03, A-04, T-03, U-03 |
| TR-46 move exchange                                                                | `contracts-draft/examples/move-card.ndjson`              | T-03                         |
| Kanban manifest                                                                    | `contracts-draft/examples/kanban.manifest.json`          | A-06, T-01                   |
| Native file with one image                                                         | to be created with the `.blanco` writer                  | A-01, D-02, T-01             |
| ER table board                                                                     | to be created with the reference table plugin (arch p10) | A-06, A-10, P-01 to P-05     |
| Eight example boards                                                               | one per plugin, shipped with the demo (D-01)             | A-07, T-05                   |
| 10,000-object board                                                                | generated, 300 visible at the start position             | A-09                         |
| Two demo identities, Ian (editor) and Yuki (editor), plus a viewer and a commenter | service seed data (B-01)                                 | A-02 to A-05                 |

## Single-user demo

| ID   | Level   | Steps                                                                                                                                                                    | Assert                                                                                                                                                                                                             |
| ---- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D-01 | browser | Fresh profile, no service reachable. Open the site.                                                                                                                      | Blank board, eight examples, recent list and import are offered. No request leaves the static origin.                                                                                                              |
| D-02 | browser | Add a flow step, text, two stickies, an image, two edges. Group, duplicate, undo. Export selection as PNG, as SVG and as `.blanco`. Import the file in a second profile. | PNG is non-empty and shows the selection. SVG is produced for shapes whose plugin supplies vector output and falls back as the capabilities say. Imported board has the same nodes, edges, asset digest and order. |
| D-03 | browser | Load fully and wait for "Ready offline". Go offline. Create content, close, reopen.                                                                                      | Board and image reopen. A first visit with an empty cache and no network fails to load, by design.                                                                                                                 |
| D-04 | browser | Edit an example, return to the gallery, open the example again. Clear the edited copy.                                                                                   | The fresh copy is unedited. The clear dialog shows name, impact and export. Other boards remain. No simulated collaborator or sync status is shown at any point.                                                   |
| D-05 | browser | Mount two boards on one page, one with a host toolbar. Select in each. Press a shortcut. Dispose of one.                                                                 | Selections differ. The shortcut acts on the focused board only. After disposal no listener or tool of that board remains.                                                                                          |

## Reference backend

Product p23. R-22 does not relax these: they define the demo.

| ID   | Level                    | Steps                                                                                                                                                  | Assert                                                                                                                            |
| ---- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| B-01 | service, browser, device | Start the service from its own instructions. Read health. Choose a demo identity, create a room and a role link, open it on a phone by URL or QR code. | Health reports status only. The phone joins with the role of the link. Demo identities are refused unless the demo setting is on. |
| B-02 | service                  | As A-05.                                                                                                                                               | Every room, document, comment, version and attachment request is authorized on the server.                                        |
| B-03 | contract and browser     | Edit on two clients through the shared adapter. Insert an image.                                                                                       | Each write is confirmed or rejected. Presence is separate from edits. "Synced" appears only after changes and assets are durable. |
| B-04 | service                  | Restart the service with a room open. Rejoin.                                                                                                          | Rooms, objects, attachments and versions are unchanged. Presence is rebuilt as members rejoin.                                    |
| B-05 | browser, plus contract   | Read the diagnostics. Follow the reset instructions. Point the same frontend at a second compatible service.                                           | Connection state, unconfirmed count and error codes are shown. The T-06 contract suite passes against the second service.         |

## Acceptance matrix

| ID   | Level                              | Fixture                                                          | Steps                                                                                                                          | Assert                                                                                                                                                                                |
| ---- | ---------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A-01 | browser                            | Native file with one image                                       | Backend off. Run D-01 to D-05. Export and reimport.                                                                            | Content, attachment, relationships and stacking order are equal by canonical digest.                                                                                                  |
| A-02 | device, plus contract for the data | TR-46 scene                                                      | Ian moves TR-46 to review on desktop while Yuki has IME candidates open in its acceptance field.                               | Contract: one card, parent `review`, text complete, digests equal on both ends. Device: focus and candidate window survive the remote commit.                                         |
| A-03 | service and contract               | TR-46 scene                                                      | Drop the `ack` for `txn-ian-17`. Reconnect and resend. Then edit offline and restart the service.                              | One commit at seq 42, one activity event, same receipt returned. Both ends reach "Synced" with equal digests.                                                                         |
| A-04 | contract                           | TR-46 scene                                                      | Race two writes to one field. Delete the card remotely during an edit. Undo. Restore a version while a transaction is pending. | C-02 to C-06. Skipped or isolated content is listed. The other author's newer value is unchanged.                                                                                     |
| A-05 | service and browser                | Seed identities                                                  | Revoke an editor mid-session. Use an expired link. Request an asset from another room. Submit a write as a commenter.          | Each is denied by the server with the named problem. No restricted byte is returned. Both UIs show the current role.                                                                  |
| A-06 | contract and browser               | ER table board                                                   | Open without the plugin. Edit another object. Save. Reinstall the plugin. Then run a failing migration.                        | Fields, versions and ports are byte-equal to the original. After the failed migration the original data is still readable.                                                            |
| A-07 | browser and device                 | Eight example boards                                             | Run each case in [domains.md](domains.md) on desktop and phone, then reopen.                                                   | Each case's acceptance line holds on both and after reopen.                                                                                                                           |
| A-08 | browser and device                 | Any example                                                      | Operate tools, objects and fields by keyboard and with a screen reader. Large text, touch and IME on hardware.                 | Q-01 to Q-06. Focus can always be moved out. No cue is hover-only or colour-only.                                                                                                     |
| A-09 | measured                           | 10,000-object board, 2 MB 200-object file, 20-member load script | Cold and warm open, 30 s pan, five-minute collaboration, asset recovery.                                                       | p95 values, failures and environment are recorded against the targets. Cold start is reported separately. Reduced (R-22): the 20-member load run is not required of the demo backend. |
| A-10 | contract and browser               | ER table board                                                   | Load the same native data through a second adapter. Mount two editors on one page.                                             | The same commands and plugin work. Missing capabilities fall back as in the capability matrix. Focus and listeners are independent.                                                   |

## Engineering test groups

| ID   | Level                                        | Cases to write                                                                                                                                                                                                                                                                                                                                       |
| ---- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T-01 | unit                                         | Valid and invalid scenes (already started in `contracts-draft/verify.test.ts`). Orphan asset. Parent cycle. Duplicate id. Unknown plugin type kept through a round trip. One-version migrations applied in sequence. Native file with an image.                                                                                                      |
| T-02 | browser, device for focus and large text     | Two views select independently. Unloading a plugin leaves no tool. A gesture cancelled before release writes nothing. Tap-tap connection. A second tab on one local board opens read-only, offers "Create copy", and takes over a stale lease (product p22). Keyboard navigation through header, tools, content, panel.                              |
| T-03 | contract                                     | Snapshot cutover with no gap. Commits delivered out of order and with a gap. `ack` before `commit` and after. Same-id retry with the same and with a different payload. Concurrent field and text edits. A rejection invalidating a dependent transaction. Reconnect after restore and after revocation. The R-18 cases.                             |
| T-04 | service                                      | Kill before DB commit, after commit and before `ack`, after `ack` and before broadcast. Restart and compare state, receipts, activity and assets. Cross-room read and write attempts. Reduced (R-22): one service process, so no multi-node cases.                                                                                                   |
| T-05 | unit for rules, browser and device for flows | Per plugin: one valid path, one violation. Hard WIP limit. Two votes on one remaining point. A manager change that would form a cycle. Two claims on one rack slot.                                                                                                                                                                                  |
| T-06 | contract                                     | The same command script against the local adapter, the Yjs adapter and an OT test double. Each declared capability's suite. Without `richTextMerge`: `text.replaceIf` conflict keeps the draft.                                                                                                                                                      |
| T-07 | service                                      | Replay from snapshot plus tail. Compaction keeps receipts and tombstones. Offline queue overflow. Reduced (R-22): backup restore, upgrade and rollback, and rate limiting are not required of the demo backend. "Stale-lease double writers" (arch p25) is covered on the client by T-02; with one service process there is no second server writer. |

## Domain cases

Each is one unit test file for the rule set in `plugins/<name>/src/rules/` plus one browser flow.
The assertions are the acceptance lines in [domains.md](domains.md).

| ID   | Rule-level assertion that needs no browser                                                                                                                                    |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| U-01 | Reparenting a position onto its own descendant is rejected. Two crossed manager changes commit as one valid tree.                                                             |
| U-02 | With one point left, two `vote` transactions from two sessions of one actor commit one. A resend of either changes nothing. A vote after the server deadline is rejected.     |
| U-03 | A card has exactly one parent column after any pair of concurrent moves. A raw `node.place` into a full column is rejected under a hard limit and warned under a soft one.    |
| U-04 | Moving a service between boundaries leaves its edges bound to the same ports. Deleting a service applies the recorded disposition to each edge.                               |
| U-05 | `insertStep` replaces one edge with two in a single commit and the condition stays on the source side. An unlabelled decision branch is flagged, not rejected.                |
| U-06 | A return cannot be ordered before its call. Reordering participants changes no message's source or target.                                                                    |
| U-07 | 19U used of 42U reports 45% after rounding. Two mounts on overlapping units of one face commit one, and the other equipment has no rack. Moving the rack changes no `startU`. |
| U-08 | Rotating equipment in plan B leaves plan A's record unchanged. A hard overlap is rejected and a clearance intrusion is a warning.                                             |
