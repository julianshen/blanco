# Product requirements

Source: `docs/source/Blanco_Product_and_UX_Specification_EN.pdf`. Page numbers are that file's.

## Commitments (p2)

| Commitment                 | What must work                                                                                     | Acceptance                                                   |
| -------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Work independently         | Open the site, create, edit, close, reopen and export with no sign-in and no collaboration service | D-01 to D-04 in the source. Revised to D-01 to D-05 by R-01. |
| Collaborate across devices | A status change on desktop and a text edit on a phone both survive, and typing continues           | A-02 to A-05                                                 |
| Extend the editor          | Fields, ports, panels, commands and exports are defined through public interfaces                  | P-01 to P-05                                                 |

Blanco has its own document model. Excalidraw compatibility is a future plugin, outside v1 (p2, p28).

## Components (p3)

- **React SDK:** embeddable editor, standalone UI components, commands, plugin registration.
- **Standalone demo:** static site. Every single-user workflow works with no backend configured.
- **Reference backend:** rooms, roles, real-time editing, assets, persistence, versions, reconnection.
  The source adds "the reference implementation uses Yjs". Scope narrowed by R-02.
- **Host:** identity, rooms, permissions, file service, branding, enabled plugins.
- **Plugins:** eight domain use cases through the public SDK.

### Local and shared modes (p3)

- A local board is labelled "Local document". Share offers export. With a connected service and
  room-creation rights it also offers "Create shared copy".
- A shared copy copies objects, relationships and attachments. The link is issued only after server
  confirmation. On failure the original is kept and retry is offered. Original and room have
  separate document IDs.
- Opening a shared link checks room and role before loading editable content. Invalid links,
  deleted rooms and revoked access offer a route back to documents.
- Host buttons, shortcuts and touch panels can invoke public commands when the toolbar is removed.

## Navigation (p4)

- Start screen: blank board, one of eight examples, recent file, import. An example creates a
  private copy. Recent entries show local or shared origin.
- Search covers text, names, sections and object IDs. A result focuses the object. Back restores
  the previous view.
- Esc or Back exits in order: inner editor, selection, panel.
- Following a member's camera is explicit. Manual camera movement ends it.
- Empty board offers "Add object" and "Choose example". A failed attachment leaves the rest of the
  board editable. A link to a deleted object opens the board and explains.
- Placeholders show while components load. A missing local file offers import. After a failed
  request, entered data is preserved and retry is offered.
- Document tools stay accessible during selection and leave text focus intact.

## Editing

| ID                      | Requirement                                                                                                                                                                                                                                                        | Page |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- |
| E-01 Navigation         | Pan and zoom by mouse, trackpad or two fingers. Zoom anchors at the cursor or gesture midpoint. Fit board, fit selection, previous view. Camera, selection and panels are per user.                                                                                | p5   |
| E-02 Selection          | Single, marquee, multiple. Group, ungroup, lock, align, distribute, restack. Preview during drag, commit once on release. Cancel restores the preview's start. Enter nested groups one level at a time. Locked objects can be inspected and unlocked.              | p5   |
| E-03 Built-in objects   | Text, sticky, rectangle, ellipse, diamond, freehand, image, section, connector. Consecutive stickies and batch colour. Plain-text paste creates a text object. "One sticky per line" previews the count and undoes as one action.                                  | p5   |
| E-04 Connectors         | Endpoints bind to objects, plugin subfields or fixed world points. Straight and elbow, arrowheads, labels. Stable IDs keep connections across moves and reorders. Deleting a generic shape leaves the endpoint in place. Domain rules may remove the relationship. | p5   |
| E-05 Text               | Double-click or Text tool. System selection, copy, paste, line breaks, wrapping, shape resize. During IME composition the input method owns Enter and Esc. Only confirmed text syncs. Remote updates must not disturb local candidate selection.                   | p5   |
| E-06 Sections and reuse | Name, navigate, search, lock sections. Object library. Templates insert into an existing or new board. Moving a section translates each object once. Duplication remaps internal IDs. Endpoints outside the copied range become free.                              | p5   |

