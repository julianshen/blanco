# TASK-91: a demoted author's resend gets the stored receipt (hard rule 9, T-03)

Found in the TASK-87 review (`docs/tasks/reports/TASK-87-review-opencode.md`); it predates
TASK-87. The owner accepted the recommendation on 2026-12-01.

Scenario: an editor submits a transaction, the server commits it, the `ack` is lost, the editor is
demoted to viewer, and the browser resends the same transaction. Today the resend is refused with
`PERMISSION_DENIED` by the role check before the receipt lookup, so the client never learns that
its change was saved.

Write: `apps/server/src` and its tests only. No wire or HTTP shape change. Never check out,
restore or stash any file.

## Behaviour

1. Replaying a stored receipt for an identical `(boardId, txnId)` and payload digest needs board
   membership only, not editor rights. The replay returns the original receipt unchanged.
2. A non-member (removed from the board) is still refused, before any receipt is read.
3. A changed payload under the same ID is still `ID_REUSE`. A new transaction from a viewer is
   still `PERMISSION_DENIED`.
4. Remove the duplicate pre-lock role check (around `submit.ts` 466–478) if the in-lock order
   (receipt, then role, epoch, author, `expectedRevision`, head) makes it redundant; keep
   membership before the lock. Say in the report what you removed and why.
5. History submits follow the same rule: an identical `history.undo` or `history.redo` resend
   after demotion replays its receipt and does not move the heads again.

## Tests (cite hard rule 9, T-03, R-25)

Editor commit, lost ack, demotion, resend returns the original `ack` with the same seq and no
second commit; same for a history submit; removed member resend refused; viewer's new
transaction refused; changed payload `ID_REUSE`. Mutation-test the membership check and the
receipt-before-role order.

## Report

`docs/tasks/reports/TASK-91-opencode.md`, Prettier-formatted, with `npm run check` and
`npm run e2e:shared -w apps/demo`.
