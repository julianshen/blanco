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
