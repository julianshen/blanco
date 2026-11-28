# Architecture: client side

Source: `docs/source/Blanco_Software_Architecture_and_Interfaces_EN.pdf`. Page numbers are that
file's. Sync protocol, server, storage and operations are in
[sync-and-server.md](sync-and-server.md).

## Topology (p2)

```
Plugins and commands     Desktop and phone UI
            \               /
        Editor / document projection
            /               \
   Local adapter          Shared adapter
   (IndexedDB)            (pending queue and replay)
                              |
              WS / room transactions     HTTP / rooms and assets
                        \                  /        \
                    PostgreSQL                  Object storage
              (commits, receipts, snapshots)    (verified assets)
```

- The frontend depends on `Session`. Each adapter manages its own data lifecycle.
- Single-user deployment: a static site and a local database. No backend.
- Shared reference deployment: same-origin static frontend, modular Node.js/TypeScript service,
  PostgreSQL, S3-compatible object storage. HTTP, WebSocket and background delivery can run in one
  process.

## Decisions

| ID                              | Choice                                                                                                                                                            | Consequence                                                                                             | Page |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---- |
| ADR-01 Authority and projection | The durable commit sequence is authoritative for a shared room. Pending transactions are overlaid locally. The local database is authoritative for a local board. | The projection must be reproducible after rejection, reconnection or restore.                           | p3   |
| ADR-02 Rendering                | React and Konva, DOM input overlays, independent SVG and PNG export.                                                                                              | Accessibility, export and fonts must be handled across DOM, images and plugin views.                    | p3   |
| ADR-03 Collaboration            | Ordered semantic transactions for structure. Yjs for concurrent text. OT and other engines can supply adapters.                                                   | Room rules stay enforceable. The service needs authoritative validation and private engine checkpoints. | p3   |
| ADR-04 Persistence              | Commit, author, deduplication receipt and notification outbox in one DB transaction. Binary assets staged in object storage first.                                | Enables replay, personal undo and recovery. Needs orphan-asset cleanup and history compaction.          | p3   |
| ADR-05 Plugin execution         | Allowlisted frontend plugins supply views. Trusted server-side versions implement permissions and rules that affect shared data.                                  | Missing plugins, engine upgrades and host compatibility need explicit fallbacks.                        | p3   |

## Modules (p4)

| Module                     | Owns                                                                                                          | May depend on                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `model`, `geometry`        | Document types, transforms, bounds, ports, version validation, pure functions                                 | Data contracts and numerical utilities only. Reusable on the server.          |
| `editor`, `rules`          | Per-view camera, selection, focus, tool state machine. Command expansion, domain operations, validation.      | `model`, `geometry`, the `Session` interface. No browser-global singleton.    |
| `react`, `konva`, `export` | Provider, selector hooks, Canvas, replaceable panels. Spatial index, hit testing, layers, export.             | Editor and plugin view interfaces. DOM and Konva instances are isolated.      |
| `local`, `shared-client`   | Session, cache, acknowledgment, connection, pending queue, text bindings, assets, presence                    | Model, storage and transport ports. No React.                                 |
| `plugins`, `demo`          | Eight reference plugins, seed files, static site                                                              | Public registry, commands and panel API only.                                 |
| `server`, `worker`         | Identity, rooms, authorization, transactions, versions, assets, audit. Outbox, snapshots, garbage collection. | Trusted rules, database, object store. Never plugin code supplied by clients. |

This is the source table. The working table adds a `session` module and a plugin `./rules`
subtree, and widens three rows (R-05, R-06, R-07, R-08 in [revisions.md](revisions.md)). The
revised table is what `tools/eslint/policy.js` enforces.

### Instance lifecycle (p4)

- Each mount creates an `Editor` and a `ViewState`. Several editors can share one `Session`.
- On unmount the provider disposes of its own subscriptions, tools and camera. The session owner
  closes the `Session`. Repeated `close` calls are safe.
