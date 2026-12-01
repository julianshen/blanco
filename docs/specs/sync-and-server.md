# Sync protocol, server, storage and operations

Source: `docs/source/Blanco_Software_Architecture_and_Interfaces_EN.pdf`, p13 to p25.

## Session states (p13)

```
Opening / authorize ──local board──▶ Editable locally
        │
   shared board
        ▼
Checkpoint and catch-up ──access or epoch changes──▶ Read-only / isolate drafts
        │   ▲                                              ▲
      ready │ reconnect                                    │ revoke
        ▼   │                                              │
      Online ──────────────────────────────────────────────┘
        │
    disconnect
        ▼
 Offline / queued ──reconnect──▶ Checkpoint and catch-up
```

Revoking read permission closes the session and removes the client from the room.

- First shared open: get a short-lived, single-use WS ticket over HTTP. Connect with WSS from an
  approved Origin. `hello` carries the ticket, protocol version, last epoch and contiguous `since`.
- `welcome` returns room epoch, head, role and capabilities.
- **Incremental path:** the server sends commits after `since`, then `ready`. It subscribes the
  client to the live tail at the same sequence boundary, so there is no snapshot-subscription gap.
- **Reset path:** with no replayable baseline, `reset` carries a `stateUrl` frozen at an epoch and
  seq. The client buffers later `commit` and `ready` frames while it fetches and validates the
  checkpoint, then applies them in order. Buffer overflow or timeout restarts the handshake.
- Every reconnect gets a fresh ticket. Board, actor and transaction IDs are preserved. Backoff is
  exponential with jitter. Another account's pending work stays isolated.

## Submission (p14)

A shared room has one logical committer. `ack` is sent after durable persistence. `ack` and the
broadcast `commit` can arrive in either order.

```
Receive transaction
        ▼
Authorize and deduplicate ──denied or duplicate──▶ Reject or return prior result
        │ new request                                       ▲
        ▼                                                   │
Expand on a copy, validate domain rules ──rule violation────┘
        │ valid
        ▼
One database transaction: commit + receipt + outbox
        │
        ├──▶ ACK to submitter
        └──▶ Broadcast ordered COMMIT
```

Server:

1. Authorize first. Then look up the receipt by `(boardId, txnId)`.
2. Same actor and same normalized payload digest: return the original result. Same key with
   different content: `ID_REUSE`. A retryable failure never becomes a permanent rejection.
3. Under the room lock, read epoch, ACL, head and state. Validate dependencies, rules and final
   state on a copy.
4. Assign `head+1`. Persist commit, receipt, audit and outbox before replacing the in-memory
   projection.

Client:

- On its own commit: remove that speculative layer, apply the normalized ops, replay later pending
  transactions.
- If `ack` arrives first: record the receipt and wait for the commit or a checkpoint covering its
  seq.
- Buffer sequence gaps, resynchronize, ignore duplicate seq values.
- On rejection: remove affected transactions, invalidate successors through `dependsOn`, keep
  copyable drafts, recompute the UI.
- After a room restore: never resend the old epoch automatically.
- If the epoch changed, correct the view and isolate pending work (p18).

The source leaves several recovery transitions undefined: concurrent same-ID retries, late frames
from an old epoch, and pending work already contained in a checkpoint. Proposed rules: R-18 in
[revisions.md](revisions.md).

## Conflicts (p15)

| Situation              | Resolution                                                                                                                                                                                                                                                         |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Different fields       | Merge by field.                                                                                                                                                                                                                                                    |
| Same placement         | `pose` is one indivisible value. A card's `parentId` and `order` move together. Same-field writes resolve in room acceptance order.                                                                                                                                |
| Structural violation   | Rejects the whole transaction.                                                                                                                                                                                                                                     |
| Concurrent text        | The SDK supplies relative anchors. `replace` produces an adapter-specific `TextDelta`. Yjs uses "an isolated shared document/named text per named field" (provisional reading: R-12). `base` holds the encoded state vector. `data` holds a base64 engine payload. |
| OT text                | `base` is the field revision. `data` is the OT operation.                                                                                                                                                                                                          |
| Engine boundary        | Integrate in an isolated copy. Commit only after checking the delta is confined to its field.                                                                                                                                                                      |
| Deletion               | Wins over later updates. Tombstones and epochs prevent resurrection.                                                                                                                                                                                               |
| Rejected text          | Rebuild the binding from baseline and isolate later dependent text. Direct inverse deletion is unsafe.                                                                                                                                                             |
| Concurrent reparenting | Validate parent existence and acyclicity.                                                                                                                                                                                                                          |
| Clone                  | Remap the whole ID set and internal references. External references become free endpoints.                                                                                                                                                                         |

