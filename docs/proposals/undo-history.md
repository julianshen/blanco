# Shared board undo history

**Status:** Accepted as narrowed by the owner on 2026-12-01.
[R-25](../specs/revisions.md#r-25-shared-undo-history) records the ruling. The contract diffs
describe the accepted scope. The authority-only deletion restore operation remains deferred.
[Review disposition](../reviews/DISPOSITION.md#still-open-after-both-rounds)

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
replay encoding, and the set of undoable private commands to a contract decision. R-25 settles
the history and Workshop scope below. The TASK-56 and TASK-65 implementation limits are recorded in
their [server report](../tasks/reports/TASK-56-opencode.md),
[verification](../tasks/reports/TASK-56-verify-codex.md) and
[demo report](../tasks/reports/TASK-65-codex.md).

## 1. History across reloads and tabs

Ian moves TR-46 to Review. After the authority acknowledges the move, Yuki edits its acceptance
text. Ian reloads or opens a second tab after checkpointing. The shared `HistoryPort` only
observes confirmed submissions from that session, so the new tab has no Undo target. The server
still has `commits.undo` and `history_links`. A board checkpoint establishes the scene and
tombstones, and a normalized commit leaves out the undo/redo relationship.

### Accepted approach

Read the per-actor heads from `GET /boards/{boardId}/history/me`. The service uses its
existing inverse, receipt and link records with a personal undo/redo index and revision.
The client keeps the fetched heads in memory and refetches using the existing commit, ack,
reject and ready frames. Checkpoints continue to establish the shared scene and tombstones.

- Scope the two stacks to `(boardId, epoch, actorId)`. Maintain a monotonic per-actor
  `revision` in that epoch plus the room `asOfSeq` taken in the same read. Each changed
  undoable own edit pushes its commit ID onto Undo and clears Redo. For an own changed edit that
  lacks an inverse, clear Redo and leave it out of Undo. Another actor's edit changes neither stack.
- Undo targets the top forward or redo commit. Redo targets the **undo commit ID** at the top of
  Redo. Remove the server's fallback that accepts the original ID for redo in protocol 2. A committed `applied` or `partial` consumes the source and pushes the actual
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
- Refetch when a commit's actor ID matches the signed-in actor, including commits from other
  tabs. Also refetch after the current tab receives an ack or rejection for its own history
  request and after matching `ready`. A stale target returns `CONFLICT` and triggers a
  refetch. Buffer a response whose
  `asOfSeq` leads the applied scene. Accept only responses for the current board, actor,
  epoch and connection generation. Discard lower revisions and, at equal revision, lower
  watermarks. A refetch does not settle pending work. There is no `history.changed` frame
  or private notice outbox.
- Shared history actions use the existing one-op submission path and skip optimistic inverses.
  Keep controls unavailable until the current history read and scene prefix are usable, with
  no unresolved local outbox entries. Clear in-memory targets on disconnect or access loss.
  Key in-flight reads by server origin and authenticated actor as well as board. The HTTP
  response uses `Cache-Control: private, no-store`. The client adds no history store and
  does not elect a tab as an authority. The existing outbox value stores the immutable v2 request,
  including its revision. The original transaction ID and epoch reconcile a lost ack through R-18.
- Store the per-actor stacks and revision with the commit, inverse, receipt and existing
  outbox in one database transaction. Retain at most 100 entries per stack in the current
  epoch, with the working default held in one constant. Only the actor's own new edit can
  push an entry past the cap. Preserve the `expired` reason when undo runs past the retained
  entries.
  Keep deduplication receipts independent of history retention.

## 2. Undoing a deletion (deferred)

Ian deletes his sticky and its attached connector. Yuki has an open text binding on another
object and has queued an unrelated edit. Ian undoes the deletion. The authority restores the
original IDs, but a plain `node.add` against Yuki's tombstone would fail. TASK-56 therefore sends
a verified **same-epoch** reset and ready, also for catch-up that crosses the restoration. That
works, but requires full checkpoint transfer and rebase for what may be a small ordered change.

| Option                                                          | Wire, storage, client and test costs                                                                                                                                                                                                                                                                                | Durability, replay and validation                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Keep verified same-epoch reset**                           | Current wire and replay path. Keep the restore IDs on the commit and the verified reset checkpoint and outbox recovery path. Clients rebase their own pending work. Rerun TASK-56 verified checkpoint, reconnect and crash regressions.                                                                             | A durable ack is deduplicated by request ID. Publish only after checkpoint verification and never advance the visible ordered prefix over a missing reset. Apply the same author, tombstone and group validation before clearing any ID.                                                                             |
| **B. Add a commit-only `history.restore` operation (deferred)** | Add a server-only operation to a future contract. Persist removal provenance and a restore sequence fence per object, and replay the stored directive on restart. No new client store. Extend confirmed apply to handle scoped tombstones and text bindings. Test live, incremental, checkpoint and restart parity. | Persist the directive, normalized ops, tombstone changes, links, inverse, receipt and notification atomically. Only the server constructs the directive after authorization and R-19. The receiving client validates the ordered bundle before applying it. Duplicate receipts or frames cannot reapply restoration. |

R-25 keeps option A. The authority-only `history.restore` operation in option B remains
deferred. It would replace the full snapshot for small restorations while leaving unrelated
bindings on the normal commit path. The following design stays outside the accepted
contract and implementation order.

### Deferred `history.restore` design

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
bindings for those addresses.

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

## 3. Workshop vote compensation

Ian spends his last Workshop point on idea A. Undoing just the public candidate change could
leave his private ledger spent. A raw inverse of the candidate's votes map could also overwrite
another voter's later change. The current authority stores public inverse ops and applies
`plugin_private_state` updates with the original commit, but the inverse planner has no private
inverse plan. TASK-56 deferred this design.

| Option                                                         | Wire, storage, client and test costs                                                                                                                                                                                                                                                                                | Durability, replay and validation                                                                                                                                                                                                                                                               |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Generic compare-and-restore private patches**             | No extra public wire. Store old/new private values and versions in a restricted inverse table, with per-command rules that approve restore groups. No client store. Test protected reads, writer races, restart and pruning.                                                                                        | Check both private and public last writers and validate the entire group against current role, rules, time and tentative private state. Atomically persist the joined result and deduplicate by request ID. Skip if a later vote changed the same ledger row, including a vote on another idea. |
| **B. Plugin-owned compensation (accepted for Workshop votes)** | No extra public wire. For opted-in Workshop votes store a private inverse intent and per-operand writer index. Extend the internal plugin pipeline to expand compensation against live public and private projections. No client store. Test reauthorization, deadline, budget races, redaction and crash recovery. | The authority checks the author's contribution and current writer, re-runs the Workshop command under current rules and evaluates `validateFinal` on the resulting group. Commit public and private changes together with receipt and links. Redo rechecks budget and deadline.                 |

B preserves independent contributions, including later votes for another idea by the same
actor when the current budget allows. A retains values for arbitrary patches, increases sensitive
storage, and treats an entire later ledger update as a conflict. R-25 accepts plugin-owned
compensation for `blanco.workshop.vote` only. Other private-writing commands remain outside
the stacks.

### Workshop compensation design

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
before planning. Undo and redo follow the voting deadline. Once a round closes, both are
skipped. U-02 freezes results per round and allows no votes after closing.

Keep private intents, writer indexes, ledger keys and values in restricted server storage and
private backups. Omit them from public checkpoints, HTTP, socket frames, exports, logs and
audit. Audit and skip reasons can show a public candidate ID and a coarse reason such as “The round has closed” or “The vote could
not be reapplied”. Public ops still carry the normal normalized public Workshop change.
Restoring a board version closes old voting rounds under the existing rule, and copies no old
private ledger or inverse intent into the new epoch.

## Contract changes for the accepted scope

These diffs are for implementation step 1. A shared client reads the service heads when the
existing `history` capability is advertised. Local adapters retain their history API. The shared
adapter captures the target and revision together and persists the immutable request in its
existing outbox.

`packages/model/src/wire.ts`

```diff
+export type SubmitOp =
+  | Exclude<Op, HistoryUndoOp | HistoryRedoOp>
+  | ((HistoryUndoOp | HistoryRedoOp) & { readonly expectedRevision: number });
+export type SubmitTxn = Omit<Txn, "ops"> & { readonly ops: readonly SubmitOp[] };
+
 export interface HelloFrame {
-  readonly protocol: 1;
+  readonly protocol: 2;
 }

 export interface SubmitFrame {
-  readonly txn: Txn;
+  readonly txn: SubmitTxn;
 }
```

`expectedRevision` is a nonnegative integer from the same read as the target. The server
compares both under the room lock after the receipt check, even if the same target reappears.
Local commands retain `Op` and `Txn`. Protocol 2 replaces protocol 1 in one step, with client
and server changing together under R-22. History starts empty.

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
+      readonly reason: "empty" | "expired" | "new-epoch";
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

### Schemas and fixtures

| File under `contracts-draft/`                                           | Change                                                                                                                                                                           |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schemas/model.schema.json`                                             | Add `submitOp` and `submitTxn`. Require integer `expectedRevision` ≥ 0 on history submits and exactly one op in a history request.                                               |
| `schemas/client-frame.schema.json`                                      | Set hello protocol to 2 and reference `submitTxn`.                                                                                                                               |
| `schemas/http.schema.json`                                              | Add closed `historyHead` and `myHistoryResponse` definitions. Require the declared fields and keep unavailable reasons to `empty`, `expired` and `new-epoch`.                    |
| `openapi.json`, `verify.test.ts` and fixtures                           | Regenerate the operation and validate the HTTP response, protocol 2 hello and the history submit variants. Update protocol fixture values including `examples/move-card.ndjson`. |
| `schemas/server-frame.schema.json` and `schemas/checkpoint.schema.json` | Existing shapes stay in use. Cover the absence of personal heads and private Workshop state in public frames and checkpoints.                                                    |

## Epoch, retention and recovery

A named version restore creates `(epoch + 1, 0)` under R-13 and clears all stacks. Apply
R-18 to outstanding requests and late responses. Old receipts can settle historical
outcomes without changing the new projection. Keep the verified same-epoch reset for
deletion undo. Refetch after its `ready` using the existing epoch's heads.

Explain that a named restore cleared undo history when the client encounters a new epoch.
History remains available for the current epoch up to 100 entries per actor per stack.
Use the `expired` reason for undo that runs past the cap. Only the actor's own new edit can
push an entry out, so no expiry notice is needed. Standalone text inverses stay out of the
stacks.

## Approved work order

| Step                               | Scope and evidence                                                                                                                                                                                                                                      | Acceptance                   |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| 1. Contract                        | Land protocol 2, `expectedRevision`, `myHistoryResponse`, schemas and fixtures in one commit. Check the current wire and HTTP contract together.                                                                                                        | T-03, T-06                   |
| 2. Server heads and client refetch | Run TR-46 T4 after reload and from a second tab. Check that newer placement is skipped and Yuki's text survives. Cover commits by the same actor in another tab, ack and rejection, ready, stale-target conflict, retries, retention and named restore. | C-04, P-03, A-04, T-03, T-06 |
| 3. Workshop compensation           | Cover `blanco.workshop.vote` undo and redo, one budget across tabs, the deadline and closed rounds, private ledger isolation, durable receipts and atomic rule revalidation.                                                                            | U-02, C-04, A-04, T-03, T-06 |
