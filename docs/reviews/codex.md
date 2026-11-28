<!-- Captured from the Codex terminal (t26) by the coordinating agent: Codex ran in a read-only sandbox and could not write this file itself. Text is as printed, with terminal line wrapping. -->

# Review by Codex: technical correctness of sync and data design

## Summary

The digests preserve the central architecture: ordered structural transactions, field-scoped text engines, durable acknowledgments and one logical room writer. They are not yet
sufficient to implement recovery safely: simultaneous retries, checkpoint reconciliation and epoch changes need explicit transition rules. R-11 does not handle equal order keys, and R-
12’s deletion wording does not specify how tombstones survive log compaction. Several source requirements concerning undo and private-state restoration have disappeared from the sync
digest. The proposed dependency table is represented in policy.js, but its plugin-rules boundary has a verified enforcement bypass.

## Findings

### CX-01 Concurrent retries need a receipt check inside room serialization

• Severity: major

• Where: docs/specs/sync-and-server.md > Submission > Server steps 1–4

• Source: “Return the original result for the same request” and “Under room serialization or lock, read epoch, ACL, head and current state” (arch p14).

• Problem: The numbered algorithm checks receipts before acquiring the room lock and never requires a second check. Two submissions of the same ID can both miss the receipt; after the
  first commits, the second can expand the operation again. A database uniqueness constraint may prevent a second durable effect, but does not specify how the losing attempt returns the
  original result instead of a conflict or generic failure. This is an unresolved race in the source-derived algorithm, not a claim that the source explicitly permits duplicate commits.
  The same critical section needs to evaluate current authorization; merely reading ACL after an earlier authorization check is insufficient if membership changes while waiting.

• Fix: Add: “Inside room serialization, recheck live authorization and the receipt before expansion. Compare the authenticated actor and a deterministic digest of the original normalized
  request, independent of current scene state. A matching receipt returns its stored result; mismatched content returns ID_REUSE. If a unique-key race occurs, roll back and re-read the
  winning receipt under current authorization. Never publish or advance the projection for the losing attempt.”

### CX-02 A restore needs an epoch barrier for pending work and asynchronous responses

• Severity: major

• Where: docs/specs/sync-and-server.md > Session states, Submission > Client, WebSocket frames; docs/specs/revisions.md > R-13

• Source: “If the epoch changed, correct the view and isolate pending work” (arch p18); “Apply in order through ready before going online” (arch p13).

• Problem: The digest says not to resend old-epoch transactions, but does not explicitly remove their speculative overlays on reset. It also omits the source’s apply-through-ready gate.
  R-13 restarts sequence numbers at zero without defining how late ACKs, buffered commits, or an earlier checkpoint fetch are fenced off. For example, an epoch-3 checkpoint fetch can
  complete after an epoch-4 reset, or an old ACK at seq 42 can be mistaken as covered by epoch 4’s seq 42. Either can install stale state or settle the wrong pending layer. Generic
  “ignore duplicate seq values” must not operate across epochs.

• Fix: Add: “An epoch change immediately isolates old pending overlays and text bindings as drafts. Bind checkpoint fetches and buffered frames to a handshake generation and epoch;
  discard superseded responses. Compare watermarks as (epoch, seq), never seq alone. Old receipts may record historical outcomes but cannot mutate the new projection. Become online only
  after the matching checkpoint and contiguous prefix through ready have been applied. Old work requires preview, separate save or explicit reapplication.”

### CX-03 Reset recovery does not reconcile pending transactions already included in a checkpoint

• Severity: major

• Where: docs/specs/sync-and-server.md > Session states > Reset path; Submission > Client

• Source: “If ACK arrives first, record the receipt and wait for the commit or a checkpoint covering its seq” (arch p14); snapshot / subscribe reads “confirmed state plus the pending
  overlay” (arch p8).

• Problem: Own-commit handling removes a speculative layer, but reset handling only installs a checkpoint and applies later frames. If a transaction committed while disconnected and both
  its commit and ACK were lost, the checkpoint may already include it while its local layer remains pending. Resending correctly returns the original ACK, but its commit can be older
  than the checkpoint and will never be replayed. The digest does not require removal of that layer when an ACK is covered, nor explain reconciliation before replaying dependent work.
  Reapplying an already represented domain action can duplicate visible effects or produce false validation failures. This recovery gap remains even with correct server deduplication.