Desktop shortcuts: `V` select, `H` pan, `T` text, `N` sticky, `Esc` exit one level, `Ctrl/Cmd+Z`
personal undo. System text shortcuts win inside an editor. Every shortcut has a panel button (p5).

## Data and export (p6)

- Documents: ID, format version, sections, stacking order. Validate versions, ID uniqueness and
  parent cycles on input. Import creates a copy and keeps the original file.
- Relationships: relationship ID and type, both object and port IDs. Rename and reorder preserve
  them. Before deleting a part, show affected edges and what will happen to them.
- Attachments: PNG, JPEG, WebP. Local data and attachments save together. A failed shared upload
  shows a retry placeholder. Cached assets stay readable offline.
- Transient state (camera, tool, drag preview, selection, cursor, IME composition) never enters a
  native document. Neither do live cursors or credentials.
- `.blanco` is a versioned archive with document data, attachments and plugin identities. Reimport
  restores relationships, order and the raw data of unknown plugins.
- PNG and SVG export for selection, section or board. Selection bounds, handles, cursors and
  comment pins are excluded by default. Transparent background is offered. Affected objects are
  shown before placeholders or bitmaps replace a missing vector exporter.
- Unavailable assets are listed, with retry or explicit export with placeholders.
- Oversized output offers a lower scale or section export. Download is offered when clipboard
  write is unavailable.
- A newer unsupported format offers a read-only preview and a copy of the original file.
- Native files hold canvas content. Permissions and history stay in the room. Including
  discussions needs an explicit backup option and an authorization check.

## Desktop and phone (p7, p8)

- Header shows local or shared mode, save state and members. Tools show names on hover and on
  keyboard focus. Editing tools exit when write access is lost.
- Focusing a field highlights its object and briefly names the remote editor. Colour is always
  paired with a label, icon or shape.
- Supported phone environments: portrait iPhone Safari and Android Chrome.
- Phone Select mode: drag empty space pans, tap selects, drag selection moves, two fingers move
  the camera. The active tool mode is visible.
- Tap opens a bottom sheet. Swipe down collapses it. Back exits one level.
- Phone equivalents: "Select multiple", tap source then target to connect, "Move to column".
- With the keyboard open, object name, current field, caret and Done stay visible. Returning to a
  field restores its draft.
- If the object is deleted while the phone is editing, the user can copy the typed text.
- Camera access denied falls back to file selection. Attachments retry individually.
- Thin-line hit areas are enlarged in screen pixels. Zoom preserves usable touch targets.
- After a local save, switching apps, rotating or reopening restores data and unfinished text.

## Collaboration

Every sync engine must meet the same user-visible contract (p9).

| ID   | Event                | Required result                                                                                                                                                                                  |
| ---- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| C-01 | Different fields     | Both changes kept. Both devices converge on one card.                                                                                                                                            |
| C-02 | Same property        | Concurrent moves resolve to one complete placement under the adapter's published deterministic rule. A card has one column.                                                                      |
| C-03 | Same text            | Inserts and deletes merge as text operations. Overlapping deletes apply once. Unconfirmed IME composition stays local.                                                                           |
| C-04 | Personal undo        | One drag, alignment or template insertion is one action. Undo affects only the author's effect, skips fields superseded by another author and explains the skip.                                 |
| C-05 | Delete and edit      | Deletion wins over concurrent move or update. Offline drafts cannot resurrect the object. The user can copy text or create a new object where authorized.                                        |
| C-06 | Offline and replay   | Pending transactions persist locally with a visible count. Reconnect deduplicates, fills gaps and merges out-of-order or repeated deliveries. "Synced" appears only after confirmation.          |
| C-07 | Presence             | Member, device, selection, active field, caret. Cursors are throttled. Expired presence is removed.                                                                                              |
| C-08 | Structural conflicts | Group or reporting cycles, dangling ports and duplicate rack slots resolve deterministically. Recoverable content is retained and outstanding items are identified the same way on every client. |

