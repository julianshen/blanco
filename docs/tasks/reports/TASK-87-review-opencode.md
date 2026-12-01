# TASK-87 review: protocol 2 and authoritative undo heads

Status: one finding. The stack transitions, cap, restore clearing, GET scoping and commit/receipt
atomicity are sound in the reviewed diff. The finding is about the order and lock scope of the
pre-submit role gate.

## Finding: an identical retry is rejected before the receipt is consulted

**Where:** `apps/server/src/submit.ts:466` (pre-lock member/role gate). The receipt lookup starts
at `apps/server/src/submit.ts:481`, but the code at lines 466-478 returns before reaching it.

**Spec:** TASK-87 item 4 says the checks happen under the room lock in this order: receipt lookup
first, then role, epoch, author, `expectedRevision` and current head. The narrowed proposal puts
the live role before the receipt lookup, so the two documents conflict at this point. The
implementation currently follows neither literally: it checks role before the lock and then again
after the receipt lookup.

**Concrete failing scenario:** Ian, an editor, submits `role-retry` (`node.add`), receives an ack,
and the owner changes Ian's role to viewer. Ian resends the identical frame with the same txn ID
and payload. The stored receipt exists, but the pre-lock gate returns `PERMISSION_DENIED` before
the receipt can be replayed. If TASK-87's receipt-first wording is the intended contract, a lost
ack can no longer be recovered after a role change. The same root applies to a member removed
after the ack.

**Confirmed:** Yes, in a disposable copy outside the repository with a test appended to
`apps/server/src/recovery.test.ts`:

```text
REVIEW role retry {"t":"reject","txnId":"role-retry","problem":{"code":"PERMISSION_DENIED","message":"Role cannot change the document", ...}}
expected { t: 'ack' } to match object { t: 'reject', ... }
```

**Suggested resolution:** Decide whether a demoted actor may replay a stored receipt. If yes,
remove the pre-lock gate and use the live role check after the receipt lookup. If no, keep the
denial but change TASK-87 so the exception is explicit, and still move the authoritative check
under the existing room lock. The current pre-lock check also duplicates the live check, so only
the locked copy should remain.

## Other reviewed areas

- **Stack transitions:** own undoable edits push Undo and clear Redo; an own text edit with an
  active Redo clears Redo without an Undo entry; a normal edit after an undo pushes and clears;
  applied/partial/noop/rejection paths match R-25. Targeted R-25 and TASK56-11 tests pass.
- **Receipt-before-revision:** once the pre-lock gate is passed, the stored receipt is replayed
  before epoch, author, revision and current-head checks. The existing stale-revision,
  stale-head and identical-retry tests pass.
- **Room lock:** submit, receipt, history transition and commit are inside `withLock`; the only
  check outside it is the finding above.
- **Cap and expired:** 100 entries per stack, oldest dropped, `trimmed` kept across pops, and
  `expired` returned when the capped stack is exhausted. The cap test passes.
- **Restore:** `restoreVersion` deletes all `actor_history` rows in the same transaction and GET
  reports `new-epoch` with revision 0. The restore assertions pass.
- **GET /history/me:** returns the token actor's row and board epoch/head from one SQL statement,
  sends `Cache-Control: private, no-store`, returns 401 unauthenticated, 404 for a nonmember and
  403 for a viewer. The R-25 route test passes.
- **Atomicity:** the history upsert is in `PgliteStorage.commit` alongside the commit, receipt,
  links, tombstones, outbox and head update. The R-25 crash test passes after restart.

## Verification performed

Disposable copy outside the repo, current uncommitted tree, deleted afterwards:

```text
npx vitest run apps/server/src/recovery.test.ts -t 'R-25|TASK56-11'  → 6 passed
npx vitest run apps/server/src/crash.test.ts -t 'R-25'                → 1 passed
npx vitest run contracts-draft/verify.test.ts -t 'R-25'               → 2 passed
```

The added role-change probe was the only failing test; it is not in the repository.
