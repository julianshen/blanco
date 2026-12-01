# TASK-86b: record the owner's R-25 ruling and narrow the proposal

The owner accepted R-25 on 2026-12-01 in the reduced form below. Docs only.

Write: `docs/specs/revisions.md`, `docs/proposals/undo-history.md`,
`docs/reviews/DISPOSITION.md`, and the report. Nothing else.

## The ruling (record it exactly)

1. **History across reloads and tabs: accepted.** The server keeps per-actor undo and redo heads
   for the current epoch, read with `GET /boards/{boardId}/history/me`. Undo and redo submits
   carry `expectedRevision`. **No `history.changed` frame and no private notice outbox:** a
   client refetches its heads when it sees a commit whose actor is itself (from any tab), after
   its own history ack or rejection, and after `ready`. A stale target gets `CONFLICT` and a
   refetch.
2. **No migration or mixed-version rollout (R-22).** Protocol 2 replaces protocol 1 in one step,
   client and server together. History starts empty. Drop the cutover, legacy import,
   `before-cutover` reason and mixed-rollout material.
3. **Retention:** history lasts for the current epoch, capped at 100 entries per actor per stack
   (working default, held in one constant). A named version restore clears all stacks. Because
   only the actor's own new edit can push an entry out, no expiry notice is needed; keep the
   `expired` reason for an undo that runs past the cap.
4. **Deletion undo: deferred.** Keep the verified same-epoch reset (TASK-56). `history.restore`
   stays in the proposal as a deferred option and stays open in DISPOSITION.
5. **Workshop: accepted for `blanco.workshop.vote` only**, as plugin-owned compensation with the
   ledger kept on the server. Undo and redo follow the voting deadline: after a round closes they
   are skipped, because U-02 freezes results per round and allows no votes after closing.
6. **Standalone text undo: not in scope.** Text inverses stay out of the stacks.

## Changes

- `revisions.md`: move R-25 to **Accepted** (index row status `accepted`), in the R-22 format:
  Source, Ruling (the owner, 2026-12-01, accepted the reduced form), the six points, and what
  stays open.
- `undo-history.md`: mark it accepted as narrowed; strike or rewrite the frame, cutover and
  rollout parts; mark section 2 deferred; replace the work table with the approved order:
  step 1 contract (protocol 2, `expectedRevision`, `myHistoryResponse`, schemas, fixtures, in one
  commit), step 2 server heads plus client refetch with TR-46 T4 after reload and from a second
  tab, step 3 Workshop compensation.
- `DISPOSITION.md`: the three undo items: the first and third become "ruled, R-25", deletion
  undo stays open and says "deferred under R-25".

## Report

`docs/tasks/reports/TASK-86b-codex.md`, Prettier-formatted, with `npm run check` output.
