# Shared board undo history

**Status:** Proposed for owner decision under [R-25](../specs/revisions.md#r-25-shared-undo-history).
The three [open review items](../reviews/DISPOSITION.md#still-open-after-both-rounds) can be approved separately.
The wire and storage changes below are drafts.

## Source constraints

- Architecture p15 says “Only an author's own transaction is eligible” and says to “Explain
  new-epoch or expired-history outcomes”. It requires last-writer checks and replayable,
  engine-scoped text inverses. [Architecture EN, p15](../source/text/Blanco_Software_Architecture_and_Interfaces_EN.txt#L518)
- Architecture p18 says “ack signals persistence” and says notifications alone “do not establish
  state”. It gives the ordered commit prefix, authorized reset snapshot, and conditional undo
  outcomes. [Architecture EN, p18](../source/text/Blanco_Software_Architecture_and_Interfaces_EN.txt#L652)
- The sync draft's **Personal undo** and **TR-46 T4** require Ian's placement undo to preserve
  Yuki's text and explain a skip if someone else moved the card. R-19 requires live authorization,
  indivisible groups and `validateFinal`. R-18 governs retries and epoch barriers. R-13 reserves
  epoch 0 for a client with no baseline and seq 0 for a real epoch's initial checkpoint.
  [Sync draft](../specs/sync-and-server.md#personal-undo-p15) · [Revisions](../specs/revisions.md)
- Hard rules 8–10 require a durable acknowledgement, one effect per `(boardId, txnId)`, and
  server revalidation. The local journal describes undo in a leased single-writer board and
  the shared outbox resends the original transaction ID. Neither supplies shared authority
  history. U-02 protects the same actor's budget across sessions and requires deadline enforcement.
  The sync draft keeps private rule state out of public scene, snapshot and broadcasts.
  [Hard rules](../../CLAUDE.md#hard-rules) · [Local store](../specs/contracts.md#local-store) ·
  [U-02](../specs/acceptance.md#domain-cases)

The source leaves shared stack scope across devices, retention, read API, target tokens, deletion
replay encoding, and the set of undoable private commands to a contract decision. The alternatives,
cuts and user messages below are proposed. The current TASK-56 and TASK-65 limits are recorded in
their [server report](../tasks/reports/TASK-56-opencode.md),
[verification](../tasks/reports/TASK-56-verify-codex.md) and
[demo report](../tasks/reports/TASK-65-codex.md).

## 1. History across reloads and tabs

Ian moves TR-46 to Review. After the authority acknowledges the move, Yuki edits its acceptance
text. Ian reloads or opens a second tab after checkpointing. The shared `HistoryPort` only
observes confirmed submissions from that session, so the new tab has no Undo target. The server
still has `commits.undo` and `history_links`. A board checkpoint establishes the scene and
tombstones, and a normalized commit leaves out the undo/redo relationship.

| Option                                               | Wire, storage, client and test costs                                                                                                                                                                                                                                                                                                          | Durability, replay and validation                                                                                                                                                                                                                                                       |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Authenticated personal heads (recommended)**    | Add an HTTP read and one actor-routed invalidation frame. Materialize a personal undo/redo index and revision, using existing inverse, receipt and link records. Retain only the existing durable outbox on the client and keep the fetched cursor in memory. Exercise reconnect, cross-tab races, missed notices, retention and ACL changes. | Return heads from one committed read. Submit the existing history command with a fresh request ID and the observed target. Under the room lock, check the receipt before checking the current cursor. Apply R-19 to the tentative inverse and store transitions and receipt atomically. |
| **B. Checkpoint history plus an ordered delta feed** | Add a per-actor history baseline keyed to the checkpoint watermark, plus authorized deltas for every transition. Keep delivery envelopes and indexes through compaction. Persist a client history projection keyed by authority, board, actor and epoch. Test baseline/tail races, private delivery, gap repair and migration.                | Update the projection only after authoritative committed deltas and a contiguous prefix. Reuse the same receipt check, current cursor validation and R-19 on submit as A. Route actor data separately from public checkpoints and room broadcasts.                                      |

A yields both targets with a bounded read and avoids recipient-specific variants of common board
checkpoints. B could support a paged timeline with fewer refetches, at the cost of a second
durable replay protocol. The current task needs Undo and Redo heads. The activity feed shows
board events and does not establish a personal cursor.

### Proposed cursor and synchronization

- Scope the two stacks to `(boardId, epoch, actorId)`. Maintain a monotonic per-actor
  `revision` in that epoch plus the room `asOfSeq` taken in the same read. Each changed
  undoable own edit pushes its commit ID onto Undo and clears Redo. For an own changed edit that
  lacks an inverse, clear Redo and leave it out of Undo. Another actor's edit changes neither stack.
- Undo targets the top forward or redo commit. Redo targets the **undo commit ID** at the top of
  Redo. Remove the server's fallback that accepts the original ID for redo in the proposed
  protocol. A committed `applied` or `partial` consumes the source and pushes the actual
  reversing commit to the other stack. Redo therefore reverses only what Undo changed. A
  committed `noop` consumes the source with a reason and pushes nothing. It uses the existing
  durable empty commit and receipt. A rejection leaves the stacks intact. Last-writer checks
  remain literal. An older target can be skipped even if a later undo made its old value visible
  again. Restoring logical ownership through a chain of inverses would need a separate ruling.
- Under the room lock, check live board membership and editor/owner role, then look up the
  receipt and compare its payload digest and actor. For a new request, check the current epoch,
  target author, expected revision, head target and current inverse scope.
  Return the stored receipt on a permitted identical retry. For two tabs issuing different
  request IDs against the same head, the winner transitions the head and the other receives
  `CONFLICT` (“History changed. Refresh and try again.”). A request ID with different content
  still produces `ID_REUSE`. The application never retries against a newly fetched target
  without a new user action.
- Fetch after matching `ready`, on an actor-scoped notice, and after the caller's own history
  ack or stale-target rejection. Buffer a response whose `asOfSeq` leads the applied scene;
  requery after a gap, reset, reconnect, or promotion into edit access. Suspend target availability
  when a newer revision is announced until a matching or later read is usable. Accept only the current
  board, actor, epoch and connection generation. Discard lower revisions and, at equal
  revision, lower room watermarks. Treat the notice as invalidation, never as a receipt or a
  scene sequence. Retry an unavailable read with bounded backoff while connected.
- Shared history actions use the existing one-op submission path and skip optimistic inverses.
  Keep controls unavailable until the current history read and scene prefix are usable, with
  no unresolved local outbox entries. Clear in-memory targets on disconnect or access loss.
  Key in-flight reads by server origin and authenticated actor as well as board. The HTTP
  response uses `Cache-Control: private, no-store`. The client adds no history store and
  does not elect a tab as an authority. The existing outbox value stores the immutable v2 request,
  including its revision. The original transaction ID and epoch reconcile a lost ack through R-18.
- Add a materialized cursor/index per actor with ordered target references and revision. Update
  it, links, inverse data, commits, receipt and outbox in the same database transaction.
  Key the private notice outbox by board, epoch, actor and revision, so pruning can notify several
  actors without allocating a room sequence. Publish only after persistence. Persist
  an expiry marker when pruning would make a stack empty. Pruning that changes a cursor is
  ordered with submissions under the room lock. Keep dedup receipts independent of undo
  retention. For a deployment over existing data, start history at the protocol cutover
  watermark and explain earlier edits are unavailable. Legacy records do not reliably identify
  every eligible inverse or stack transition.

## 2. Undoing a deletion

Ian deletes his sticky and its attached connector. Yuki has an open text binding on another
object and has queued an unrelated edit. Ian undoes the deletion. The authority restores the
original IDs, but a plain `node.add` against Yuki's tombstone would fail. TASK-56 therefore sends
a verified **same-epoch** reset and ready, also for catch-up that crosses the restoration. That
works, but requires full checkpoint transfer and rebase for what may be a small ordered change.

| Option                                                             | Wire, storage, client and test costs                                                                                                                                                                                                                                                                                           | Durability, replay and validation                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Keep verified same-epoch reset**                              | Current wire and replay path. Keep the restore IDs on the commit and the verified reset checkpoint and outbox recovery path. Clients rebase their own pending work. Rerun TASK-56 verified checkpoint, reconnect and crash regressions.                                                                                        | A durable ack is deduplicated by request ID. Publish only after checkpoint verification and never advance the visible ordered prefix over a missing reset. Apply the same author, tombstone and group validation before clearing any ID.                                                                             |
| **B. Add a commit-only `history.restore` operation (recommended)** | Add a server-only operation and protocol compatibility gate. Persist removal provenance and a restore sequence fence per object, and replay the stored directive on restart. No new client store. Extend confirmed apply to handle scoped tombstones and text bindings. Test live, incremental, checkpoint and restart parity. | Persist the directive, normalized ops, tombstone changes, links, inverse, receipt and notification atomically. Only the server constructs the directive after authorization and R-19. The receiving client validates the ordered bundle before applying it. Duplicate receipts or frames cannot reapply restoration. |

B avoids a full snapshot for small restorations and keeps an unrelated binding on the normal
commit path. Keep A for legacy reset-only spans, initial baselines, oversized frames, missing
replay history and other checkpoint recovery. The fallback uses a verified checkpoint that
includes the restore. A deletion undo stays in the same epoch under either option.

### Proposed restore semantics

The first operation in a restore commit is a directive listing each restored node or edge and
its durable removal provenance in the same epoch. The rest of the commit contains the ordered
normalized changes, including exactly one matching `node.add` or creation-form `edge.put`
with the original ID per listed object. Those ops supply the portable object data and initial
text. The normal commit asset metadata rules still apply. An ordinary add needs a fresh ID.

The authority compares provenance with its deletion records and verifies that the effective
history target removed the IDs and each remains tombstoned. It authorizes the full change
against the current role, shape versions, locks, ancestry, endpoint ports, asset readiness and
domain constraints. A deletion expansion's subtree, dependent repairs and incident edges form
one validation group. Other independent groups can apply separately under R-19. A blocked group
keeps all its tombstones. Use structural validation on a tentative projection, `validateFinal`
on the accepted aggregate, then update scene, tombstones and authoritative engine state in one
commit. Restore initial text using the existing deterministic field seed (R-12) with new
bindings for those addresses. Undo of standalone text still needs the engine-specific
eligibility and inverse contract from p15.

A client checks that the directive is first and unique, nonempty, names unique tombstoned IDs,
and matches the ordered creation ops of the right kinds. The provenance seq must precede the
commit seq. Starting from a verified checkpoint with only tombstones, a client can validate the
bundle structurally without the deletion log. The authority validates historical provenance.
The client clears only the listed tombstones in the tentative projection. An invalid bundle
stops advancement and invokes normal recovery. The public commit carries no private rule data.

Add a durable per-object last removal record and last restoration watermark in the authority's
current-epoch projection. A write or dependency touching a restored object with
`baseSeq < restoredSeq` is stale, even if the ID is live again. This includes references in
expanded domain operations and both endpoints of a connector. Reject it with `CONFLICT` and
use the existing pending/draft recovery. Receipt lookup precedes this guard so an already
accepted retry still settles. For a live delta, rebuild affected bindings and isolate queued
operations whose old incarnation is known. On a same-epoch checkpoint fallback, hold uncertain
pending edits until reconciliation and let the authority apply the same fence. Unrelated
pending work keeps its original ID and watermark. A saved draft can be applied as a fresh
authorized action after review.

## 3. Private rule writes

Ian spends his last Workshop point on idea A. Undoing just the public candidate change could
leave his private ledger spent. A raw inverse of the candidate's votes map could also overwrite
another voter's later change. The current authority stores public inverse ops and applies
`plugin_private_state` updates with the original commit, but the inverse planner has no private
inverse plan. TASK-56 deferred this design.

| Option                                             | Wire, storage, client and test costs                                                                                                                                                                                                                                                                                | Durability, replay and validation                                                                                                                                                                                                                                                               |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Generic compare-and-restore private patches** | No extra public wire. Store old/new private values and versions in a restricted inverse table, with per-command rules that approve restore groups. No client store. Test protected reads, writer races, restart and pruning.                                                                                        | Check both private and public last writers and validate the entire group against current role, rules, time and tentative private state. Atomically persist the joined result and deduplicate by request ID. Skip if a later vote changed the same ledger row, including a vote on another idea. |
| **B. Plugin-owned compensation (recommended)**     | No extra public wire. For opted-in Workshop votes store a private inverse intent and per-operand writer index. Extend the internal plugin pipeline to expand compensation against live public and private projections. No client store. Test reauthorization, deadline, budget races, redaction and crash recovery. | The authority checks the author's contribution and current writer, re-runs the Workshop command under current rules and evaluates `validateFinal` on the resulting group. Commit public and private changes together with receipt and links. Redo rechecks budget and deadline.                 |

B preserves independent contributions, including later votes for another idea by the same
actor when the current budget allows. A retains values for arbitrary patches, increases sensitive
storage, and treats an entire later ledger update as a conflict. In B, start with `blanco.workshop.vote`
only. A private-writing command without a registered compensation plan remains outside the stack.

### Proposed Workshop compensation

Persist a server-only typed intent derived from the **actual accepted effect** of the original
vote or retraction. Store the round, candidate, actor, accepted delta and target writer, scoped
by board, epoch and rules version. Keep the per-`(round, candidate, actor)` last writer and
invalidate it if the candidate or round is replaced. Store the typed intent and writer metadata
in restricted server tables alongside the commit. A normal client can send a history target ID.
It has no inputs for private keys, values, read selectors or compensation data.

Under the room lock, verify the contribution is still attributable to the target, handle any
closed or expired round, and run the existing vote/retract logic with the inverse delta
(`+1` for an accepted retraction, `-1` for an accepted vote). Use the current private budget
and visible candidate state. Project the public vote map from current state, keeping other
actors' entries. Recompute the current actor's private budget update from the same effective
delta. Treat the contribution and private budget change as one indivisible group, with
`validateFinal` and an internal check for the matching private delta. Redo inverts the committed
undo effect. A newer writer for that contribution, removed candidate, expired round, or
insufficient points skips the whole group with a public reason. Role or epoch change rejects
before planning. Undo or redo after the round closes is proposed to follow the same deadline as
an ordinary vote.

Keep private intents, writer indexes, ledger keys and values in restricted server storage and
private backups. Omit them from public checkpoints, HTTP, socket frames, exports, logs and
audit. Audit and skip reasons can show a public candidate ID and a coarse reason such as “The round has closed” or “The vote could
not be reapplied”. Public ops still carry the normal normalized public Workshop change.
Restoring a board version closes old voting rounds under the existing rule, and copies no old
private ledger or inverse intent into the new epoch.

## Draft contract changes

These diffs describe the recommended combination. They are unapplied. The existing `history`
capability continues to mean the adapter offers history. A shared v2 client reads the service
cursor when that capability is advertised. Local adapters keep their existing history API and
need no network call. The SDK can keep `HistoryPort`'s command target getters and retain the
authoritative revision internally when constructing the wire request. Capture target and revision
together when the command is constructed, and persist that immutable request in the outbox.

`packages/model/src/wire.ts`

```diff
+export type SubmitOp =
+  | Exclude<Op, HistoryUndoOp | HistoryRedoOp>
+  | ((HistoryUndoOp | HistoryRedoOp) & { readonly expectedRevision: number });
+export type SubmitTxn = Omit<Txn, "ops"> & { readonly ops: readonly SubmitOp[] };
+
+export interface HistoryRestoreOp {
+  readonly op: "history.restore";
+  readonly objects: readonly {
+    readonly kind: "node" | "edge";
+    readonly id: Id;
+    readonly deletedBy: { readonly seq: number; readonly txnId: string };
+  }[];
+}
+export type CommitOp =
+  | Exclude<Op, DomainRunOp | HistoryUndoOp | HistoryRedoOp>
+  | HistoryRestoreOp;

 export interface HelloFrame {
-  readonly protocol: 1;
+  readonly protocol: 2;
 }

 export interface SubmitFrame {
-  readonly txn: Txn;
+  readonly txn: SubmitTxn;
 }

 export interface CommitFrame {
-  readonly ops: readonly Op[];
+  readonly ops: readonly CommitOp[];
 }

+export interface HistoryChangedFrame {
+  readonly t: "history.changed";
+  readonly epoch: number;
+  readonly asOfSeq: number;
+  readonly revision: number;
+}
 export const SERVER_FRAME_TYPES = [
   // existing entries
+  "history.changed",
 ] as const;
 export type ServerFrame =
   // existing alternatives
+  | HistoryChangedFrame
   | ErrorFrame;
```

`expectedRevision` is a nonnegative integer from the same read as the target. Compare both
under the room lock after deduplication, even if the same target reappears. Local
commands keep `Op` and `Txn`. The shared adapter encodes the v2 `SubmitTxn` with the
observed revision. `HistoryRestoreOp` is absent from `Op`, `OP_TYPES` and `SubmitOp`.
Only the read-side projector accepts the marker from ordered commits. Domain input can
describe only commands the owning rules authorize. Domain expansion cannot yield this marker.
Viewers can still receive public restore directives. `history.changed` is sent only to currently authorized
editor/owner sockets for the authenticated author in that board, with no target in the frame.
Pruning can send it at the same room sequence with a higher revision. It consumes no sequence.

The demo rollout proposes a coordinated client/server protocol bump. After cutover, an old
`hello` gets `INCOMPATIBLE_VERSION` and an upgrade message, before any v2 frames can be
sent. Report it as an incompatible client, with a way to reload. Keep replay of already
persisted v1 ordinary and reset-only records at the server. Drain outstanding v1 history commands
before cutover where possible. Old ordinary outbox requests retain their original IDs and shape.
For a v1 history command whose outcome remains unknown, surface that uncertainty and refresh the
authoritative board and heads. Never alter its payload under the same ID or issue a replacement
automatically. A mixed-version rollout would need separate version negotiation and
per-connection reset fallback. That policy is an owner decision. `AckFrame`, `RejectFrame`, `Checkpoint`, `ReadyFrame` and `ResetFrame` keep
their shapes. Guard accepted public changes with the existing frame byte limit and bounded
list sizes. If a restore directive and its normalized ops exceed the accepted frame
limits, publish via the verified reset fallback for all readers without changing the receipt.

`packages/model/src/http.ts`

```diff
 export const OPERATIONS = [
   // existing operations
+  {
+    id: "getMyHistory",
+    method: "GET",
+    path: "/boards/{boardId}/history/me",
+    minRole: "editor",
+    idempotent: false,
+    also: "Returns only the authenticated actor's current-epoch targets. Private, no-store.",
+    response: "http.schema.json#/$defs/myHistoryResponse",
+  },
 ] as const;

+export type HistoryHead =
+  | { readonly kind: "target"; readonly txnId: string }
+  | {
+      readonly kind: "unavailable";
+      readonly reason: "empty" | "expired" | "new-epoch" | "before-cutover";
+    };
 export interface HttpBodies {
   // existing bodies
+  readonly myHistoryResponse: {
+    readonly boardId: Id;
+    readonly actorId: Id;
+    readonly epoch: number;
+    readonly asOfSeq: number;
+    readonly revision: number;
+    readonly undo: HistoryHead;
+    readonly redo: HistoryHead;
+  };
 }
 export const HTTP_BODY_NAMES = [
   // existing names
+  "myHistoryResponse",
 ] as const;
```

No request body, query or idempotency header. All seven response fields are required. The
response conveys targets and availability only. Read the role, room head and personal
cursor from one authorized snapshot. If a resource cannot be disclosed, return the current
404 semantics. A known member below editor receives 403. Use the existing 401 and retryable
service errors. Undo and redo still use WebSocket submit and return the existing `ack` or
`Problem` shapes.

### Draft schema and example changes

| File under `contracts-draft/`       | Future change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schemas/model.schema.json`         | Keep the existing `op` and `txn` definitions. Add `submitOp` with the ordinary variants and the two closed history variants requiring integer `expectedRevision` ≥ 0. Add `submitTxn` with the existing transaction fields, using `submitOp` for items and requiring exactly one item when it is a history request.                                                                                                                                                                                                                                   |
| `schemas/client-frame.schema.json`  | Set hello protocol to 2. Use the model's `submitTxn` for submit. Confirm that a restore directive fails client validation.                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `schemas/server-frame.schema.json`  | Add the closed `history.changed` alternative. `epoch` is an integer ≥ 1, `asOfSeq` and `revision` integers ≥ 0. Define the closed commit-only restore variant and include it in the commit ops items alongside the existing normalized variants (exclude `domain.run`, `history.undo` and `history.redo`). Require `op`, a nonempty `objects` list, all three fields on each entry, an integer `deletedBy.seq` ≥ 1 and nonempty IDs. Compare uniqueness by ID, first-op placement, the prior sequence and matching creation ops in replay validation. |
| `schemas/http.schema.json`          | Add closed `historyHead` (two discriminated alternatives) and `myHistoryResponse` definitions with the numeric constraints above. Require all declared body fields and prohibit the opposite branch's fields.                                                                                                                                                                                                                                                                                                                                         |
| `openapi.json` and `verify.test.ts` | Regenerate the route from the HTTP operation table. Add positive and negative schema tests for both directions, actor history response, missing revision or provenance, and epoch/seq bounds. Update protocol fixture values wherever hello is embedded, including `examples/move-card.ndjson`. Add a separate restore/history exchange fixture for the new variants.                                                                                                                                                                                 |
| `schemas/checkpoint.schema.json`    | Shape stays the same. Verify the snapshot contains only the existing scene, engine state and tombstones and excludes the personal cursor, private inverse intent, writer metadata and Workshop ledger.                                                                                                                                                                                                                                                                                                                                                |

## Epoch, retention and recovery

- Reconnecting or opening a second tab in the same epoch uses the same server cursor.
  A same-epoch reset changes the baseline and triggers a refetch. The reset does not
  clear the authority's cursor. A timeout or missing notice does not justify guessing a
  new target from scene state.
- Named version restore takes the room lock, creates `(epoch + 1, 0)` under R-13 and sends
  reset then ready. The new epoch starts with empty personal stacks and revision 0.
  Previous inverse, provenance and Workshop writer state stay in their original epoch.
  Archived receipts remain useful for dedup and historical settlement. A matching prior
  receipt may describe an old outcome after the live authorization check, without
  advancing the new projection or unlocking a new target.
- Apply the R-18 epoch barrier to old responses, notices and pending operations. Do not
  retarget or replay old undo requests against the new epoch. Quarantine old editable
  work as drafts and surface unresolved history commands as “Undo was interrupted by a
  version restore” or the corresponding Redo message.
- Explain “Undo history was cleared when the board was restored” after an epoch switch and
  while the server reports an empty new-epoch stack. Use “Earlier undo history expired”
  for a pruned horizon and “Edits made before the history upgrade are unavailable” at cutover.
  The server retains the origin watermark and an expiry marker per affected stack to distinguish
  those cases from an ordinary empty stack. If the open client still knows the old epoch,
  its epoch-barrier message takes
  priority. Initial board creation has the ordinary empty state.
- Retention limits are an owner decision. Prune target references and their private
  inverse data consistently. Keep permanent dedup records and the current-epoch restore
  fences needed to reject old-incarnation writes across compaction. Neither history
  expiry nor a successful read authorizes a write.

## Acceptance and proposed work

| Approval step                                   | Deliverable and tests                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Acceptance                         |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| 1. Define the contract and compatibility policy | Land the v2 types, direction-specific schemas, route and fixtures together. Test strict directionality, upgrade behavior and same-origin authenticated reads. Agree on the cutoff and retention first.                                                                                                                                                                                                                                                                                                                          | T-03, T-06                         |
| 2. Add personal authority cursors               | Extend existing history links with durable heads and actor-only invalidation. Browser test TR-46 T4 after reload and from a second tab, after Yuki's text edit and after a third person's placement. Test partial/noop, true redo targeting the inverse, stale revisions including a head that returns, lost or reordered notifications, ACK order, retry vs. ID reuse, pruning, and demotion or revocation between read and submit. Add restart or transaction-failure checks for commit, cursor, receipt and outbox together. | C-04, P-03, A-04, T-03, T-06       |
| 3. Stream qualified deletion restorations       | Test node/edge identity, tombstones, deterministic text seed and ports on live, incremental, restarted and checkpoint clients. Reject forged markers and pre-restore edits. Check locked/missing parents, assets and R-19 atomic groups. Verify unaffected IME/pending work, frame-size fallback, duplicate delivery, and TASK-56 reset regressions. Test real named restore in a new epoch with old undo, ACKs and pending work across the barrier.                                                                            | C-04, C-05, A-03, A-04, T-03, T-06 |
| 4. Add Workshop compensation                    | Test a final-point undo frees the point, simultaneous tabs cannot double-spend, and redo against a spent budget fails atomically. Preserve another actor's later vote and an independent same-actor contribution. Test deadline/closed round, role loss, target replacement, duplicate IDs, and crashes before and after persistence. Assert the private keys, values and intents never appear in checkpoints, HTTP, frames, exports or audit output. Test new epoch closes old votes without copying private ledger.           | U-02, C-04, A-04, T-03, T-06       |
| 5. Specify standalone text undo                 | Agree on editing-intent grouping, durable engine-specific replayable inverses and current eligibility using same-field concurrent and rejected IME cases. Keep unsupported text inverses out of the personal stacks until this passes. The proposed cursor and deletion replay have no dependency on enabling this class of inverse.                                                                                                                                                                                            | C-04, C-05, A-04, T-03, T-06       |

Existing acceptance IDs are used above. The cases are proposed additions to those suites,
including the reference adapter capabilities matrix. The local store keeps its independent
leased undo semantics. Owner decisions are needed on retention, the deployment cutoff,
whether any historical edits should be imported, and whether Workshop undo after close
requires a distinct product action. The recommendation here is an empty cutover cursor,
one current-epoch stack pair per actor, coordinated v2 rollout, and Workshop undo/redo only
while the round still permits voting.
