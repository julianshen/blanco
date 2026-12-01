# TASK-90: offline queue overflow (C-06, T-07, arch p25)

The owner asked for a recommendation and the coordinator set a working default on 2026-12-01: a
shared board holds at most **1,000 unsent transactions**. It is one named constant in
`packages/shared-client`, so the owner can change it in one line. Read C-06 in
`docs/specs/product.md`, T-07 in `docs/specs/acceptance.md`, the "Queue overflow" row in
`docs/design/screens.md` and the sync-status rows of `collab.sync-status` in
`.claude/feature-map.yaml`.

Write: `packages/shared-client`, `packages/react` (sync status and the overflow notice only),
`apps/demo/src`, `apps/demo/e2e`, and the Copy table in `docs/design/design-system.md` if the
string is not yet listed. No wire or HTTP change. Never check out, restore or stash any file.

## Behaviour

1. When the pending count (persisted outbox, the same number "Pending sync · n changes" shows)
   reaches the limit, a new local edit is refused before it is applied: no optimistic change, no
   outbox entry, and the board does not move. Queued transactions are never dropped, reordered or
   merged (hard rules 8 and 9).
2. The board shows _"Too many unsent changes. Save an editable file to keep them."_ with a "Save
   editable file" action, which uses the existing native export path. Desktop and phone. Theme
   tokens only; phone targets at least 44 × 44 px.
3. When acks bring the count below the limit, editing resumes and the notice goes away without a
   reload. A reload while over the limit keeps the queue and the notice.
4. Undo and Redo count as edits for the limit. Presence and text drafts that never enter the
   outbox are not counted.
5. Local boards are unchanged.

## Tests (cite C-06, T-07, hard rules 8 and 9)

Unit tests in `packages/shared-client` with a small injected limit: refusal at the limit, nothing
applied or queued, resume after acks, survives reopen of the pending store. Browser (offline or
shared suite, whichever owns offline shared editing): go offline, reach a small test limit, see
the notice and the action, reconnect, the queue drains to "Synced" and editing resumes. Keep the
production constant at 1,000 and inject the small value only in tests. Mutation-test the refusal
check and the resume path.

Desktop and phone screenshots of the notice. Physical devices not verified; say so.

## Report

`docs/tasks/reports/TASK-90-codex.md`, Prettier-formatted, with `npm run check`, all three demo
suites and mutation results. If ports 4173 and 4174 are busy, run the default and offline suites
in a disposable copy on other ports and say so.
