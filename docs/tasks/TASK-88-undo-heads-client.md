# TASK-88: shared client reads the authoritative undo heads (R-25 step 2, client half)

TASK-87 (server, protocol 2, `expectedRevision`, `GET /boards/{boardId}/history/me`) is in the
working tree, uncommitted. It is committed together with this task, because the shared browser
suite fails until the client sends `expectedRevision` (TASK65-05 / TASK65-03 Undo click gets
`VALIDATION`). Read the accepted R-25 in `docs/specs/revisions.md`, the narrowed
`docs/proposals/undo-history.md` section 1, and `docs/tasks/reports/TASK-87-codex.md`.

Write: `packages/shared-client`, `packages/session` only if the history port's public contract
must change (say why; keep Konva and Yjs out, hard rule 2), `apps/demo/src` and `apps/demo/e2e`,
and the TASK-87 files only to fix what this task exposes. Never check out, restore or stash any
file.

## Behaviour

1. The shared adapter's history port takes its Undo and Redo targets and revision from
   `getMyHistory`, not from the session's own submissions. Remove the TASK-87 temporary type
   assertion; history submits are built as `SubmitTxn` with the revision read together with the
   target.
2. Refetch after `ready` (including after reset and reconnect), after every commit whose actor is
   the signed-in user (from this tab or another), and after this session's own history ack or
   rejection. Discard a response for another board, actor or epoch, or with a lower revision
   than one already held; at equal revision prefer the higher `asOfSeq`. No polling.
3. Undo and Redo are unavailable while a read is outstanding after a known change, while the
   session's own outbox has unresolved entries, while disconnected, and for viewers. Never
   enable a button on a guessed target.
4. `CONFLICT` "History changed. Refresh and try again." refetches and shows that message; it never
   resubmits automatically. `partial` and `noop` keep showing the skipped fields and reasons as
   today (sync-and-server "Personal undo").
5. Unavailable reasons map to user text: `expired` "Earlier undo history expired"; `new-epoch`
   "Undo history was cleared when the board was restored". `empty` is the ordinary disabled
   state. Add any new string to the Copy table in `docs/design/design-system.md` only if the
   design gives it; otherwise list it in the report as undrawn copy (R-15).
6. Local boards are unchanged: no network call.

## Tests (cite R-25, C-04, T-03, T-06, TR-46 T4)

Unit tests in `packages/shared-client` for the refetch triggers, stale-response discard, the
availability rules and the CONFLICT path. In the shared browser suite: TR-46 T4 — Ian moves the
card, Yuki edits its text, Ian reloads and undoes the move from the reloaded tab and her text
survives; Ian undoes from a second tab after acting in the first, and the first tab's buttons
follow without reload; a third person's later move makes placement undo skip with its reason.
The existing TASK65-05 / TASK65-03 case must pass again. Mutation-test the own-actor refetch,
the stale-response discard and the outbox gate.

Desktop and phone screenshots of the enabled and unavailable states (runtime-verify evidence).
Physical devices are not verified; say so.

## Report

`docs/tasks/reports/TASK-88-codex.md`, Prettier-formatted, with `npm run check`,
`npm run e2e:shared -w apps/demo`, `npm run e2e -w apps/demo`, `npm run e2e:offline -w apps/demo`
and mutation results.
