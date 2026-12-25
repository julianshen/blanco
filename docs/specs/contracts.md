# Draft contracts guide

Working draft, 2026-11-28. Revisions R-17, R-20 and R-21 in [revisions.md](revisions.md).

The draft is a v1 contract set written from the specification prose because the
engineering package named on arch p26 was not supplied. It is **not** that package. If the
original appears it goes in `contracts/` and replaces this draft.

Every declaration is tagged in its doc comment or schema `description`:

- `[arch pN]` or `[product pN]`: the name or rule is on that page.
- `[draft]`: the spec requires the concept and does not give this name or shape.

## Files

The type declarations live in the packages that own them (OD-13, R-23). `contracts-draft/` keeps
the schemas, fixtures, SQL, OpenAPI document and the test that holds them together.

| File                                            | Stands in for (arch p26) | Contents                                                                                                                                                                                                                                                                                |
| ----------------------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/model/src/scene.ts`                   | `model.d.ts`             | `Scene`, `SceneNode`, `SceneEdge`, `Endpoint`, `SceneAsset`, text addresses, limits                                                                                                                                                                                                     |
| `packages/model/src/wire.ts`                    | frame schemas            | Roles, capabilities, problem codes, operations, `Txn`, frames, `Checkpoint`                                                                                                                                                                                                             |
| `packages/model/src/http.ts`                    | `http.d.ts`              | Operation table with minimum roles, idempotency and the drafted bodies                                                                                                                                                                                                                  |
| `packages/model/src/result.ts`                  | part of `sdk.d.ts`       | `Result`, `Cleanup`, `ExportPolicy`                                                                                                                                                                                                                                                     |
| `packages/rules/src/contracts.ts`               | part of `sdk.d.ts`       | `DomainRules`, `RulePlan`, `ShapeDefinition`, geometry, ports, field access                                                                                                                                                                                                             |
| `packages/session/src/contracts.ts`             | part of `sdk.d.ts`       | `Adapter`, `Session`, `Receipt`, `Settlement`, text, asset, presence and resource ports                                                                                                                                                                                                 |
| `packages/editor/src/contracts.ts`              | part of `sdk.d.ts`       | `Editor`, `CreateEditor`, view state, commands, tools, `ToolContext`, `Preview`, `Registry`, `Plugin`, `Manifest`                                                                                                                                                                       |
| `packages/react/src/contracts.ts`               | `react.d.ts`             | `BoardProviderProps`, `PresentationRegistry`, hooks                                                                                                                                                                                                                                     |
| `packages/local/src/store.ts`                   | not in the package list  | IndexedDB stores, keys, write groups                                                                                                                                                                                                                                                    |
| `contracts-draft/src/domains.ts`                | `domains.schema.json`    | Typed inputs of the eight domain commands. Stays here until the other seven plugin workspaces exist.                                                                                                                                                                                    |
| `contracts-draft/src/openapi.ts`                | tooling                  | Builds `openapi.json` from the operation table                                                                                                                                                                                                                                          |
| `contracts-draft/schemas/*.schema.json`         | the schemas              | JSON Schema 2020-12, shared definitions in `model.schema.json`. `http.schema.json` holds the drafted HTTP bodies.                                                                                                                                                                       |
| `contracts-draft/examples/scene.json`           | same                     | TR-46 initial state. The acceptance text prefix is inferred from the T3 result on arch p16, not given there.                                                                                                                                                                            |
| `contracts-draft/examples/move-card.ndjson`     | same                     | Six frames, `hello` to `ack`                                                                                                                                                                                                                                                            |
| `contracts-draft/examples/kanban.manifest.json` | same                     | Kanban plugin manifest                                                                                                                                                                                                                                                                  |
| `contracts-draft/storage.sql`                   | same                     | PostgreSQL DDL                                                                                                                                                                                                                                                                          |
| `contracts-draft/openapi.json`                  | same                     | Generated from the operation table                                                                                                                                                                                                                                                      |
| `contracts-draft/verify.test.ts`                | `verify.py`              | Imports the declarations from the packages. Validates fixtures and negative cases, and one TypeScript-typed sample of every operation, frame and drafted body against the schemas. Compares enumerations by name. It does not prove the two descriptions are equivalent field by field. |

Where each declaration sits follows from who must import it under the boundary table in
`tools/eslint/policy.js`:

- The server and the shared client share only `model`, `geometry` and `rules`, so the wire and
  HTTP types are in `model`.
- The server enforces field classes, port validity, validation and migration (arch p9, p10), and
  cannot import `editor`, so `ShapeDefinition` and its parts are in `rules`.
- Pure rules must name `Result`, and cannot import `session`, so `Result` and `Problem` are in
  `model`.
- `Engine` carries the wire identifiers `yjs-v1` and `ot-v1` (arch p11). They are strings in the
  protocol, not types from an engine library, so hard rule 2 holds.

To regenerate `openapi.json` after changing the operation table:
`WRITE_OPENAPI=1 npx vitest run contracts-draft`.

## What is drafted and what is still open

| Area        | Sourced                                                               | Draft                                                                             | Still open                                                                     |
| ----------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Scene       | Field list, pose rules, endpoint forms, asset storage (arch p5, p6)   | `locked`, `plugins`, key encoding of `texts`, edge `v`, `order`, `props`          | Per-plugin `props` shapes                                                      |
| Operations  | Ten names (arch p9 to p16)                                            | `node.remove`, `edge.remove`, `history.undo`, `history.redo`. All payload shapes. | Normalization rules the server applies before commit                           |
| Frames      | Frame names and the fields listed on arch p18                         | `engine`, `rulesVersion`, `actor`, `sessionId` on `welcome`. `at` on `commit`.    | Close codes, heartbeat interval                                                |
| Problems    | `QUOTA`, `UNAVAILABLE`, `ID_REUSE`, `CONFLICT`. The shape (arch p17). | Ten further codes and their HTTP status                                           | Which codes are retryable by default                                           |
| SDK         | Method names and behaviour (arch p8, p10)                             | Every signature                                                                   | `PaintPort`                                                                    |
| HTTP        | Resources, semantics, roles (arch p17)                                | Operation ids, exact paths, body field names (`schemas/http.schema.json`)         | Bodies other than board, session, state, import, asset reservation and restore |
| SQL         | Table names, keys named on arch p19                                   | Most columns                                                                      | None for the demo backend (R-22)                                               |
| Local store | Partition names and purposes (arch p12)                               | Keys, indexes, record fields, lease timings                                       | Migration between local versions                                               |

Text is addressed by node (`nodeId`, optional `partId`, `field`) or by edge (`edgeId`, `field`). The
edge form is draft: arch p11 names only the node form, and edge labels (product p5) need one.

`PaintPort` (arch p10) is not drafted. The prose says only that a plugin can "paint paths, text and
images via PaintPort". A plugin can register a dedicated React view instead, which is drafted.

## React integration (`@blanco/react`)

[draft] A host may pass `assertiveNotice?: string | null` to `BoardProvider`. A non-empty string occupies a reserved, control-free alert in that board’s notification lane alongside its two newest toasts. Text changes update the same alert. It stays until the host clears it with an empty string, null or omission, including across toast expiry and Escape.

### Photo attachment recovery [draft]

`PhotoAttachmentScope` shares a pending photo queue across panes using the same asset port.
`usePhotoAttachment` stages the chosen file for the original object and command. The originating pane presents recovery once. If that pane closes, a remaining pane on the same board presents recovery. Separate boards own separate queues.

On a shared board, “Dismiss photo” releases one staging claim locally, including offline. Other consumers, attached assets and pending transactions retain their assets. The server reservation and any stored bytes remain for server cleanup.

## Commands and the operations they produce

Built-in command ids use `core.*` (arch p9). The ids below are draft. Each row is one transaction
and one undo entry.

| Command                             | Input                                                       | Operations                                                        | Notes                                                               |
| ----------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------- |
| `core.node.create`                  | type, pose, initial props, optional `placement`             | `node.add`                                                        | Stable id generated by the client                                   |
| `core.node.move`                    | ids, delta                                                  | `node.place` per node with `pose`                                 | One transaction for the whole drag (E-02)                           |
| `core.node.reparent`                | id, parent, neighbours                                      | `node.place` with `between`                                       | The authority may replace the proposed key (R-11)                   |
| `core.node.delete`                  | ids                                                         | `node.remove`, then `edge.put` or `edge.remove` per affected edge | Endpoint disposition from `DomainRules.onTargetRemoved`             |
| `core.node.duplicate`               | ids                                                         | `node.add` and `edge.put` with remapped ids                       | External endpoints become free (E-06)                               |
| `core.group.create`                 | ids                                                         | `node.add` (container), `node.place` per child                    | Rejected on lock, missing parent or cycle                           |
| `core.group.dissolve`               | id                                                          | `node.place` per child, `node.remove`                             | World placement preserved (arch p5)                                 |
| `core.arrange.align`, `.distribute` | ids, mode                                                   | `node.place` per node                                             |                                                                     |
| `core.arrange.order`                | ids, direction                                              | `node.place` per node                                             |                                                                     |
| `core.lock.set`                     | ids, locked                                                 | `node.lock` per node                                              | Enforced by the authority (arch p9)                                 |
| `core.edge.connect`                 | endpoints, type                                             | `edge.put`                                                        | Port validity checked. Initial label text travels in `texts`.       |
| `core.edge.delete`                  | ids                                                         | `edge.remove`                                                     |                                                                     |
| `core.asset.insert`                 | staged asset id, pose                                       | `asset.attach`, `node.add`, `node.assets`                         | Held in the pending queue until the asset is ready (arch p6)        |
| `core.field.set`, `.unset`          | target, path, value                                         | `field.set`, `field.unset`                                        | Only fields the plugin marks writable                               |
| `core.text.edit`                    | address, range, text                                        | `text.edit` or `text.replaceIf`                                   | By `richTextMerge` capability                                       |
| `core.paste.stickies`               | lines, optional `at` and `visible`                          | `node.add` per line                                               | Count previewed. Split at 100 ops with one undo group (arch p24).   |
| `core.template.insert`              | fragment or template, position, optional `at` and `visible` | `node.add` and `edge.put` with remapped ids                       | One action (C-04). Split at 100 ops with one undo group (arch p24). |
| `core.history.undo`, `.redo`        | none                                                        | `history.undo`, `history.redo`                                    | Target is the caller's latest eligible transaction                  |
| `core.view.*`                       | varies                                                      | none                                                              | Camera, selection, follow. No receipt.                              |
| plugin commands                     | see `contracts-draft/src/domains.ts`                        | `domain.run`, expanded by `authorizeAndExpand`                    | Only the expanded public ops are broadcast                          |

Object fragments may include `sourceBoardId`. Duplicate, paste and template insertion remap links to copied nodes. An external node link survives when the source and destination board IDs match and the target still exists. Pasting from another board drops external node links. Legacy fragments without a source board ID also drop external node links. URL links travel with the object.

For `core.node.create`, optional `placement` is `"point"` for pointer placement or `"free"` for
keyboard placement. The pose uses the active group’s coordinates (world coordinates at the
root). At the root, the object’s centre determines its destination section. A newly placed section
stays at the root. Free placement searches for an unoccupied spot within the chosen section and
overlaps at the requested centre if the section is full. Omitting `placement` uses the supplied
pose in the active group.

For clipboard placement, `at` is the desired world-space centre `{ x, y }`. The optional world
bounds `visible` (`minX`, `minY`, `maxX`, `maxY`) identify the usable view for the free-spot
search. A section’s bounds constrain plain-text stickies placed inside it. For a fragment,
an explicit `position` anchors its top-left corner.

## Capabilities

R-21. Adapter capabilities say what the adapter can do. They are separate from the room's export
policy (R-09), which says who may.

| Capability      | Gates                                                          | Without it                                                                                             | Local adapter                           |
| --------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| `presence`      | Avatars, cursors, follow, remote-editor labels                 | Hidden. No explanation needed.                                                                         | No                                      |
| `history`       | Undo, redo and the activity list                               | Undo and redo are disabled with the reason. The activity list is hidden.                               | Yes (product p12)                       |
| `comments`      | Comment tool, pins, thread panel                               | Tool hidden. Imported threads are not shown. They stay in the document and are written back on export. | No                                      |
| `assets`        | Image insert, attachments                                      | Image tool disabled with the reason                                                                    | Yes                                     |
| `offlineQueue`  | Editing while disconnected                                     | Board becomes read-only when the connection drops, with the reason                                     | Not applicable. Always durable locally. |
| `sharedVoting`  | Server-timed rounds with shared budgets                        | Voting offers a local practice round only (U-02)                                                       | No                                      |
| `export`        | PNG, SVG and native export                                     | Export entry disabled with the reason                                                                  | Yes                                     |
| `richTextMerge` | Concurrent merge of plain text: `text.edit` with engine deltas | Text uses `text.replaceIf`. A conflict keeps the draft and shows the newer text.                       | Not applicable. Single writer.          |

Shared voting and role administration always need a connection (arch p11).

Named versions and restore have no capability of their own in the arch p11 list, although product
p12 mentions "versions" among the things a shared adapter may declare. In this draft they are
available when the session has a `resources` port that answers the version operations.

## Local store

R-20. Declared in `packages/local/src/store.ts`.

| Store          | Key                                  | Holds                                                      |
| -------------- | ------------------------------------ | ---------------------------------------------------------- |
| `boards`       | `boardId`                            | Title, origin, epoch, head, local sequence, versions       |
| `nodes`        | `boardId, id`                        | One record per node. Index by parent.                      |
| `edges`        | `boardId, id`                        | One record per edge                                        |
| `journal`      | `boardId, epoch, txnId`              | Applied transactions with undo data. Index by local order. |
| `outbox`       | `boardId, epoch, txnId`              | Transactions awaiting the authority, bound to an actor     |
| `assets`       | `boardId, assetId`                   | Blob, preview, digest, upload state                        |
| `drafts`       | `boardId, actorId, nodeId, fieldKey` | Unfinished or isolated text                                |
| `txnDrafts`    | `boardId, actorId, epoch, txnId`     | Isolated shared transactions behind `Session.drafts`       |
| `privateState` | `boardId, key`                       | Room-private rule state, written with the transaction      |
| `leases`       | `boardId`                            | Fencing token, tab id, renewal time                        |
| `settings`     | `key`                                | Device preferences                                         |

Atomic write groups:

- **Apply a transaction:** `boards`, `nodes`, `edges`, `journal`, `privateState`. "Saved locally" is shown after
  this commits (arch p12).
- **Queue for sharing:** `journal`, `outbox`.
- **Isolate shared work:** `journal`, `outbox`, `txnDrafts`, `drafts`. Moving a pending transaction
  to drafts, and discarding one, commit in one transaction (R-18 item 3, draft).
- **Attach an asset:** `assets`, `nodes`, `journal`, `boards`.
- **Take a lease:** read and write `leases` in one transaction. Every write group also reads
  `leases` and aborts if the stored token is larger than the writer's.

### Reopen and crash recovery

Draft, from arch p12 and p13. The order is `REOPEN_ORDER` in `store.ts`.

1. Read `leases`. Take the lease if it is free or older than `LEASE.expiresAfter`, which raises
   the token and fences out a crashed tab. Otherwise open read-only and offer "Create copy".
2. Load `boards`, `nodes` and `edges`. These hold confirmed state only, so they are a consistent
   snapshot whatever happened before.
3. Replay `journal` records that also have an `outbox` record, in `localSeq` order, as the pending
   overlay. A local board has none.
4. Send `outbox` records again with the same `txnId`, including those left in `sent`. Hard rule 9
   makes the repeat safe. Records whose `actorId` is not the current actor stay `isolated`
   (arch p13).
5. Resume `assets` in `pending`. Restore `drafts`.

| Crash point                               | State found on reopen                | Outcome                                                                       |
| ----------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------- |
| Inside a write group                      | IndexedDB aborted the whole group    | Nothing saved. "Saved" was never shown. Text survives if a draft was written. |
| After "Apply a transaction"               | Snapshot and journal agree           | Nothing to do                                                                 |
| After "Queue for sharing", before sending | Outbox record `queued`               | Sent in step 4                                                                |
| After sending, before `ack`               | Outbox record `sent`                 | Sent again, one effect                                                        |
| While holding the lease                   | Lease record with an old `renewedAt` | Taken over in step 1                                                          |

If IndexedDB cannot be opened, show "This tab only" and offer native export (arch p12).

### Local undo

A journal record keeps the actor, the inverse operations and the description (arch p14). Undo
submits the inverse as a new transaction and sets `undoneBy` on the record it reverses. On a local
board the lease allows one writer, so the "last writer" test of arch p14 always passes. On a
shared board the authority decides (R-19) and the stored inverse is only the optimistic preview.
How many records the journal keeps for undo is not drafted.

### Local migrations

Not drafted beyond the rule the source gives. A change of store layout raises `LOCAL_DB_VERSION`.
A change of document or shape version follows arch p10: "Trial each one-version migration per
object. Validate the entire staged document before switching." What a tab does when an older tab
still holds the database open is not specified, apart from keeping that tab's static cache
(arch p12).
