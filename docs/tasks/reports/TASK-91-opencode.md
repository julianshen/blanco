# TASK-91 report: a demoted author's resend gets the stored receipt

Status: implemented and verified in `apps/server/src`. No wire or HTTP shape changed.

## Change

`apps/server/src/submit.ts` previously checked editor/owner role twice before the receipt was
used: once outside the room lock and once inside it before the replay. Both role checks moved
after the receipt lookup. The membership checks remain:

1. The pre-lock membership check stays before the room lock.
2. The in-lock membership check stays before any receipt read, so a member removed after the
   first check is still refused without reading a receipt.
3. The board and live membership are checked, then the receipt is read. An identical receipt is
   replayed for any current member, including a viewer.
4. Only a request without a receipt reaches the editor/owner role check and then epoch, author,
   history revision and head checks.

This removes the duplicate pre-lock role check and makes the in-lock order receipt before role.
An identical resend after demotion now returns the stored `ack` with the original seq; a new
viewer transaction still returns `PERMISSION_DENIED`; a changed payload under the same ID still
returns `ID_REUSE`. History submits take the same path, so a demoted history resend replays its
receipt without touching the heads again.

## Tests

- `apps/server/src/submit.test.ts:197` — editor commits, ack is lost, editor is demoted to viewer,
  identical resend returns the same `ack`, no second commit; changed payload is `ID_REUSE`; new
  viewer transaction is `PERMISSION_DENIED`. Cites hard rule 9 and T-03.
- `apps/server/src/submit.test.ts:227` — a removed member's resend is refused and the receipt
  reader is not called. Cites hard rule 9 and T-03.
- `apps/server/src/recovery.test.ts:1772` — a history Undo commits, the author is demoted, the
  identical Undo resend replays the same `ack` at seq 2, commit count and head stay at 2, and the
  redo head still contains `undo-add`. Cites hard rule 9 and R-25.

## Verification

Current working tree `npm run check` failed in the concurrent Codex work, before reaching these
changes:

```text
e2e/shared-server.test.ts(691,31): error TS2339: Property 'txnId' does not exist on type 'ServerFrame'.
```

A disposable copy outside the repository, at committed baseline `501def4` with only this task's
three `apps/server/src` files applied and the concurrent demo/shared-client edits reverted to
`501def4`, passed:

```text
npm run check
Test Files  106 passed (106)
     Tests  1309 passed (1309)
```

The same copy passed the shared browser suite:

```text
npm run e2e:shared -w apps/demo
29 passed (2.1m)
```

The copy was deleted. No repository file outside `apps/server/src` was edited.

## Mutations

Run against the task tests in a disposable copy of the current server code:

- **Remove the membership refusals** while keeping the role check after the receipt lookup: the
  removed-member test failed because the identical resend replayed `ack` instead of `reject`.
- **Move the role check before the receipt lookup**: the demoted regular resend failed with
  `PERMISSION_DENIED` instead of the stored `ack`, and the demoted history resend failed the same
  way.

Both mutations were reverted by deleting the disposable copy. The unmodified three TASK-91 tests
passed before the mutations.