• Fix: Add: “On checkpoint installation, reconcile pending IDs with durable receipts. For an accepted receipt in the checkpoint’s epoch at or below its seq, remove the speculative layer
  without applying the operation again and settle the receipt. Keep unresolved work identifiable and query or retry its original ID to learn its outcome. Replay remaining pending
  transactions in dependency order only after reconciliation. A checkpoint from another epoch does not establish coverage.”

### CX-04 Compaction must retain deduplication and tombstones independently of prunable commits

• Severity: major

• Where: docs/specs/revisions.md > R-12 Yjs granularity; docs/specs/sync-and-server.md > Storage

• Source: “tombstones retain deleted IDs through compaction” and “Retain permanent deduplication data, required tombstones and traceability” (arch p19).

• Problem: R-12 says “The tombstone lives in the commit log”, while the storage digest calls for compaction but does not carry forward the permanent-deduplication retention requirement.
  Keeping a deletion only in a log segment that can be compacted away contradicts the requirement unless retained tombstone records are specified. Keeping receipts only as long as their
  commits also lets a late same-ID retry execute again. Equal canonical scene digests cannot detect either loss because the visible scene does not encode retry history or deleted
  identities. This is a defect in the proposed handling of R-12, rather than a repetition of the earlier Yjs-granularity question.

• Fix: Replace the R-12 sentence with: “Deletion tombstones are authority metadata outside Yjs and survive log compaction in retained records or checkpoints. Preserve permanent
  transaction deduplication outcomes independently of prunable commit bodies. Compact only after verifying both scene replay and retained authority metadata. Dropping live field
  documents does not discard engine history required by retained checkpoints or any supported deletion undo.”

### CX-05 R-11 cannot insert between equal keys and leaves authoritative rebalance unresolved

• Severity: major

• Where: docs/specs/revisions.md > R-11 Order keys; docs/specs/architecture.md > Document model > Order; docs/specs/sync-and-server.md > Reference limits

• Source: “Sort order keys as ASCII strings and break ties by id. Rebalance in one authoritative transaction” (arch p5); “Limit each transaction to 100 operations” (arch p18).

• Problem: The source explicitly supports equal keys. Two concurrent insertions into an empty parent both receive h under R-11, so their order is determined by ID. A later insertion
  between those two objects cannot generate a string strictly between h and h. The only stated rebalance trigger is exceeding 32 characters, which does not handle this case. Rebalancing
  a parent with more than 100 children also needs a bounded authoritative operation or another defined mechanism; splitting per-child updates conflicts with atomic rebalance. Concurrent
  moves against a rebalance need a stale-anchor rule. These are concrete gaps in the new scheme, beyond the original OD-04 choice of algorithm.

• Fix: Add: “Order intent names neighboring object IDs. The authority resolves them against current sibling order under the room lock. Equal-key or exhausted intervals trigger atomic
  rebalance before placement; missing or changed anchors have an explicit reject/recompute policy. Define a bounded server-expanded rebalance operation and its limits so large parents do
  not require clients to exceed the operation cap or split the atomic change.” Also specify a deterministic tie-break among multiple shortest valid generated keys; “shortest” alone does
  not select one.

### CX-06 Text undo omits replayable inverses and authoritative scope checks

• Severity: major

• Where: docs/specs/sync-and-server.md > Conflicts > Personal undo

• Source: “Group by editing intent using engine-tracked local origins and replayable inverses. The server checks target and eligible scope” (arch p15).

• Problem: The digest retains local origins and redo preconditions but drops both replayable inverses and the server’s target/scope check. A developer can interpret local-origin tracking
  as sufficient authorization for an incoming text inverse, although a client can submit an operation against another author’s changes or the wrong text field. The earlier R-02/F-02
  resolution correctly separates structural and text undo, but does not supply these omitted requirements. Conditional structural undo also needs its eligible subset checked against
  final-state rules; last-writer eligibility alone does not make a move back into a now-full WIP column valid.

• Fix: Add: “Text undo submits a replayable inverse associated with the original editing intent. The authority checks author, target transaction, epoch, field confinement and eligible
  scope. Run the resulting structural or text change through ordinary authorization and final-state validation before commit. Define how ineligible or domain-invalid undo groups produce
  partial/noop and skipped reasons; do not independently restore members of an indivisible pose or parentId/order group.”

### CX-07 Restore and backup omit private-rule-state semantics

• Severity: major

• Where: docs/specs/sync-and-server.md > Storage > plugin_private_state and named restore

• Source: “Restore closes an old vote. Start a new round for new votes” and “Back up private rule state separately. Restoring a public version does not copy an old round’s private
  votes” (arch p19).

