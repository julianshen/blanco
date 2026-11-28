# TASK-13: personal undo and redo in the local adapter

Write directory: `packages/local/src/` (not `store.ts`). Depends on what is committed in
`packages/rules` and `packages/session`.

Read: `docs/specs/revisions.md` R-19 and R-24; `docs/specs/sync-and-server.md` "Personal undo"
and "Text undo and redo"; `docs/specs/contracts.md` "Local undo"; the new coordinator
declarations `HistoryPort` and `Session.history` in `packages/session/src/contracts.ts`, and
`JournalRecord.undoGroup` and `reverses` in `store.ts`; `packages/local/src/adapter.ts`.

The adapter declares `history` again, alongside `export`, and exposes `session.history`.

## Behaviour

1. **Targets.** `undoTarget()` is the newest journal record of this actor that is not an undo or
   redo, is not undone, and is within the last 200 such records `[draft]`. `redoTarget()` is the
   record most recently undone, while no ordinary transaction of this actor has committed since
   that undo. A transaction with an `undoGroup` stands for its whole group: undo reverses every
   member newest first, redo reapplies them oldest first. `subscribe` fires whenever a target
   changes.
2. **Write keys.** Each operation writes a set of keys: node existence, `pose`, placement
   (`parentId` and `order` together, with `pose` when `node.place` carries one, R-19 "restored
   together or not at all"), lock, asset references, one key per `props` path prefix written,
   one per text key, edge existence and edge body. Record them per journal record (compute on
   load if not stored).
3. **Eligibility (arch p15).** An inverse operation is eligible only if no later journal record
   that is not undone wrote any of its keys. Ineligible ones are skipped and reported in
   `Settlement.skipped` as `{ id, field, reason: "changed since" }`. Only the author's own
   transactions are targets.
4. **Commit.** The eligible inverse operations run through `runTransaction` as one transaction.
   If the pipeline rejects them (for example a domain rule), nothing is applied, outcome
   `noop`, and every inverse is skipped with the problem's message as the reason (R-19). The
   outcome is `applied` when nothing was skipped, `partial` when some were, `noop` when all were.
5. **Journal.** The undo is journaled like any transaction, with `reverses` set to the target,
   and the target's `undoneBy` set in the same write. Redo applies the undo record's inverse
   under the same eligibility check and clears `undoneBy`.
6. `history.undo` or `history.redo` naming a transaction that is not the current target:
   `RULE_VIOLATION`. Mixed with other operations in one submit: `VALIDATION`.

## Tests

- Undo then redo returns `canonicalJson` to the state after the original, then before it.
- arch p15: another transaction moves the same node after the one being undone; undoing the
  first leaves the newer position (`noop`, skipped with the reason), while a prop it also set is
  restored (`partial`).
- R-19: undo that would overfill a column under a hard limit is `noop` with the rule's reason.
- Placement is restored whole: `parentId` and `order` never split.
- An undo group of three transactions undoes and redoes as one.
- A new ordinary transaction after an undo clears the redo target.
- Undo state survives reopen (targets recomputed from the journal).
- The contract suite still passes with `history` declared.

## Review ruling (after verification)

From `reports/TASK-13-verify-codex.md`, RV13-01 to RV13-07. Fix all seven, each with the
verifier's reproduction as a failing test first.

- **RV13-01, RV13-05 (write keys).** A props write to path `p` conflicts with any later write to
  `p`, to a prefix of `p`, or to a path that has `p` as a prefix. An edge body write conflicts
  with any later write to that edge. Text keys are compared as whole `textKey` strings built by
  `textKey` in `@blanco/model`, never by splitting on `/`.
- **RV13-02 (undo of a creation).** Undoing a `node.add` is eligible only if no later live record
  wrote any key of that node or added, moved in or bound an edge to it or to a descendant. Adding
  a child counts as a write to the parent.
- **RV13-03 (redo stack).** Undo and redo form a stack: after undoing B then A, redo gives A then
  B. A new ordinary transaction empties the stack.
- **RV13-04 (own tombstone).** An id removed by an undo is not a tombstone for the redo of that
  same undo. Pass an `isTombstoned` that exempts exactly those ids.
- **RV13-06 (oversized groups).** Undoing or redoing an undo group submits one transaction per
  member, newest first for undo, all sharing a new undo group, each checked for eligibility on its
  own. A single member's inverse may use `maxOps` of twice the limit (R-24 "Inverse size").
- **RV13-07 (retry after reopen).** Store the outcome and skipped list in the new
  `JournalRecord.settlement` (committed) and return it for a retried undo or redo.

## Review ruling 2 (after re-verification)

From the "Re-verification" section of `reports/TASK-13-verify-codex.md`, RV13-08 to RV13-11.

- **RV13-08:** undo and redo records are writes like any other: their keys count in later
  eligibility checks, so a redo cannot overwrite a newer undo by anyone.
- **RV13-09:** creation protection covers descendants created by the target transaction itself.
- **RV13-10:** the transaction id of each member of a grouped undo or redo is derived as
  `<submitted txnId>/<member index>`; deduplication (hard rule 9) applies to the submitted id and
  to every derived id.
- **RV13-11:** a retried grouped receipt reports the same `affected` after reopen; keep what you
  need in the journal record's existing fields or `settlement`, and report if neither fits.

## Review ruling 3: redesign (supersedes items 1 to 3 and both earlier rulings where they conflict)

Three verification rounds found fifteen defects, twelve of them from two choices in this brief:
eligibility by scanning the journal for write keys, and a grouped undo stored as several
transactions. Neither is needed locally. Product p12 asks the local adapter for "history";
selective personal undo is listed among what **shared** adapters define (arch p11); and the lease
guarantees one writer, so the arch p14 last-writer test always passes on a local board
(`contracts.md` "Local undo"). Selective last-writer undo belongs to the shared authority, which
records the last writer per key at commit (arch p14), not by scanning.

Local history is a linear stack:

1. **Undo target:** the newest live (not undone) ordinary record of the board, if its actor is the
   session's actor; otherwise null. A group (`undoGroup`) is one entry.
2. **Redo target:** the top of the redo stack. Any ordinary commit empties it.
3. **One request, one write:** an undo or redo of an entry, including a whole group, is one pipeline
   call (with `maxOps` raised as R-24 "Inverse size" allows; a local journal never goes on the
   wire) and one atomic backend write that journals the undo record and sets or clears
   `undoneBy` on every member. No derived transaction ids.
4. **Outcome:** `applied`, or `noop` when the pipeline rejects (R-19), with the problem's message
   as the reason. No `partial` locally.
5. Delete the write-key machinery. Keep the RV13-03 (stack order), RV13-04 (own tombstone) and
   RV13-07 (stored settlement) fixes.

**Core test:** a seeded model check of 500 random sequences of do, undo, redo and reopen against a
reference list of scene snapshots with a cursor; after every step `canonicalJson` equals the
reference. Move the verifier's still-relevant probes into `undo.test.ts`. Drop the "newer position,
partial" test, which a linear stack cannot reach.

## Review ruling 4 (after verification of the rewrite)

From `reports/TASK-13-18-verify-codex.md`, RV13-16 to RV13-18.

- **RV13-17:** an undo group is one stack entry only while its records are contiguous and by one
  actor. A record by another actor between them splits the group: only the contiguous top run is
  the entry. No undo may remove or alter another actor's live record.
- **RV13-16:** a completed redo does not hide a legal redo after an actor switch; the redo stack
  is per actor and is emptied by any ordinary commit.
- **RV13-18:** the model check's expected state comes from its own reference model (snapshot list
  and cursor per actor), never from `undoTarget`, `redoTarget` or other implementation state.
  Kill the mutants the verifier listed.