- Each document has one authoritative projection and one persistence channel.
- Shortcuts bind to the focused root. Text editing and IME take precedence.
- Every subscription returns an unsubscribe function.
- Subscribe to a single object ID to avoid repainting the board. The React adapter uses stable
  snapshots and `useSyncExternalStore`.

## Document model (p5)

- **Scene:** `format=blanco`, `version=1`, `id`, `title`, `nodes`, `edges`, `assets`.
- **SceneNode:** stable `id`, `type`, plugin version `v`, `parentId`, `order`, `pose`, `props`,
  `texts`, `assetIds`.
- **Pose:** `x`, `y` are the unrotated top-left corner in parent coordinates. `w` and `h` are
  positive. `r` is clockwise rotation in radians around the local centre.
- **Transforms:** compose child to parent to world as affine transforms. On reparenting, invert
  the new parent's transform so world placement is preserved.
- **Camera:** `screenCss = world × zoom + cameraOffset`. Subtract the container's top-left from
  input first. DPR applies to the backing canvas only.
- **Hit tolerance:** given in CSS pixels. Divide by zoom before transforming to local space.
- **Order:** keys are ASCII strings sorted bytewise, ties broken by `id`. Rebalancing happens in
  one authoritative transaction. Key generation is not specified. Provisional scheme: R-11.
- **Edge endpoints:** `a` and `b` are world points or `bound(target, portId, fallback)`. On
  deletion, domain rules either free the endpoint or remove the relationship.
- **Text:** ordinary text lives in named `texts` fields, addressed by `nodeId`, `partId`, `field`.
- **Parts:** stable `partId` values. An array index is never a permanent port identity.
- **Indexes:** `byId`, parent to children, target to edges, asset to references, spatial.
- **Validation after schema:** duplicate IDs, unknown references, cycles, non-finite coordinates,
  invalid ports.

### Versioning (p5)

Five things version independently: file format, plugin data, SDK major, sync protocol, room epoch.

- Unknown plugin data shows a bounds placeholder and keeps every original field, relationship and
  asset.
- An unknown major file version offers the original file and a read-only summary.
- A portable file holds visible text. A sync baseline also holds engine checkpoints. Reimport
  creates a new room, identity and causal baseline. A portable file can never be the reconnect
  snapshot of an existing room.

## Native file (p6)

`.blanco` is a ZIP archive.

- `scene.json` at the root, UTF-8, conforming to `scene.schema.json`.
- Asset bytes at `assets/{sha256}`. Identical content shares storage. The directory is omitted
  when there are no assets.
- **Import:** limit decompressed size, entry count, paths and duplicate names. Check each SHA-256,
  size and media type. Stage first, then publish one new local board after full validation. An
  error leaves the original board untouched.
- **Publish shared copy:** create an empty private room, reserve and upload assets until ready,
  then `POST /import` in the board's scope. The service commits once. Invitations are enabled
  after success.
- **Export:** native export keeps all portable data. PNG and SVG cover board, section or
  selection, without cursors, handles or text overlays. Text is generated from the document or the
  plugin exporter.
- **Fallback:** list affected objects when assets are unavailable or an SVG exporter is missing.
  Offer waiting, bitmap substitution, placeholders or cancel.

### Reference limits (p6)

| Limit                    | Value   |
| ------------------------ | ------- |
| One PNG, JPEG or WebP    | 25 MiB  |
| Assets per room, initial | 250 MiB |
| Decompressed archive     | 300 MiB |
| Archive entries          | 10,000  |

Hosts can set tighter limits and must show them before import.

- Local blobs and references persist first. An interrupted shared upload keeps its `objectId` and
  retry state. A document transaction that references an unready asset stays in the pending queue.
- Asset garbage collection computes reachability from current documents, snapshots and historical
  versions, and rechecks before deleting.

## Rendering and input (p7)

- The Stage is viewport-sized. The primary shape layer and the interaction overlay are separate.
  Decorative elements do not listen for events.
- Visible bounds come from an R-tree query. Edited nodes and captured pointers are always kept.
- Update the shared camera transform first. Coalesce pointer events into one preview per frame.
  Release commits one atomic transaction.