• Problem: The digest preserves exclusion of private records from public snapshots but omits their separate backup requirement and the close/new-round behavior on restore. A scene-plus-
  engine checkpoint therefore appears sufficient for recovery, although it cannot reconstruct private eligibility or per-person budgets. A restored canvas can also display an old round
  without a rule describing why it is closed, inviting new votes against incomplete or incorrectly copied private state. The full source already settles this; no new product decision is
  needed.

• Fix: Add: “Back up private rule state separately from public checkpoints. Public version restore does not copy historical private votes into the new epoch; close the restored old round
  and require a new round for further voting. Disaster recovery restores the appropriate private ledger together with the authoritative epoch and committed public outcomes. Preserve
  atomicity between private rule writes and the corresponding document commit.”

### CX-08 HTTP idempotency receipts need atomic persistence with resource creation

• Severity: major

• Where: docs/specs/sync-and-server.md > Storage > http_idempotency; HTTP

• Source: “Persist receipts with creation of rooms, versions and invitations” (arch p19).

• Problem: The storage digest retains the idempotency key scope and current-authorization check, but drops atomic receipt persistence for these HTTP creations. The document-commit
  transaction does not by itself cover HTTP-created resources. A crash after creating a room/version/invitation but before saving its idempotency result can cause the original retry to
  create a second resource. Merely accepting Idempotency-Key on POST /boards is insufficient.

• Fix: Add: “Create rooms, named versions and invitations together with their HTTP idempotency receipts in the same database transaction. Concurrent same-key requests return the
  persisted original outcome after current authorization is rechecked. Never publish a successful result before both the resource and receipt are durable; version publication also waits
  for its immutable checkpoint to be readable.”

### CX-09 Plugin rules can bypass the enforced boundary through a package self-import

• Severity: major

• Where: tools/eslint/policy.js > PLUGIN.pureSubtree; tools/eslint/boundaries.js > check; docs/specs/revisions.md > R-06

• Source: “Trusted rules, database and object store” are server dependencies (arch p4); R-06 additionally requires that src/rules “may not import the plugin’s UI”.

• Problem: The policy table expresses the proposed boundary correctly, but the checker returns early for name === from, before enforcing pureSubtree or deep-import restrictions. In-
  memory ESLint checks using the real rule at plugins/kanban/src/rules/probe.ts produced escape for import "../index"; but no messages for import "@blanco/plugin-kanban"; or import
  "@blanco/plugin-kanban/src/index";. Thus trusted rules can reach the plugin UI through their own package entry point despite the claimed enforcement. No probe file was created. This is
  an enforcement defect in the proposed F-03/R-06 resolution, not another objection to the package layout.

• Fix: In pureSubtree, validate self-imports before the general same-package early return: allow only the explicit rules subpath or resolved files inside the rules subtree, and reject
  the root UI entry and other deep paths. Add both package self-import cases to the boundary tests. Keep ordinary UI-to-rules imports allowed.

## Checked and found correct

• Architecture digest matches arch p4’s source module table; R-05 through R-08 are identified as proposed widenings. policy.js mirrors their workspace allowlists. The verified
  enforcement exception is CX-09.

• R-10 marks expanded domain command IDs provisional rather than asserting they are the source spellings. R-13 consistently reserves epoch zero for the no-baseline handshake; the
  transition gaps are CX-02 and CX-03.

• Durable commit, receipt, audit and outbox ordering, either ACK/commit arrival order, dependency rejection and at-least-once outbox delivery are preserved from arch p14 and p19.

• Incremental catch-up/live-tail boundary, fresh tickets, frozen reset snapshots and buffer-overflow restart are preserved from arch p13. Remaining reset obligations are listed above.

• Atomic pose and parentId/order semantics, isolated text integration, rejected-text binding rebuild and prohibition on inverse deletion as rollback match arch p15.

• The one-document-per-field interpretation is explicitly provisional; field confinement is still required. Visible text is not substituted for engine checkpoints, and native files are
  not reconnect baselines.

• Canonical digest rules match arch p24, including ASCII ID ordering, UTF-16 object-key ordering, number serialization, semantic array order and exclusion of engine internals.

## Not checked

• Missing engineering-package schemas, SQL DDL and original declarations; F-01 remains open and is not repeated as a new finding.

• Runtime Yjs/OT convergence, database crash behavior, browser persistence, physical-device IME and performance. These are specification findings, not observed application failures.

• Product/design fidelity, Chinese editions and unrelated domain rules.

• A full build/test gate was not run for this documentation review; the boundary counterexample was checked directly in memory. No repository files were changed. The attempted report
  write was rejected by the read-only sandbox.
