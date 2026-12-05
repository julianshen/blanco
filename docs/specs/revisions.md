# Working-draft revisions

Dated 2026-11-28. These entries change or add to what the source specifications say. The PDFs,
the `.docx` and the Chinese editions in `docs/source/` are unchanged.

## How to read this file

- The digests in `docs/specs/` restate the source and cite its pages. They are not edited to carry
  revisions. Where a revision applies, the digest has a pointer such as "Revised by R-04".
- **Precedence:** an `accepted` revision overrides the source text it names. A `proposed` or
  `provisional` revision is the working default until its owner rules, and overrides nothing.
- Code may rely on `accepted` revisions. Code that relies on a `proposed` or `provisional` one
  keeps the choice in one place (one constant, one module, one policy entry) so it is cheap to
  change.

| Status        | Meaning                                                                                 | Who settles it                 |
| ------------- | --------------------------------------------------------------------------------------- | ------------------------------ |
| `accepted`    | The source documents themselves settle the point, or the project owner has ruled on it. | Nobody. Already settled.       |
| `provisional` | The missing engineering package would settle it (`docs/review.md` F-01).                | Whoever supplies `contracts/`. |
| `proposed`    | A product, design or architecture owner has to decide.                                  | The owner named in the entry.  |

## Summary

| ID   | Subject                                | Status      | Closes                 |
| ---- | -------------------------------------- | ----------- | ---------------------- |
| R-01 | Solo demo acceptance range             | accepted    | F-05                   |
| R-02 | Scope of Yjs                           | accepted    | F-02                   |
| R-03 | HTTP path prefix                       | accepted    | F-07e                  |
| R-04 | OT is a test double in v1              | accepted    | F-07d                  |
| R-05 | `@blanco/session` package              | proposed    | F-04                   |
| R-06 | Plugin rules subtree                   | proposed    | F-03                   |
| R-07 | Adapter and React dependency widenings | proposed    | Policy table in review |
| R-08 | Plugin public surface                  | proposed    | OD-03                  |
| R-09 | Export policy shape                    | proposed    | F-06                   |
| R-10 | Domain command IDs                     | provisional | F-08                   |
| R-11 | Order keys                             | provisional | OD-04                  |
| R-12 | Yjs granularity                        | provisional | OD-05, F-07c           |
| R-13 | Epoch and sequence numbering           | provisional | F-07b                  |
| R-14 | Design tokens                          | proposed    | F-09                   |
| R-15 | Undrawn screens and states             | proposed    | F-09                   |
| R-16 | Toolbar grouping                       | proposed    | F-09                   |
| R-17 | Draft contracts                        | proposed    | F-01 in part           |
| R-18 | Recovery transitions                   | proposed    | Review CX-01 to CX-03  |
| R-19 | Undo validation                        | proposed    | Review CX-06           |
| R-20 | Local store layout                     | provisional | Review OC-05           |
| R-21 | Capability matrix                      | proposed    | Review OC-07           |
| R-22 | Reference backend is demo-grade        | accepted    | OD-07 in part          |
| R-23 | Where the draft declarations live      | proposed    | OD-13                  |
| R-24 | Structural apply and its problem codes | proposed    | TASK-03                |
| R-25 | Shared undo history                    | accepted    | TASK-86b               |
| R-26 | Close codes and retryability           | proposed    | OC-04                  |
| R-27 | UI chrome refresh (B–D)                | accepted    | A superseded by R-28   |
| R-28 | Whiteboard guide adoption              | accepted    | TASK-112               |
| R-29 | Design guideline v2                    | accepted    | Design review          |
| R-30 | Connector inclusion when copying       | accepted    | E-06, M1               |
| R-31 | Growing a full section                 | accepted    | M3                     |

## Accepted

### R-01 Solo demo acceptance range

- **Source:** product p2, "Single-user demo, D-01–D-04."
- **Revised:** "Single-user demo, D-01–D-05."
- **Reason:** product p22 defines D-05. Product p27 (A-01) and arch p12 both require D-01 to D-05
  with the backend off.

### R-02 Scope of Yjs

- **Source:** product p3, "The reference implementation uses Yjs." Product p9, "The Yjs reference
  backend must meet this contract [2][3]." Product p23 (B-03), "Use the Yjs reference adapter."
- **Revised:** read each as "the reference shared adapter, which uses Yjs for concurrent text".
  Structure, placement and fields are ordered semantic transactions accepted by a single room
  committer. Personal undo of structure is recorded by the server at commit. Yjs transaction
  origins apply to text undo only.
- **Reason:** arch p3 (ADR-03) and arch p15 say so, and arch p3 states that the architecture
  document fixes the v1 contract.

### R-03 HTTP path prefix

- **Source:** product p24 writes `POST /boards`, `GET /boards/{id}` and so on.
- **Revised:** every reference path is under `/api/v1`.
- **Reason:** arch p17.