- Render summaries when zoomed out and full detail when editing. Reclaim images and DOM outside
  the viewport.
- **Tool states:** `idle → pointing → dragging | connecting | selecting → commit | cancel`.
  `pointercancel`, tool switches and view disposal cancel cleanly. Intermediate drag frames stay
  out of history.
- **IME:** use a DOM `input`, `textarea` or editor. `compositionstart` creates a draft and
  relative anchors. `compositionend` produces one text operation. A remote move of the card must
  not remount the input component: key it by object ID and field (p16).
- **Touch:** tap source then target to connect. Nudge or type coordinates. "Move to" for Kanban.
  Bottom sheets fit around the keyboard and safe areas.
- **Measurement:** input to next visible feedback, frame interval and visibility on another device
  are measured separately.

## SDK contract (p8)

| Call                           | Behaviour                                                                                                                                                                                                         |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Adapter.open`                 | Resolves board identity, role and initial state. Returns `Session` or `Problem`. An `AbortSignal` cancels and releases resources.                                                                                 |
| `Editor.execute`               | Runs a named command with JSON input. View-only commands may return no receipt. Writes return a `Receipt`. The server revalidates.                                                                                |
| `Session.submit`               | Returns `Result<Receipt>` synchronously. `receipt.local` separates local persistence from volatile state. `settled` resolves to the authoritative `seq` and outcome, or a rejection. Offline it can stay pending. |
| `snapshot` / `subscribe`       | Confirmed state plus the pending overlay. `seq` is the last contiguous authoritative sequence. `pendingIds` lists speculative work. `subscribe` reports affected IDs and returns an unsubscribe function.         |
| `text` / `assets` / `presence` | Text bindings expose relative anchors and `replace`. The asset port stages, confirms and reads. Presence is optional and never authoritative.                                                                     |
| `resources.call` / `subscribe` | Uses `http.d.ts` operation IDs for comments, versions, invitations. Notifications carry type and ID only: refetch the resource.                                                                                   |
| `close` / `dispose`            | `Editor.dispose` releases the view. `Session.close` protects pending local state and closes the connection. Outstanding receipts resolve to `UNAVAILABLE`. Reopening resumes with the original transaction IDs.   |

- `useShape(id)` preserves references for unchanged objects. `useSelection()` subscribes only to
  view state.

## Commands (p9)

Default command IDs are `core.*`. Plugin command naming: R-10 (provisional). Every write goes through the Session receipt, ACL and error
model. The authority enforces persistent shape locks.

| Task                              | Data operation                                                                                                                                   |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Select, navigate                  | Changes `ViewState` only. Available to read-only users.                                                                                          |
| Text, stickies, ink, shapes       | `node.add` with namespace, default dimensions and a stable ID. Strokes are simplified in world space and committed on release.                   |
| Group, align, order               | Create a container, reparent children or update pose and order in one transaction. Rejected on a lock, missing parent or cycle.                  |
| Copy, delete, connect             | Copy remaps references across the subgraph. Delete follows plugin endpoint rules. `edge.put` checks source, direction, target and port validity. |
| Assets and fields                 | `asset.attach` registers a ready asset. `node.assets` records references. `field.set` and `field.unset` change only props the plugin permits.    |
| Sections, search, present, export | Sections are portable nodes. Search index, playback cursor and filters are projections.                                                          |

Operation names seen in the spec: `node.add`, `node.place`, `node.assets`, `edge.put`,
`asset.attach`, `field.set`, `field.unset`, `text.edit`, `text.replaceIf`, `domain.run`. The full
list is in the missing contracts (`docs/review.md` F-01).

- An oversized action previews its batch count and undo scope.

## Plugins (p10)

| Surface           | Requirement                                                                                                                                                                                                                                              |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manifest          | `id`, `version`, `sdkMajor`, `shapeTypes`, `commands`, `requires`, `optional`. Types and commands are namespaced. Schema and collisions are checked before `activate`.                                                                                   |
| `ShapeDefinition` | `defaults`, `validate`, `migrateOne`, `geometry`, `accessibleName`, optional `exportSvg`. Bounds enclose visible content. Ports report stable IDs and local coordinates. Paint through `PaintPort` or register a dedicated view.                         |
| Registries        | `Registry` registers shapes, tools and commands. `PresentationRegistry` registers React views, desktop panels and phone sheets. Every registration returns a cleanup function. Tools tolerate cancellation and repeated disposal.                        |
| `DomainRules`     | A trusted, pinned version. `authorizeAndExpand` turns `domain.run` into replayable operations. `validateFinal` checks the resulting state. A `RulePlan` may include room-private writes saved atomically with the commit. Only public ops are broadcast. |
| Field classes     | Each field is generally writable, command-only or read-only. A raw `field.set` cannot bypass vote, WIP or rack rules.                                                                                                                                    |
| Missing pieces    | Missing UI gives a raw-data placeholder. Missing rules block creation and mutation of that type.                                                                                                                                                         |
| Migrations        | Trial each one-version migration per object. Validate the whole staged document before switching. Shared upgrades use a new epoch and snapshot. A room runs one rules version at a time.                                                                 |

**Required fixture:** add two fields to an ER table, attach edges, rename and reorder the fields.
Edges still target the same fields. Connect ports with two taps on a phone. Remove the plugin, edit
another object, save, reinstall. Original data and ports are restored.

## Adapters (p11)

- **Required of every adapter:** stable IDs, immutable scene, a contiguous confirmation watermark,
  cancellable subscriptions, permissions, errors.
- **Shared adapters also define:** rejection, retry, personal undo, reconnect watermarks.
- Unsupported features are disabled through capability declarations, and panels explain why.
- **Yjs text:** `richTextMerge` in v1 means concurrent merge of UTF-8 plain text in one field.
- **OT text:** map relative anchors to indices and versions. Transform local operations against
  later accepted ones before submission. Reject untransformable deletes and stale history.
- **No merge:** `text.replaceIf` compares `expectedHash` with the SHA-256 of the whole current
  UTF-8 text. Match replaces. Otherwise `CONFLICT`, and the draft is kept.
- **Replacing an engine:** move the portable scene, seal the old epoch, resolve pending work and
  drafts, save a checkpoint, compare the canonical digest. New-engine transactions are accepted
  only in the new epoch.
- An SDK display identity cannot raise permissions. A client-generated success receipt is never
  server confirmation.

## Local storage (p12)

IndexedDB partitions:

| Partition                  | Purpose                                                                                                                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `boards`, `nodes`, `edges` | Local checkpoints, projections, versions. Each confirmed operation commits together with `head`. An abort returns `QUOTA` or `UNAVAILABLE`.                                           |
| `journal`, `outbox`        | Commands and dependencies keyed by `boardId`, epoch and transaction ID. Written atomically before "saved" is shown. Reused for crash recovery and shared-upload deduplication.        |
| `assets`, `drafts`         | Blobs and digests, unfinished text, failed uploads. Drafts are isolated by board, user, object and field.                                                                             |
| `leases`, `settings`       | One writer tab per board, with monotonically increasing fencing tokens. A second tab opens read-only or creates a copy. After an expired-lease takeover the old writer is fenced out. |

- "Ready offline" shows only when the full cache manifest, required plugins and preloaded fonts
  are ready. Caches used by older tabs are kept until those tabs close.
- Reopen from the latest snapshot and replay local records and drafts in order.
- "Saved" is reserved for durable writes. If storage is unavailable, show "This tab only".
- Publishing a local board creates a new `boardId` and preserves internal references.

## Canonical digest (p24)

Used for convergence tests, snapshot verification and engine replacement.

1. Exclude camera, presence, caches and engine internals.
2. Sort nodes, edges and assets by ASCII ID.
3. Recursively sort object keys by UTF-16 code unit.
4. Serialize numbers as ECMAScript `JSON.stringify` does.
5. Preserve the order of semantic plugin arrays.
6. SHA-256 of the UTF-8 bytes.
