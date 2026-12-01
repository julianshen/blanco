# TASK-87: protocol 2 and authoritative undo heads on the server (R-25 steps 1 and 2, server half)

R-25 was accepted on 2026-12-01 in a reduced form. Read the R-25 entry in
`docs/specs/revisions.md` and `docs/proposals/undo-history.md` as narrowed by TASK-86b first. The
ruling governs where the proposal says more.

The contract and the server half land together, so no field is accepted without being checked.
The client half (reading heads, refetching, enabling the buttons, browser tests) is TASK-88.

Write: `packages/model/src/wire.ts`, `packages/model/src/http.ts` and their tests,
`contracts-draft/` (schemas, fixtures, `verify.test.ts`, regenerated `openapi.json`; never
hand-edit it), `apps/server/src`, and only the parts of `packages/shared-client` and
`apps/demo/e2e` needed for the protocol bump to keep passing (the hello value and test frames).
Do not change client undo behaviour here. Never check out, restore or stash any file.

## Behaviour

1. **Protocol 2.** `HelloFrame.protocol` becomes `2` everywhere in one step (R-25 point 2). A
   hello with protocol 1 is refused with the existing incompatible-version path, or the nearest
   existing problem code if none exists; say which in the report. No dual support.
2. **`expectedRevision`.** `history.undo` and `history.redo` submits carry a required
   nonnegative integer `expectedRevision`. Use direction-specific types as the proposal drafts
   (`SubmitOp`, `SubmitTxn`) only if keeping `Op` unchanged is simpler for local adapters;
   otherwise add the field to the history ops directly. Decide, keep it in one place and explain.
3. **Heads.** Per `(boardId, epoch, actorId)`: an undo stack, a redo stack and a monotonic
   revision, persisted in the same database transaction as the commit, receipt and links. Rules
   from the proposal, section 1: an own undoable edit pushes onto Undo and clears Redo; an own
   edit without an inverse clears Redo; others' edits change nothing; `applied` or `partial`
   consumes the source and pushes the reversing commit onto the other stack; `noop` consumes
   with a reason; a rejection changes nothing. Redo targets the undo commit ID.
4. **Checks under the room lock, in this order:** receipt lookup first (an identical retry
   returns the stored receipt), then role, epoch, author, `expectedRevision` and that the target
   is the current head. A mismatch is `CONFLICT` with "History changed. Refresh and try again."
   Existing R-19 validation is unchanged.
5. **Cap.** 100 entries per stack per actor, one named constant. Pushing past it drops the
   oldest; undoing past the bottom of a capped stack reports `expired`.
6. **Named version restore** starts the new epoch with empty stacks and revision 0.
7. **`GET /boards/{boardId}/history/me`** (`getMyHistory`, min role editor,
   `Cache-Control: private, no-store`) returns `myHistoryResponse`: `boardId`, `actorId`,
   `epoch`, `asOfSeq`, `revision`, `undo` and `redo` as `HistoryHead` (`target` with `txnId`, or
   `unavailable` with `empty`, `expired` or `new-epoch`). Read role, head and stacks in one
   snapshot. Existing 401, 403 and 404 semantics.
8. No `history.changed` frame. Deletion undo keeps its reset path. Workshop compensation is a
   later task: a private-writing command keeps clearing Redo and stays out of Undo.

## Tests (cite R-25, C-04, T-03, T-06, TR-46 T4)

Server: stack transitions for applied, partial, noop and rejection; a stale `expectedRevision`
and a stale head both give `CONFLICT`; an identical retry after the head moved returns the
original receipt; a changed payload under the same ID gives `ID_REUSE`; another actor's edit
leaves my heads alone; the cap and `expired`; a restore empties stacks; a crash after commit
keeps heads and receipt consistent (extend `crash.test.ts`); protocol 1 hello is refused; the
GET route returns only the caller's heads, is `no-store`, and refuses a viewer.
Contracts: positive and negative schema cases for the new fields and body, regenerated OpenAPI.
Mutation-test at least the revision check, the receipt-before-revision order and the cap.

## Report

`docs/tasks/reports/TASK-87-codex.md`, Prettier-formatted: decisions taken (point 2, the
protocol-1 problem code), the files changed, `npm run check`, `npm run e2e:shared -w apps/demo`,
`npm run e2e -w apps/demo` and mutation results.