### R-04 OT is a test double in v1

- **Source:** arch p11, "Reference wire v1 supports yjs-v1 and ot-v1."
- **Revised:** v1 delivers the `ot-v1` wire encoding and an OT test double that passes T-06. A
  running OT service is not a v1 deliverable.
- **Reason:** product p24, "A full OT service is an optional reference integration." Arch p25
  (T-06) asks for "an OT test double".

### R-22 Reference backend is demo-grade

- **Source:** arch p23 and p25 describe the reference service with production operations:
  horizontal scaling, observability, backup and recovery drills, upgrade and rollback, and
  T-04 and T-07 evidence "per environment". Product p23 frames the same service as something host
  teams "reproduce collaboration on two physical devices" with and then "substitute their own
  service" for.
- **Ruling:** the project owner, 2026-11-28: "backend implementation is just for demo purpose."
- **Confirmed:** the owner was asked to confirm the reading below and answered, 2026-11-28:
  "Confirm backend is demo grade, let's focus on the frontend". That is taken to confirm both
  lists as written, so they are `accepted` with the ruling.
- **Priority.** The same answer puts the frontend first. "Frontend" here is every workspace
  except `apps/server` and `apps/worker`. It does not shorten the "Not relaxed" list: that list
  is the contract `packages/shared-client` is written against, so it is frontend scope. Open work
  is sorted by this in `docs/reviews/DISPOSITION.md`.
- **What the ruling covers.**
  - **Relaxed, `apps/server` and `apps/worker` only:** horizontal scaling and multi-node locking
    (one process holds the room lock), schema migrations and upgrade or rollback (the demo
    database is created from `storage.sql`, and recreating it is an explicit reset that discards
    data, never something a restart does), partitioning and retention
    jobs, backup and restore drills, rate limiting and quotas beyond the model limits,
    observability beyond logs and the health endpoint, and the 20-member load run in A-09.
  - **Not relaxed:** everything a host's replacement service must also do, because the SDK and
    the adapter contract depend on it. That is the wire frames and problem model, one effect per
    `(boardId, txnId)`, server revalidation of every operation and domain rule, authorization and
    room isolation (B-02, A-05), durable "Synced" (B-03), restart and reconnect (B-04, A-03),
    R-18, R-19, the T-03 and T-06 contract suites, and the HTTP operations the shared adapter
    calls, with their request and response bodies once those are drafted. B-01 and B-05 also
    stand: startup instructions, health, demo identities, role links, diagnostics, reset
    instructions and pointing the frontend at another compatible service are what make it a
    demo. Hard rules 9 and 10 in `CLAUDE.md` stand.
  - **Unchanged:** the SDK packages, the local adapter, the plugins and the static demo site.
- **Effect:** [acceptance.md](acceptance.md) marks the reduced rows. OD-07 narrows to a framework
  and a database client; a migration tool is no longer needed.

### R-25 Shared undo history

- **Source:** arch p15 and p18, TR-46 T4 and the three undo items in the review disposition.
- **Ruling:** the project owner, 2026-12-01, accepted the reduced form below.
- **What the ruling covers.**
  1. **History across reloads and tabs: accepted.** The server keeps per-actor undo and redo heads
     for the current epoch, read with `GET /boards/{boardId}/history/me`. Undo and redo submits
     carry `expectedRevision`. **No `history.changed` frame and no private notice outbox:** a
     client refetches its heads when it sees a commit whose actor is itself (from any tab), after
     its own history ack or rejection, and after `ready`. A stale target gets `CONFLICT` and a
     refetch.
  2. **No migration or mixed-version rollout (R-22).** Protocol 2 replaces protocol 1 in one step,
     client and server together. History starts empty. Drop the cutover, legacy import,
     `before-cutover` reason and mixed-rollout material.
  3. **Retention:** history lasts for the current epoch, capped at 100 entries per actor per stack
     (working default, held in one constant). A named version restore clears all stacks. Because
     only the actor's own new edit can push an entry out, no expiry notice is needed; keep the
     `expired` reason for an undo that runs past the cap.
  4. **Deletion undo: deferred.** Keep the verified same-epoch reset (TASK-56). `history.restore`
     stays in the proposal as a deferred option and stays open in DISPOSITION.
  5. **Workshop: accepted for `blanco.workshop.vote` only**, as plugin-owned compensation with the
     ledger kept on the server. Undo and redo follow the voting deadline: after a round closes they
     are skipped, because U-02 freezes results per round and allows no votes after closing.
  6. **Standalone text undo: not in scope.** Text inverses stay out of the stacks.
- **What stays open:** the authority-only deletion restore operation remains deferred under R-25.
  Standalone text undo remains outside this ruling. The [narrowed proposal](../proposals/undo-history.md)
  records the accepted implementation order and the deferred deletion option.