### Personal undo (p15)

- At commit the server records actor, prior values, last writer and an inverse description.
- Only the author's own transaction is eligible.
- A field is restored only while the target transaction is still its last writer.
- Another person's newer value is kept. The result is `partial` or `noop`, with skipped fields and
  reasons in the `ack` (p18).
- Text undo groups by editing intent using engine-tracked local origins and replayable inverses.
  The server checks target and eligible scope.
- Redo rechecks
  preconditions. A new epoch or expired history is explained to the user.

## TR-46

The reference end-to-end case (p16). `board-city`, `epoch=3`.

| Time | Ian, desktop                                                                                                              | Yuki, phone                                                                                                       |
| ---- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| T0   | Opens at `seq=41`. TR-46 has `parentId=doing`.                                                                            | Joins with her own camera. Focuses acceptance criteria. The input is keyed by object ID and field.                |
| T1   | Sends `txn-ian-17`: `node.place(TR-46, review, h)`. The card moves locally. "Pending sync".                               | Starts IME composition. Candidates stay in the personal input layer.                                              |
| T2   | Server accepts as `seq=42` and saves transaction, receipt and notification together. Desktop drops its speculative layer. | Receives commit 42. Status becomes In Review. Field and keyboard stay active. "Ian just updated this card."       |
| T3   | Sees the confirmed insertion "步行時間".                                                                                  | `compositionend` creates `text.edit` from the original anchor. Accepted as `seq=43`. Both see "卡片顯示步行時間". |
| T4   | Undoes the move. If `txn-ian-17` still owns placement, only the previous column and order return.                         | Her text survives. If a third person moved the card since, placement undo is skipped and explained.               |

Failure paths to rerun:

1. `ack` 42 is lost after commit 42 arrives. Reconnect and resend with the original key. The
   original receipt comes back. One card, one move, one activity event.
2. The phone edits offline and returns to the foreground. Pending work and drafts recover locally.
   `hello` catches up, then authorized edits from the same epoch replay.
3. The object is deleted while the phone is editing. Show "Deleted", let the user copy the draft,
   cancel the invalid transactions. The client never recreates the object on the shared board.

Fixtures `examples/scene.json` and `examples/move-card.ndjson` are missing (`docs/review.md` F-01).
Text convergence and IME behaviour must be checked with the real engine on a physical device.

## HTTP (p17)

OpenAPI 3.1 in `contracts/openapi.json`. Paths are relative to `/api/v1`.

