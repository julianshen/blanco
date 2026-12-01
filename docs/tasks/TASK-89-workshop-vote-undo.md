# TASK-89: Workshop vote undo by compensation (R-25 step 3, U-02)

Shared undo history is committed (`b8f43ee`, TASK-87 and TASK-88). This is the last approved
R-25 step. Read the accepted R-25 (point 5), `docs/proposals/undo-history.md` sections 3 and
"Workshop compensation design", U-02 in `docs/specs/domains.md` and `docs/specs/acceptance.md`,
R-19, and how the server applies `plugin_private_state` today (`apps/server/src`,
`plugins/workshop/src/rules`).

Write: `plugins/workshop/src/rules`, `apps/server/src`, `contracts-draft/storage.sql` and its
tests if the private tables change, `apps/demo/e2e` for the browser case. No wire or HTTP shape
change is expected; if one is needed, stop and report before making it. Never check out,
restore or stash any file.

## Behaviour

1. Only `blanco.workshop.vote` (vote and retract) becomes undoable. Every other private-writing
   command still clears Redo and stays out of Undo (TASK-87 behaviour).
2. At commit the server stores a server-only compensation intent from the accepted effect: round,
   candidate, actor, delta, and the per-`(round, candidate, actor)` last writer, scoped to board,
   epoch and rules version. It is in restricted storage and never appears in checkpoints, HTTP,
   frames, exports, logs or activity.
3. Undo re-runs the Workshop rule with the inverse delta under current rules, budget and
   deadline. Contribution and budget change are one indivisible group (R-19) with
   `validateFinal`. Redo inverts the committed undo the same way.
4. Skipped with a public reason, whole group: a newer writer for that contribution, a removed
   candidate, a closed round (U-02 freezes results; no votes after closing), or not enough
   points for a redo. Role or epoch change rejects before planning.
5. Another actor's votes and the same actor's independent votes on other ideas are preserved.
6. A named restore starts the new epoch with no intents and closes old rounds (existing rule).

## Tests (cite R-25, U-02, R-19, C-04)

Server and rules: undoing the last point frees it; two tabs on one account cannot double-spend
through undo and redo; redo against a spent budget skips atomically; a later vote by someone
else and an independent same-actor vote survive; a closed round skips undo and redo; demotion
between vote and undo rejects; a crash before and after persistence leaves budget, public map,
receipt and heads consistent; the private intent and ledger never appear in a checkpoint, an
HTTP body, a frame or activity (assert by searching serialised output for the ledger key and
value). Browser (shared suite): a member votes their last point, undoes, sees the point back and
can vote another idea; after the facilitator closes the round, Undo shows the skip reason.
Mutation-test the closed-round skip, the newer-writer skip and the redaction.

Desktop and phone screenshots of the vote undo and the closed-round skip. Physical devices not
verified; say so.

## Report

`docs/tasks/reports/TASK-89-codex.md`, Prettier-formatted, with `npm run check`, all three demo
suites and mutation results. If ports 4173 and 4174 are busy, run the default and offline suites
in a disposable copy on other ports and say so.