### R-27 UI chrome refresh

- **Source:** the owner reviewed the “Blanco UI direction” design canvas on 2026-12-02.
  Product p7 shows the shared board shell. Q-01 calls for a neutral dotted workspace.
- **Ruling (owner, 2026-12-02):** B through D remain accepted. [R-28](#r-28-whiteboard-guide-adoption)
  supersedes A.
  - **A. Desktop shell (superseded).** The header is a single row with the logo, product name, board
    title (rename in place) and role chip on the left. The save-state chip, avatar stack,
    Search and Comments buttons, More (⋯), and filled Share button sit on the right. More
    holds Versions, Activity, Sections, Board links, Export PNG or SVG, and Save editable
    file.
  - **B. Primitives.** Use Radix in `packages/react` for menus, popovers, tooltips and
    dialogs. Style them from `@blanco/theme` (TASK-107).
  - **C. UI fonts.** Self-host Inter for Latin and Noto Sans TC for Traditional Chinese.
    The canvas object font stays as it is for now (TASK-108).
  - **D. Icons.** Use Lucide (`lucide-react`, ISC licence) in `packages/react` and
    `apps/demo` at `icon.size` 20 px and `icon.stroke` 1.75 (TASK-107).
- **Working details:** see the [design system](../design/design-system.md) for the values under
  R-14 and R-28.

### R-28 Whiteboard guide adoption

- **Status:** accepted (owner, 2026-12-02).
- **Source:** [Whiteboard UI Design Guide](../design/guide/whiteboard-ui-guide.txt), pp1–20.
- **Palette (guide p3):** retain Blanco’s measured palette, including purple `action.primary`
  and the measured sticky fills. The guide supplies structure, components, states, spacing and
  type sizes. Blanco’s colours take precedence over the guide’s green palette.
- **Layout (guide pp1, 7–8):** replace the full-width desktop header with a floating board pill
  at the top left containing Board outline, the board name and save state. People and Share
  float at the top right. The horizontal creation dock sits at bottom centre, with Select and
  Sticky in fixed positions and less frequent tools and Hand in More. Undo and Redo sit at
  bottom left. Zoom controls (−, %, +, Fit) sit at bottom right. A selection-anchored style
  bar offers Fill, Type, Align and More. Keep the right inspector for card and plugin fields
  as required by product p7 (“Select a card to open the sidebar”). This supersedes R-27 A.
  R-27 B, C and D stand.
- **Font (guide p3):** retain Inter and Noto Sans TC under R-27 C. Use the guide’s type sizes.
- **Scope (guide pp1–20):** adopt the full guide over several rounds. Guide p18 identifies its
  measurements and timing values as proposed defaults. The source PDFs and hard rules govern
  behaviour where an accepted revision leaves them in force. See the
  [guide backlog and conflict register](guide-backlog.md).
- **Proposed copy attribution (TASK-121):** a pasted or duplicated node records the member who
  made the copy. The source node keeps its creator. Opening a saved file or restoring the same
  object through history preserves its original creator or the absence of one.
- **Colour picker amendment (owner, 2026-12-02, TASK-123):** keep the three measured sticky fills
  and add the brighter Orange, Pink, Coral, Blue, Teal, Lime, Violet and Grey. Use named circular
  swatches in a compact grid, mark the active swatch and show its name alongside the grid. Accept
  custom hex colours. Hatch and fill-only opacity apply to closed diagram shapes.

### R-29 Design guideline v2

- **Source:** two independent design reviews of the build (2026-12-02) found Blanco's chrome at
  Miro and FigJam level but its canvas objects and panels behind; a hands-on review scored the
  build 4/10. The owner asked for two competing guidelines judged blind by other agents.
- **Process:** a Claude agent and a Codex session each wrote a guideline from one brief
  (`docs/design/proposals/BRIEF.md`). Four blind judges from three model families (two Claude,
  one Gemini via Antigravity, one DeepSeek) all chose the Claude entry and all recommended a
  merge with the Codex entry's behaviour rules (`docs/design/proposals/reviews/`). Antigravity
  wrote the merge from `docs/design/proposals/MERGE-BRIEF.md`, applying every review comment.
- **Ruling (owner, 2026-12-03):** `docs/design/proposals/guideline-v2-merged.md` is accepted as
  Blanco's design guideline for the visual polish round, together with all three of its proposed
  relaxations:
  - remote members' presence colours start at `presence.2`, so no remote cursor or selection
    shares the local selection purple (changes the colour shown for Ian on product p7);
  - after the person closes the inspector, it stays closed for any card until they choose
    **Details** (relaxes product p7, where selecting a card opens the sidebar);
  - desktop menu rows are 36 px with a fine pointer at 1024 px and wider; touch stays 44 px
    (relaxes guide p5's 40 px).
- **Precedence:** the R-27 and R-28 owner constraints stand (purple primary, Inter and Noto Sans
  TC, the R-28 layout, the sticky palette, WCAG 2.2 AA). The guideline's values and tokens enter
  `docs/design/design-system.md` and `docs/design/tokens.json` in the polish round (TASK-124b,
  TASK-125), after bug round 1.

### R-30 Connector inclusion when copying

- **Status:** accepted by owner decision, 2026-12-05.
- **Source:** product p5 E-06 and arch pp5, 10.
- **Ruling:** Duplicate, copy and paste include a connector when the connector itself is selected
  or both endpoints are being copied. An unselected connector with just one copied endpoint
  stays behind. On an included connector, an endpoint outside the copied range becomes free at
  its current position. Plugin edges follow the same rule subject to their endpoint rules.

### R-31 Growing a full section on Move to frame

- **Status:** accepted by owner decision, 2026-12-05.
- **Source:** bug round 4, M3.
- **Ruling:** If there is no free spot, Move to frame places the object on the next row and grows the frame downward just enough to contain it. Placement and growth share one transaction and Undo. A locked frame or a frame that cannot grow under the rules stays disabled with the reason.

## Proposed

### R-05 `@blanco/session` package

- **Source:** arch p4 lists the modules and lets `editor` depend on "the Session interface" without
  naming the module that owns it.
- **Revised:** add a types-only module `session` that owns `Adapter`, `Session`, `Receipt`,
  `Result`, `Problem` and the capability names. It depends on `model` only. `editor`, `react`,
  `local`, `shared-client` and `demo` may depend on it.
- **Reason:** the adapters must implement the interface without importing the editor, and the
  editor must use it without importing an adapter.
- **Owner:** architecture.

### R-06 Plugin rules subtree

- **Source:** arch p4, plugins use "public registry, commands and panel API only" and the server
  "never execute[s] plugin code supplied by clients". Arch p10 requires a trusted, pinned
  `DomainRules` version on the server.
- **Revised:**
  - `rules` is the framework: `DomainRules`, `RulePlan`, `authorizeAndExpand`, `validateFinal`.
  - Each plugin keeps its rule set in `src/rules/` and exports it as the subpath `./rules`.
  - That subtree may import `model`, `geometry` and `rules` only. It may not import the plugin's
    UI or use browser globals.
  - `server` and `worker` may import `<plugin>/rules` and nothing else from a plugin.
  - Rule code reaches the server through the server's own build. It is never loaded from a client.
- **Reason:** one implementation of each rule, shared by client and authority (arch p20, "share
  pure rules across clients").
- **Owner:** architecture.

### R-07 Adapter and React dependency widenings

- **Source:** arch p4. `local` and `shared-client` may depend on "model, storage and transport
  ports". `react`, `konva` and `export` share one row.
- **Revised:**
  - `local` and `shared-client` may also import `geometry` and `rules`.
  - `react` may import `konva`. `konva` and `export` may not import `react`.
- **Reason:** arch p20, "Local writes also validate before confirmation", and `Board.Canvas` has
  to mount the stage.
- **Owner:** architecture.

### Revised module table (R-05, R-06, R-07)

| Module             | May import                                                                         |
| ------------------ | ---------------------------------------------------------------------------------- |
| `model`            | nothing                                                                            |
| `geometry`         | `model`                                                                            |
| `rules`            | `model`, `geometry`                                                                |
| `session`          | `model`                                                                            |
| `editor`           | `model`, `geometry`, `rules`, `session`                                            |
| `konva`            | `model`, `geometry`, `editor`                                                      |
| `export`           | `model`, `geometry`, `editor`                                                      |
| `react`            | `model`, `geometry`, `editor`, `session`, `konva`                                  |
| `local`            | `model`, `geometry`, `rules`, `session`                                            |
| `shared-client`    | `model`, `geometry`, `rules`, `session`                                            |
| plugin UI          | see R-08                                                                           |
| plugin `src/rules` | `model`, `geometry`, `rules`                                                       |
| `demo`             | `model`, `editor`, `react`, `session`, `local`, `shared-client`, `export`, plugins |
| `server`, `worker` | `model`, `geometry`, `rules`, plugin `./rules`                                     |

`tools/eslint/policy.js` is the enforced copy of this table.

### R-08 Plugin public surface

- **Source:** arch p4, "Public registry, commands and panel API only." Arch p26 names three public
  declaration files: `sdk.d.ts`, `react.d.ts`, `model.d.ts`.
- **Revised:** plugin UI code may import `model`, `geometry`, `rules`, `editor` and `react`.
- **Reason:** it is the smallest set that covers the three declaration files plus geometry helpers.
- **Risk:** everything exported from those five packages becomes public API once a third-party
  plugin exists.
- **Owner:** architecture and SDK. Not yet confirmed.

### R-09 Export policy shape

- **Source:** product p10, download, copy and export are "By policy" for all four roles. Arch p17
  and p22 check "export policy" without defining it.
- **Revised:** a room carries an `exportPolicy` with three independent permissions, each naming the
  minimum role or `none`:

  | Key         | Covers                                        | Default  |
  | ----------- | --------------------------------------------- | -------- |
  | `native`    | "Save editable file", backup with discussions | `viewer` |
  | `image`     | PNG and SVG export                            | `viewer` |
  | `clipboard` | Copying objects out of the board              | `viewer` |

  The host supplies it at session open. An owner may tighten it per room. The server enforces
  `native` and original-resolution asset downloads. The client hides actions the policy denies
  and says why. Local boards have no policy.

- **Ruling (owner, 2026-12-01):** The `native` key also gates original-resolution asset
  downloads. Both asset variants check `native` while both serve the stored original.
  The `image` key covers PNG and SVG export.

- **Ruling (owner, 2026-12-02, TASK-101):** Every member who can open the board can read a
  stored preview. The original requires `native`, including when a missing preview falls
  back to original bytes. The uploader's browser makes the preview with a working longest
  edge of 1024 px (`ASSET_PREVIEW_MAX_EDGE`). The demo server validates the reservation's
  digest, byte count and supported image type. It trusts the uploader for the preview's
  pixels and resize, a known limit of the demo-grade backend (R-22).

- **Owner:** product.

### R-14 Design tokens

- **Source:** product p25 (Q-01), "a neutral dotted workspace and purple primary actions".
- **Revised:** `docs/design/tokens.json` and `docs/design/design-system.md`. Colours marked
  `measured` are exact pixel values from the mockups. Everything else is new.
- **Owner:** design.
- **Ruling:** the project owner, 2026-11-29, chose "Accept as working values" when asked how
  agents should treat these values for UI work. They are working values, not final design:
  code reads them from one place so that a later change is a token edit. The status stays
  `proposed` until design confirms them.

### R-15 Undrawn screens and states

- **Source:** product p25 lists eleven states to review. The mockups (p7, p8, p14 to p21) draw one:
  a selected object on a synced shared board.
- **Revised:** `docs/design/screens.md` specifies the remaining screens and states, keyed by
  feature-map ID.
- **Owner:** design.

### R-16 Toolbar grouping

- **Source:** product p5 (E-03) lists nine built-in object types. The tool rail in every mockup
  has seven icons.
- **Revised:** under [R-28](#r-28-whiteboard-guide-adoption), the creation dock groups Select,
  Sticky, Text, Shape, Pen, Connector, Comment and More in that order. Shape groups rectangle,
  ellipse and diamond. More holds Hand and less frequent creation tools, including Image,
  Section and host-provided plugin objects. See the [creation dock](../design/design-system.md#creation-dock-r-16).
- **Owner:** design.

### R-17 Draft contracts

- **Source:** arch p26 lists the engineering package. It was not supplied (`docs/review.md` F-01).
- **Revised:** a v1 contract set written from the prose. Its TypeScript declarations now live
  in the packages (R-23). `contracts-draft/` holds the rest: eight JSON Schemas, the TR-46 scene and six-frame exchange, a Kanban manifest,
  PostgreSQL DDL and an OpenAPI document. `contracts-draft/verify.test.ts` validates the fixtures
  and keeps declarations and schemas in step. Guide: [contracts.md](contracts.md).
- **Limits:** every name is tagged as sourced with a page, or as draft. Arch p17 does not
  give HTTP bodies. Product p24 gives the contents of the board and session responses at product
  level; bodies are drafted from it for the operations the shared adapter calls, and the rest are
  left open. `contracts/` stays
  reserved for the original package, which replaces this draft if it appears.
- **Owner:** architecture.

### R-18 Recovery transitions

- **Source:** arch p13, p14 and p18 give the steady-state rules. They do not say what happens
  when two submissions of one id race, when frames from an old epoch arrive late, or when a
  checkpoint already contains a transaction the client still holds as pending.
- **Revised:**
  1. **Receipt check inside the lock.** After taking the room lock, the server rechecks live
     authorization and looks the receipt up again before expanding. A matching receipt returns
     its stored result. Different content under the same id returns `ID_REUSE`. If a unique-key
     race still occurs, the loser rolls back and re-reads the winner's receipt. The losing
     attempt never publishes and never advances the projection.
  2. **Watermarks are pairs.** Clients compare `(epoch, seq)`, never `seq` alone. "Ignore
     duplicate seq values" applies within one epoch.
  3. **Epoch barrier.** On an epoch change the client at once moves old pending overlays and
     text bindings into drafts. Checkpoint fetches and buffered frames carry the handshake
     generation they belong to, and a superseded response is discarded. An old receipt may
     record a historical outcome and cannot change the new projection.
  4. **Online only after ready.** The client becomes online when the matching checkpoint and
     the contiguous prefix through `ready` are applied (arch p13).
  5. **Checkpoint reconciliation.** When a checkpoint is installed, each pending transaction
     with an accepted receipt in that epoch at or below the checkpoint's `seq` has its
     speculative layer removed without being applied again, and its receipt settles. A pending
     transaction with no known outcome is resent under its original id to learn it. The rest
     replay in dependency order afterwards. A checkpoint from another epoch proves nothing.
- **Owner:** architecture.

### R-19 Undo validation

- **Source:** arch p15, "Restore a field only while the target transaction remains its last
  writer."
- **Revised:** an undo is an ordinary change once its eligible subset is known. It passes
  authorization and `validateFinal` before commit. An undo that would break a domain rule (moving
  a card back into a column that is now full under a hard WIP limit) is skipped with that reason.
  The members of an indivisible group, `pose` or `parentId` with `order`, are restored together or
  not at all.
- **Owner:** architecture.

### R-21 Capability matrix

- **Source:** arch p11 names the capabilities and says panels explain unavailable actions.
- **Revised:** the matrix in [contracts.md](contracts.md#capabilities) states, for each
  capability, what it gates, what the user sees without it, and whether the local adapter has
  it. Adapter capabilities are separate from the room's export policy (R-09): `export` says the
  adapter can produce files, the policy says who may.
- **Owner:** architecture and product.

### R-23 Where the draft declarations live

- **Source:** arch p26 lists `model.d.ts`, `sdk.d.ts`, `react.d.ts` and `http.d.ts` as files of
  the engineering package. Arch p4 lists the modules and does not say which one holds the wire
  and HTTP types.
- **Decided by the owner, 2026-11-28:** the draft declarations move into the packages (OD-13).
- **Revised, the placement:** each declaration goes to the lowest package that everything needing
  it may import, with the boundary table unchanged.
  - `model`: scene types, and also roles, capabilities, problems, `Result`, operations, `Txn`,
    WebSocket frames, `Checkpoint`, the HTTP operation table and bodies, and `ExportPolicy`.
  - `rules`: `DomainRules`, `RulePlan`, `ShapeDefinition`, geometry, ports and field access.
  - `session`: `Adapter`, `Session`, `Receipt` and the ports. It now compiles with the DOM
    library for `Blob` and `AbortSignal`.
  - `editor`: `Editor`, commands, tools, `Registry`, `Plugin`, `Manifest`.
  - `react`: provider props, presentation registry, hooks. `local`: the IndexedDB layout.
- **Alternative:** a `@blanco/protocol` package for the wire and HTTP types, importable by the
  server, the worker and the shared client. It keeps `model` to the document alone and costs one
  more package and three new rows in the boundary table.
- **Not moved:** the typed inputs of the eight domain commands stay in `contracts-draft/` until
  the seven other plugin workspaces exist.
- **Owner:** architecture.

### R-24 Structural apply and its problem codes

- **Source:** arch p9 lists what each operation does and when it is rejected ("Rejected on a
  lock, missing parent or cycle"). Arch p15 adds "Deletion prevails over subsequent updates to a
  missing object. Tombstones and epochs prevent resurrection." Arch p17 names four problem codes
  and the draft added ten more (R-17) without saying which rejection uses which.
- **Revised:** applying operations to a scene is split in two.
  - `@blanco/model` applies the structural operations in order, atomically, and returns the new
    scene, the affected ids and the inverse operations. It knows nothing about shapes, field
    classes, ports or domain rules. `domain.run`, `history.undo` and `history.redo` must be
    expanded before they reach it. `text.edit` needs an injected text engine.
  - `@blanco/rules` runs the shared pipeline around it: expansion, field classes, port validity,
    endpoint disposition on deletion, and `validateFinal`. Client and server call the same code
    (hard rule 10).
- **Problem codes used by the structural apply:**

  | Case                                                                                                 | Code             |
  | ---------------------------------------------------------------------------------------------------- | ---------------- |
  | More operations than the limit                                                                       | `TOO_LARGE`      |
  | Malformed operation, unexpanded operation, id already in use, node still has children or bound edges | `VALIDATION`     |
  | Target or parent never existed                                                                       | `NOT_FOUND`      |
  | Target, parent or new id is tombstoned                                                               | `DELETED`        |
  | Locked node, parent cycle                                                                            | `RULE_VIOLATION` |
  | `text.replaceIf` hash does not match                                                                 | `CONFLICT`       |

  None of these is retryable. `ID_REUSE` stays reserved for a reused transaction id (arch p14).

- **Absence is the default (TASK-03 review).** An absent `locked` and `locked: false` are one
  state, and an absent text key and an empty string are one state. The structural apply stores
  the absent form: `node.lock` with `false` deletes the property, and a text operation whose
  result is `""` deletes the key. Data that arrives with the explicit form is kept as it is until
  an operation touches it (hard rule 11). Inverse operations restore the input exactly up to this
  equivalence, so no inverse needs to delete and re-add a subtree.
- **Known types (TASK-04 review).** A node type is known when a `ShapeDefinition` with that
  `type` is registered. An edge type is known when a `DomainRules` owns its namespace (R-10),
  because `ShapeDefinition` describes nodes only. Built-in edges such as `core.connector` are
  owned by the built-in `core` rules. Raw `field.set` on a known edge is not classed by field
  access; the owning rules' `validateFinal` enforces edge invariants.
- **Callback errors.** A plugin callback that throws is a bug, not a rejection: the pipeline and
  the structural apply re-throw it. Only a returned `Result` failure becomes a problem.
- **Locks are inherited (TASK-25 review).** A node is locked when it or any ancestor has
  `locked`. Every operation that changes a locked node fails with `RULE_VIOLATION`, and so does
  adding a child under a locked node or moving a node into or out of one; `node.lock` on the node
  itself is the only exception (E-02 "Locked objects can be inspected and unlocked", E-06 "lock
  sections"). This supersedes "Adding a child to a locked parent is allowed" in TASK-03.
- **Inverse size.** An inverse can need more operations than the forward transaction (undoing
  `node.add` of a locked node is an unlock and a remove), at most two per forward operation.
  A caller replaying an inverse passes `maxOps` of twice the forward limit.

- **Settled by:** the original package's problem table, if it has one.

### R-26 Close codes and retryability

- **Source:** arch p17 gives `Problem.retryable` and arch p18 gives the room frames. Neither says
  which WebSocket close codes the server sends or what a client does after an `error` frame or a
  close. The reference code had one default (`false`) with per-call exceptions, and the shared
  client treated every close as a reconnect.
- **Revised:**
  1. **One default table.** `PROBLEM_RETRYABLE` next to `PROBLEM_CODES` in
     `packages/model/src/wire.ts` gives each code's default retryability. The server problem
     builder uses it unless the caller passes an explicit value. The shared client's local
     `failure` helper uses the same table.
  2. **Explicit values win.** A `Problem` frame carries the value the builder chose. The client
     acts on the frame's `retryable`, not on the code, for `error` and `reject` frames.
  3. **Close codes.** `1001` means the server is shutting down; the client reconnects with
     backoff. `1008` means a terminal policy, auth, permission or protocol problem; the reason is
     the problem code, or `Access removed` after `role.changed { role: null }`. `1011` means a
     retryable problem ended the connection; the client reconnects with backoff. The server sends
     the `error` frame before either problem close.
  4. **Per-code socket actions.** The contract in
     [sync-and-server.md](sync-and-server.md#close-codes-and-retryability-r-26-draft) records the
     next step for every code: reconnect, re-authenticate, go read-only, isolate and resync, or
     stop and show.
  5. **Incompatible version never reconnects.** The client stops and asks for an update; retrying
     the same protocol cannot succeed.
- **Reason:** the server and client disagreed about retryability and the client would reconnect
  forever after a permanent close. One table makes the two sides agree and makes adding a code
  without a default a type and test failure.
- **Owner:** architecture.

## Provisional

Each of these would be settled by a file in the missing engineering package. None is enforced by
lint or listed as a hard rule.

### R-10 Domain command IDs

- **Source:** arch p20 names `blanco.kanban.move`. Arch p20 and p21 name the other seven without a
  vendor prefix. Arch p10 requires namespaced commands.
- **Revised:** reference plugins use `blanco.<plugin>.<verb>`.

  | Plugin | Command                                                                                                                              |
  | ------ | ------------------------------------------------------------------------------------------------------------------------------------ |
  | U-01   | `blanco.org.reparent`                                                                                                                |
  | U-02   | `blanco.workshop.vote`                                                                                                               |
  | U-03   | `blanco.kanban.move`                                                                                                                 |
  | U-04   | `blanco.architecture.connect`                                                                                                        |
  | U-05   | `blanco.flow.insertStep`, and `blanco.flow.setLane` (draft: moves an activity between lanes keeping its responsible role consistent) |
  | U-06   | `blanco.sequence.reorder`                                                                                                            |
  | U-07   | `blanco.rack.mount`                                                                                                                  |
  | U-08   | `blanco.fab.placeEquipment`                                                                                                          |

- **Settled by:** `domains.schema.json`.

### R-11 Order keys

- **Source:** arch p5, "Sort order keys as ASCII strings and break ties by id. Rebalance in one
  authoritative transaction." Arch p16 uses the key `h`.
- **Revised:** fractional indexing over the alphabet `0-9a-z`.
  - A key is a non-empty string over that alphabet that does not end in `0`.
  - The key between two neighbours is the shortest string strictly between them.
  - The first key in an empty parent is `h`, the midpoint digit. This is consistent with the key
    `h` on arch p16, which does not show how that key was generated.
  - Comparison is bytewise, never locale-aware.
  - Among equally short candidates, the last digit is the middle of the digits that are allowed
    in that position, rounding down. "Allowed" excludes `0` and any digit that would put the key
    at or beyond a neighbour. Worked cases: between `a` and `b` the key is `ai`; after `h` it is
    `q`; before `1` it is `0i`; between `a` and `a1` it is `a0i`. The empty-parent key `h` is a
    stated exception to this rule, kept to match arch p16. Two implementations need not agree on
    this choice: the authority accepts any free key that lies between the named neighbours.
  - Equal keys are legal (two clients can both insert first into an empty parent) and sort by
    id. No key lies strictly between two equal keys.
  - The client always proposes a key in `node.place.order`, as on arch p16, and may name the
    neighbours it means in `between`.
  - The authority accepts the proposed key when it is free and lies between the named
    neighbours. Otherwise it chooses a key itself, rebalancing that parent's children if the gap
    is empty or the key would exceed 32 characters, and writes the result into the normalized
    ops of the commit (arch p18). The client learns the outcome from the commit, not from the
    ack. A rebalance is expanded by the server, so it is not bound by the 100-operation limit
    on client transactions.
  - A rebalance touches the children of one parent only. If the normalized commit would still
    exceed the 512 KiB frame limit (arch p18), the server does not send it as a `commit` frame.
    It stores a checkpoint at that `seq` and sends `reset` and `ready` to every member, which is
    consistent with "Use HTTP snapshots for larger documents" on arch p18. A `reset` sent to
    members who are already online is new behaviour in this draft; the source uses it during
    the handshake. The submitter still receives its
    `ack`, and a client reconnecting from an older watermark is given the same checkpoint. The
    commit stays one atomic step in the log.
  - If a named neighbour no longer exists or has left the parent, the authority places the node
    at the end of the parent.
- **Settled by:** `model.schema.json` and the example scene.

### R-12 Yjs granularity

- **Source:** arch p15, "Yjs uses an isolated shared document/named text per named field. base
  holds the encoded state vector." And, "Commit only after checking field confinement."
- **Revised:** one Yjs document per text field, addressed by `(nodeId, partId, field)`, or by
  `(edgeId, field)` for an edge label in the draft contracts, holding a single text type.
  - `base` is that document's state vector. `data` is an update for that document only.
  - Field confinement holds by construction and is still validated on the server.
  - Deleting a node drops its live field documents. The tombstone is authority metadata outside
    Yjs and is kept in its own retained record, so it survives log compaction (arch p19).
    Deduplication receipts are likewise kept independently of prunable commit bodies.
  - Dropping live field documents does not discard engine state held by retained checkpoints.
  - A checkpoint stores engine state as a map from field address to encoded document.
  - A field that has text but no engine state yet (for example one created by `node.add`) is
    seeded the same way on every side: a fresh document whose client ID comes from the shared
    pure function in `@blanco/model`, with one insert of the whole text at index 0. Without a
    common seed, the first edit references history the other side never saw (TASK73-V01). `[draft]`
  - The document holds one text root with string content only; anything else is rejected
    (TASK70-V01).
- **Reason:** small state vectors, lazy loading of fields that are not being edited, and no shared
  document whose history grows with every field on the board.
- **Cost:** more engine objects in memory for boards with many open editors.
- **Settled by:** the checkpoint schema.

### R-13 Epoch and sequence numbering

- **Source:** arch p18, "On first open, epoch=0 and since=0 request a baseline." Arch p19, restore
  creates "a private checkpoint at seq=0 in a new epoch".
- **Revised:**
  - Room epochs start at 1. Epoch 0 never exists on a server and means "no baseline" in `hello`.
  - Within an epoch, `seq=0` is the checkpoint the epoch starts from. The first commit is `seq=1`.
  - `since=0` with a non-zero epoch means "I have that epoch's checkpoint and no commits".
- **Settled by:** `client-frame.schema.json`, `server-frame.schema.json` and `storage.sql`.

### R-20 Local store layout

- **Source:** arch p12 names the IndexedDB partitions and their purpose.
- **Revised:** object stores, keys and indexes are declared in `packages/local/src/store.ts`
  and summarised in [contracts.md](contracts.md#local-store).
- **Settled by:** the original package, if it defines the local schema. The spec text does not.

## Points reviewed and left as the source has them

| Finding                    | Why no revision                                                                           |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| F-07a `richTextMerge`      | Arch p11 defines it as plain-text merge. The name is misleading, the definition is clear. |
| F-07f presence expiry      | "About 30 s" is a reference default (arch p18). Implement as a named constant.            |
| F-07g performance targets  | Both documents call them proposed targets (product p26, arch p24).                        |
| F-07h local practice round | Arch p20 allows voting "in an explicitly local practice round".                           |