Undo example (p9): A moves a card, B edits its title. A's undo keeps B's title. If B then moves the
card, A's undo also keeps B's placement.

## Roles

| Action                                     | Owner     | Editor    | Commenter   | Viewer    |
| ------------------------------------------ | --------- | --------- | ----------- | --------- |
| Browse, follow, search                     | Yes       | Yes       | Yes         | Yes       |
| Comment and reply                          | Yes       | Yes       | Yes         | Read only |
| Resolve or reopen a thread                 | All       | All       | Own threads | No        |
| Edit objects, create named versions        | Yes       | Yes       | No          | No        |
| Restore versions, manage members and links | Yes       | No        | No          | No        |
| Download, copy, export                     | By policy | By policy | By policy   | By policy |

Source: p10. The policy's shape is undefined in the source. Proposed shape: R-09.

- New rooms are invite-only. Owners create role-bound links with expiry, revoke links and remove
  members. Links can target a section, object or comment. Every open is reauthorized.
- Threads anchor to world coordinates, an object or a plugin part. Pins follow the object. A
  thread survives deletion of its target and says the target is missing. Commenters can edit or
  delete their own comments.
- Every shared transaction records author, time, affected objects and outcome.
- Restore is previewed first, creates a new current version and keeps the previous snapshot and
  the restoring actor.
- After a role downgrade, edits stop and the user is told. Revoked offline work is rejected and
  kept out of the shared document. Recovery is offered within export policy.

### Save-state wording (p10)

| State                  | Text                                                           |
| ---------------------- | -------------------------------------------------------------- |
| Local write confirmed  | "Saved locally"                                                |
| Local storage full     | "Local storage full". Keep content in memory and offer export. |
| Shared changes pending | "Pending sync · n changes" or "Syncing"                        |
| Shared changes durable | "Synced"                                                       |
| Version restored       | "A version was restored"                                       |
| Access changed         | "Your access changed"                                          |
| Storage refused        | "This tab only" (p22)                                          |
| Offline assets ready   | "Ready offline" (p22)                                          |

## Plugin contract

Built-in features use the same public registration interfaces as plugins (p11).

| ID                         | Plugin author controls                                                                                                 | Platform guarantees                                                                                                             |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| P-01 Objects and data      | Namespace and type, schema version, defaults, validation, one-version migrations, stable part IDs                      | Load, copy, export and sync preserve the data. The original is recoverable after a failed migration.                            |
| P-02 Geometry and painting | View, bounds, precise hit testing, zoom detail, ports, thumbnail, export                                               | Selection, marquee tests and coordinate conversion agree. Export uses plugin output or an explicit fallback.                    |
| P-03 Tools and commands    | Gesture state machine, commands, availability, keyboard and single-pointer alternatives, readable history descriptions | Permission checks, personal undo, cancel and retry apply to the same transaction. Tools unload completely.                      |
| P-04 Cross-device UI       | Toolbar, menus, desktop sidebar, phone sheet, focus order, accessible names                                            | Hosts can replace UI. Forms work with an on-screen keyboard. Two views can share a board.                                       |
| P-05 Versions and failure  | Compatible SDK range, required and optional capabilities, read-only or local fallbacks                                 | A missing plugin shows a named placeholder and preserves raw data. The failing object is identified and the rest stay editable. |

- Library item: a saved selection. Template: a working scene. New type, port or rule: a plugin.
- The host approves plugins. Opening a shared file never installs or runs code from its author.
- Extension acceptance: in a separate host project, SDK plus plugin plus local adapter create a
  table. After switching to a shared adapter the same diagram stays editable and passes
  concurrent-editing tests.

## Backend contract (p12, p24)

Paths on p24 are written without a prefix. All reference paths are under `/api/v1` (R-03).

- Open returns a session or a named error, with no gap between initial snapshot and later changes.
- Changes identify their source and affected objects. Only affected objects redraw.
- Submit carries transaction ID, author session, command and operations. Local feedback is
  immediate. Server acceptance or rejection arrives separately. Retrying the same ID has one effect.