| Resource                      | Semantics                                                                                                                                 |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `health`                      | Service status only.                                                                                                                      |
| `demo/sessions`               | Demo identities. Needs an explicit environment flag.                                                                                      |
| `POST /boards`                | Creates an empty board. Takes `Idempotency-Key`.                                                                                          |
| `GET`, `PATCH /boards/{id}`   | Read capabilities. Rename against `expectedEpoch` and `expectedSeq`.                                                                      |
| `POST /boards/{id}/sessions`  | Issues a one-use WS ticket.                                                                                                               |
| state                         | A checkpoint frozen at an epoch and seq.                                                                                                  |
| `POST /import` in board scope | Owner only, into an empty board, once its assets are ready.                                                                               |
| assets                        | Reservation returns 201. `PUT` bytes validates room scope, permission and digest. Retry is safe. `GET` rechecks the effective role.       |
| invites, members              | Owners create and revoke. `redeem` needs an authenticated identity. Only the creation response contains the secret.                       |
| threads, comments             | See the role table in [product.md](product.md#roles). Only an author edits or deletes their own comment.                                  |
| versions, activity            | List, create, preview, restore. Restore needs ownership and a matching preview baseline. Activity pages with `after`, empty string first. |

`Problem` has `code`, `requestId`, `retryable` and a display message.

| Status        | Use                                        |
| ------------- | ------------------------------------------ |
| 400, 422      | Bad input, domain violation                |
| 401, 403      | Authentication, authorization              |
| 404           | No resource can be disclosed               |
| 409           | Conflict, key misuse, stale baseline       |
| 413, 429, 503 | Size, throttling, temporary unavailability |

Retry with backoff only when `retryable`. Minimum role is the first check. Then ownership, room
membership, comment authorship, export policy and asset-to-room relationship. Hand-built URLs get
the same checks.

## WebSocket frames (p18)

UTF-8 JSON, discriminated by `t`. Epoch and sequence numbering conventions: R-13 (provisional).

| Direction | Frames                                      | Obligation                                                                                                                                                                             |
| --------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C→S       | `hello`, `ping`                             | `hello` is first. `epoch=0, since=0` asks for a baseline. `pong` echoes `ping.nonce`.                                                                                                  |
| S→C       | `welcome`, `reset`, `ready`                 | `welcome` declares baseline and capabilities. `reset` points at an authorized same-origin snapshot. `ready` ends the ordered prefix.                                                   |
| C→S       | `submit`                                    | `txn` has `boardId`, `epoch`, `baseSeq`, `id`, `ops`, optional `dependsOn`. `baseSeq` cannot lead head. No whole-board overwrite.                                                      |
| S→C       | `commit`, `ack`, `reject`                   | `commit` has `epoch`, `seq`, `txnId`, `actor`, normalized `ops`. `ack` signals persistence. `reject` carries a `Problem`. An ordinary multistep transaction is atomic.                 |
| Both      | `presence.set`                              | Device, selection, optional coordinates and text anchors. The server adds `actor` and `sessionId`. Disconnect or expiry sends `value=null`. Presence advances neither seq nor version. |
| S→C       | `role.changed`, `resource.changed`, `error` | Access changes apply at once. Side-resource notifications carry `kind` and `id`: refetch. Requery after reconnect.                                                                     |

### Close codes and retryability (R-26) [draft]

The source gives `Problem.retryable` (p17) and the room frames (p18) but does not say which
WebSocket close codes the server uses or what a client should do when the socket closes. R-26
settles the working default.

| Code | Reason                 | Meaning                                                                                                                         | Client action                                                                  |
| ---- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| 1001 | `Server shutting down` | The service is stopping. No `error` frame is sent first.                                                                        | Reconnect with exponential backoff and jitter.                                 |
| 1008 | a problem code         | The frame cannot continue on this connection. An `error` frame with the same `Problem` is sent first; the reason is its `code`. | Take the per-code action below.                                                |
| 1008 | `Access removed`       | Read access was revoked. `role.changed { role: null }` is sent first.                                                           | Stop and show; do not reconnect until the member signs in or is invited again. |
| 1011 | a problem code         | A transient server failure ended the connection. An `error` frame with the same retryable `Problem` is sent first.              | Reconnect with exponential backoff and jitter.                                 |

A `1006` close is reported by the WebSocket API for an abnormal transport loss; the server never
sends it, and the client treats it like `1001`. `closeWithProblem` sends `1011` when the problem is
retryable and `1008` otherwise, so the close code and the frame agree.

`PROBLEM_RETRYABLE` in `packages/model/src/wire.ts` is the single per-code default. A problem
builder may pass an explicit `retryable`; the value on the `Problem` frame then wins over the
default. A close without a problem frame uses the close code above.

The client allows one re-authentication per connection attempt: a second `UNAUTHENTICATED` on the
next socket before `ready` stops and shows the problem, and a successful `ready` resets the
allowance.

| Code                   | HTTP | Default retryable | Client action on the socket                                                                           |
| ---------------------- | ---- | ----------------- | ----------------------------------------------------------------------------------------------------- |
| `QUOTA`                | 413  | no                | Stop and show. The room or asset quota is exhausted.                                                  |
| `UNAVAILABLE`          | 503  | yes               | Reconnect with backoff.                                                                               |
| `ID_REUSE`             | 409  | no                | Stop and show; the client and the authority disagree about a transaction id.                          |
| `CONFLICT`             | 409  | no                | Isolate the transaction and resynchronize. A close from this problem stops and shows.                 |
| `UNAUTHENTICATED`      | 401  | no                | Get a fresh ticket and reconnect. If issuing a ticket fails permanently, stop and show.               |
| `PERMISSION_DENIED`    | 403  | no                | Stop and show. A `role.changed` with a non-null role goes read-only instead of closing.               |
| `NOT_FOUND`            | 404  | no                | Stop and show.                                                                                        |
| `INCOMPATIBLE_VERSION` | 409  | no                | Stop and show; require a client update. Never reconnect.                                              |
| `VALIDATION`           | 400  | no                | Stop and show. The client sent a frame the server cannot accept.                                      |
| `RULE_VIOLATION`       | 422  | no                | Isolate the transaction and show the reason. A close from this problem stops and shows.               |
| `STALE_EPOCH`          | 409  | no                | Move old-epoch work to drafts and resynchronize through the handshake. Never resend it automatically. |
| `DELETED`              | 404  | no                | Stop and show; keep the draft copyable.                                                               |
| `TOO_LARGE`            | 413  | no                | Stop and show.                                                                                        |
| `RATE_LIMITED`         | 429  | yes               | Reconnect with backoff.                                                                               |

### Reference limits (p18)

| Limit                      | Value        |
| -------------------------- | ------------ |
| Operations per transaction | 100          |
| Decoded frame              | 512 KiB      |
| Presence payload           | 4 KiB        |
| Presence rate              | 15 updates/s |
| Offline presence removal   | About 30 s   |

- For slow clients, drop obsolete presence first. If the reliable commit queue overflows,
  disconnect and resume from the last durable watermark.
- Validate schema, size, role and room rules on every input.

## Storage (p19)

Reference DDL is `contracts/storage.sql` (missing, `docs/review.md` F-01).

| Tables                          | Requirements                                                                                                                                                                                          |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `boards`, `members`, `invites`  | A board has `tenant_id`, `epoch`, `head`, `acl_rev`, `rules_version`. Board and owner are created atomically. At least one owner always. Authorization changes lock the room and increment `acl_rev`. |
| `commits`, `receipts`           | Commit key is `(board_id, epoch, seq)`. `txn_id` is unique per board. A receipt stores actor, payload digest and outcome. Tombstones keep deleted IDs through compaction.                             |
| `checkpoints`, `versions`       | A snapshot is a portable scene plus engine state. A named version pins an immutable checkpoint and asset set. The checkpoint is readable before its reference is published.                           |
| `assets`, `threads`, `comments` | Assets are `pending` or `ready`. Thread anchors keep the last world position. Restoring the canvas does not rewind comments.                                                                          |
| `plugin_private_state`          | Private records (per-person votes, eligibility) keyed by room, epoch, plugin and key. Excluded from Scene, public snapshots and broadcasts.                                                           |
| `outbox`, `audit_events`        | Written atomically with the commit. The worker delivers at least once. Consumers tolerate duplicates.                                                                                                 |
| `http_idempotency`              | Keyed by tenant, actor, route and request key. Current authorization is rechecked before a retry is honoured.                                                                                         |

- Back up private rule state separately. Restoring a public version does not copy an old round's
  private votes: restore closes an old vote, and new votes need a new round.
- Receipts for the creation of rooms, versions and invitations are persisted together with the
  resource they create.
- Compaction retains permanent deduplication data, required tombstones and traceability.
- Snapshot every 500 commits or 5 MiB. Before compacting, verify that snapshot plus tail replay
  gives an equal canonical digest.
- Named restore: lock head, check `expectedEpoch` and `expectedSeq`, create a private checkpoint at
  `seq=0` in a new epoch, keep the pre-restore version, send `reset` to connected clients.
- One logical writer per room through a DB lock or fenced owner. Never acknowledge before
  persistence. The outbox resumes after a crash between commit and broadcast.

## Security (p22)

- HTTPS and WSS, Origin allowlist, short-lived single-use tickets, role and expiry checks on every
  room frame.
- Credentials stay out of documents, errors and URL-query logs.
- Board, asset, version, comment and presence access are each authorized. Removed members are
  disconnected and denied new downloads.
- Unknown plugin records are inert data. Text, SVG, links and paste go through allowed formats.
  Executable imports are rejected. External references are rechecked on export.
- Resource queries are scoped by tenant and board. The service assigns object-store keys and
  issues short-lived download authorization.
- Rate limits per room, user and device. Monitoring excludes content, images, tickets and precise
  cursors.
- Pending work is bound to actor, room and epoch, and reauthorized after login.

## Operations (p23)

Revised by R-22: the reference backend is demo-grade, so the scaling, backup, upgrade and
observability items here are not required of it.

Reference settings: `PUBLIC_API_BASE`, `ALLOWED_ORIGINS`, `DATABASE_URL`, `OBJECT_STORE_BUCKET`,
`DEMO_IDENTITY_ENABLED`.

- Stateless HTTP replicates. Each board's sequence is protected by a lock or lease. WS gateways
  subscribe to outbox notifications and catch up by seq.
- A DB write failure never returns success. If object storage is down, asset transactions stay
  pending and text and document work continue.
- Disaster targets: RPO ≤ 15 minutes, RTO ≤ 4 hours. A routine restart keeps all confirmed data.
- Upgrades read old and new formats before switching writers.
- `/health` checks reachability. Internal readiness checks DB writability and outbox lag.
- Alert triggers: oldest undelivered outbox item over 30 s for two minutes, a room replay backlog
  growing for five minutes, error rate over 1% for five minutes.

## Performance targets (p24)

Same figures as [product.md](product.md#performance-targets-p26). In addition:

- Record memory, DPR and visible primitive count for canvas runs.
- After writes stop, both ends must have matching canonical digests within five seconds.
- More than 100 operations are split into bounded transactions with explicit UI grouping.

## Test groups

| ID                           | Required cases                                                                                                                                                                                                 | Page                  |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| T-01 Model and native file   | Positive and negative schema fixtures, orphan assets, parent cycles, duplicate IDs, unknown plugins, incremental migrations. Round-trip a native file with images. Recover objects saved without their plugin. | p25                   |
| T-02 SDK and frontend        | Two views select independently. Unloading leaves no tools. Cancelling before commit writes nothing. DOM focus, single-pointer connections, keyboard navigation, large text on physical devices.                | p25                   |
| T-03 Sync protocol           | Initial snapshot cutover, reordering, gaps, either commit and ack order, same-key retry, payload mismatch, concurrent fields and text, rejection of dependent work, reconnect after restore or revocation.     | p25                   |
| T-04 Durability and security | Interrupt before DB commit, after commit before ACK, after ACK before broadcast. Restart and reconcile state, receipts, activity, assets. Deny cross-room reads and writes.                                    | p25. Reduced by R-22. |
| T-05 Domain rules            | For each of eight cases, a valid path and a violation on desktop and phone. Hard WIP, double-spent vote, cyclic manager change, rack-slot contention.                                                          | p25                   |
| T-06 Alternative engines     | Replay identical commands on local, reference Yjs and an OT test double. Run each advertised capability suite. Without `richTextMerge`, use version-checked exclusive editing or read-only fallback.           | p25                   |
| T-07 Operations              | Replay, compaction, backup restore, upgrade and rollback, stale-lease double writers, throttling, offline queue overflow.                                                                                      | p25. Reduced by R-22. |

An implementation release includes the static solo demo, the independently runnable backend, seed
data, DB and blob initialization and a two-device walkthrough (p25).