- Personal undo and whole-board restore are distinct.
- Public SDK data, commands and plugins are independent of `Y.Doc`, OT version numbers and wire
  encoding.
- Named errors: permission denied, missing room, incompatible version, field validation, asset
  quota, temporary disconnect. Each explains which edits are saved and how to recover.
- Write lifecycle: apply locally, save locally and queue, await confirmation, mark Synced. A final
  rejection publishes the authoritative correction and identifies the rejected part.
- Deduplication keys include at least room and `clientTxnId`.
- After restore, old-baseline offline transactions are isolated. Reapplying them needs confirmation.

## Embedding (p13)

```tsx
<BoardProvider session={session} plugins={plugins}>
  <Board.Canvas />
  <Board.Toolbar />
  <Board.Inspector />
</BoardProvider>
```

Public entry points: `Whiteboard`, `BoardProvider`, `useSelection`, `useShape`, `editor.execute`,
`registerShape`, `registerTool`, `registerCommand`, `registerPanel`, `session.submit`,
`session.subscribe`, `session.close`.

- Registering an existing ID reports a conflict. Unloading removes subscriptions and keeps data.
- Hosts can replace tools, strings, colours, menus, role resolution and asset entry points.
  Accessible names, focus order, transactional meaning and capability checks must survive.
- Conflicting shortcuts can be remapped. Menus show the active shortcut.

## Single-user demo

| ID                      | Journey                                                                                                           | Pass condition                                                                                | Page |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ---- |
| D-01 First use          | Fresh browser opens the static URL: blank board, eight cases, recent documents, import                            | No account or service. Example data, fonts and assets come from the static site.              | p22  |
| D-02 Edit and take away | Add a flowchart step, text, stickies, an image and edges. Group, duplicate, undo, export the selection.           | PNG is readable. The native file restores editable objects and assets in another browser.     | p22  |
| D-03 Offline recovery   | After a full first load, disconnect, create content, close, reopen                                                | Once "Ready offline" shows, the board and assets reopen offline.                              | p22  |
| D-04 Examples and reset | Edit an example, return to the gallery, create a fresh copy. Clearing a local copy shows name, impact and export. | Other files and the source example are unaffected. No simulated collaborators or sync status. | p22  |
| D-05 Embedding          | Two boards on one page, one with a host toolbar. Dispose of one.                                                  | Selection and shortcuts affect the focused instance. Disposal leaves no tool or subscription. | p22  |

- A second tab on the same local file opens read-only and offers "Create copy". It can take over
  after the first releases its write lease. Stale leases after a crash are detected.

## Reference backend

| ID                   | Required result                                                                                                                                               | Page |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| B-01 Create and join | Startup instructions, endpoint configuration, health status. Choose a demo identity, create a room and role link. A phone joins by URL or QR code.            | p23  |
| B-02 Authorization   | Every room, document, comment, version and attachment is authorized on the server. Demo identities need an explicitly enabled demo environment.               | p23  |
| B-03 Live editing    | Document edits and presence are separate. Confirmation or rejection is reported. "Synced" shows once changes and required assets are durably stored.          | p23  |
| B-04 Restart         | Rooms, objects, attachments and versions survive service restarts. Presence rebuilds as members rejoin.                                                       | p23  |
| B-05 Diagnostics     | Connection state, unconfirmed count, error codes, reset instructions, sample data, contract tests. The same frontend can point at another compatible service. | p23  |

B-01 to B-05 stand under R-22, which makes the backend demo-grade.

The two-device walkthrough is on p23. Its engineering form is TR-46 in
[sync-and-server.md](sync-and-server.md#tr-46).

## Quality

| ID                        | Requirement                                                                                                                                                                                    | Page |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| Q-01 Visual language      | Neutral dotted workspace, purple primary actions. Selection, focus, read-only, lock and warning each have a distinct shape or label.                                                           | p25  |
| Q-02 Target size          | Primary phone targets at least 44 × 44 CSS px. Small ports get larger transparent hit areas. A port list where targets overlap.                                                                | p25  |
| Q-03 Assistive technology | Tools have accessible names and states. A keyboard-navigable object list by section announces name, type, position summary and actions. Text, cards and equipment have readable content views. | p25  |
| Q-04 Visible focus        | Tab order: header, tools, content, panel. Opening a panel moves focus into it. Closing returns focus to the trigger.                                                                           | p25  |
| Q-05 Legibility           | Normal text at least 4.5:1 contrast. Browser zoom and large system fonts keep Done reachable.                                                                                                  | p25  |
| Q-06 Input alternatives   | Every drag except freehand drawing has a button, nudge or position field. Follow mode and transitions respect reduced motion.                                                                  | p25  |

- Device coverage: portrait and landscape, tablets, keyboard and mouse, trackpad and stylus.
- Browsers: current and previous major versions of desktop Chrome, Edge, Safari, Firefox, iPhone
  Safari and Android Chrome.
- Widths: 360, 390, 768 and 1440 CSS px at minimum.
- States to review: default, empty, selected, multi-selected, loading, saving, error, read-only,
  missing-plugin, offline, permission-change. Every blocking message offers a next action.

### Performance targets (p26)

Proposed thresholds. They need reproducible datasets and physical devices.

| Metric        | Conditions                                                                   | Target                                                                     |
| ------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Pan           | 10,000 mixed objects, 300 visible, 30 s, five runs                           | p95 frame interval ≤ 20 ms desktop, ≤ 33 ms phone                          |
| Open          | Warm cache, 2 MB file, 200 objects, 20 Mbps, 80 ms RTT                       | p95 time to editable ≤ 3 s                                                 |
| Input         | Same                                                                         | p95 click to visible response ≤ 100 ms                                     |
| Collaboration | 20 members, one transaction group per second each, five minutes              | p95 remote visibility ≤ 500 ms. Convergence within 5 s of writes stopping. |
| Durability    | Restart right after ack. Twenty 1 MB images. Ten minutes offline on a phone. | Zero acknowledged transactions or assets lost. No duplicates from retries. |

Telemetry, if the host enables it, uses anonymous IDs and excludes document content, comments,
images and cursor trails (p26).

## Acceptance matrix

| ID   | Scenario                                                                                                 | Pass condition                                                                                         |
| ---- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| A-01 | Backend disabled. Complete D-01 to D-05, then export and reimport a local board with an image.           | Content, attachments, relationships and stacking order return with no login or service.                |
| A-02 | Ian moves the card on desktop while Yuki composes Chinese text on a phone.                               | One TR-46 keeps its status and criteria. Focus and candidate selection persist.                        |
| A-03 | Lose an acknowledgment, resend, then simulate offline edits and a restart.                               | The transaction takes effect once. Both ends converge and return to Synced.                            |
| A-04 | Race writes to one field, delete remotely, undo personally, restore a version with pending transactions. | C-02 to C-06 hold. Skipped or isolated content is identified. Other people's newer changes survive.    |
| A-05 | Revoke an editor, expire a link, attempt unauthorized asset access, edit a shape as a commenter.         | The server denies access. Both UIs reflect current permissions and disclose nothing restricted.        |
| A-06 | Open a board without its plugin, change other objects, save, reinstall the plugin.                       | Fields, versions and ports survive. Failed migrations leave original data recoverable.                 |
| A-07 | Run all eight domain cases on desktop and phone.                                                         | Domain data and geometry rules hold on both and after reopen.                                          |
| A-08 | Operate by keyboard and screen reader. Test IME, touch and large text on real devices.                   | Q-01 to Q-06 hold. Focus is always escapable. No hover-only or colour-only cue.                        |
| A-09 | Measure cold and warm open, pan, 20-person collaboration and asset recovery.                             | p95, failures and environment are recorded against targets.                                            |
| A-10 | Load native data through another adapter and mount two editors on one page.                              | Public commands and plugins work. Capability fallback is correct. Focus and listeners are independent. |

Source: p27. Data loss, authorization failure, irrecoverable document damage or an unfinishable
core task blocks acceptance.
