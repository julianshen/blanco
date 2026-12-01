# TASK-86: shared undo history proposal (design only, no code)

Three open items in `docs/reviews/DISPOSITION.md` share one cause: the wire carries no undo history.
This task writes one proposal that covers all three, for the owner to accept or reject. Nothing is
built until the owner rules.

Write: `docs/proposals/undo-history.md` (new) and a `proposed` entry R-25 in
`docs/specs/revisions.md` (index row plus section) that points at it. Do not edit `apps/`,
`packages/`, `plugins/`, `contracts-draft/` or `tools/`. OpenCode may be working in `tools/perf`.
Never check out, restore or stash any file.

Read: `docs/specs/sync-and-server.md` "Personal undo (p15)" and TR-46 T4; arch p15 and p18 in
`docs/source/text/` (quote what you rely on, with page); `docs/specs/revisions.md` R-18, R-19,
R-13; `docs/specs/contracts.md` "Local store"; `docs/reviews/DISPOSITION.md` open items on undo;
`packages/model/src/wire.ts`; the shared history port in `packages/shared-client` and how the
server records inverses (`apps/server/src`); TASK-56 and TASK-65 reports for the rulings behind the
current limits.

## The three items

1. Shared-board undo history across reloads and tabs. Today the shared history port covers only
   the session's own confirmed submissions; checkpoints carry no undo targets and commit frames no
   history links.
2. Undo of a deletion is published through `reset` with a checkpoint. Propose whether a dedicated
   authority-only restore operation should replace that, and what it would carry.
3. Undo of private rule writes (a Workshop vote budget, `plugin_private_state`) on the reference
   server, consistent with R-19 and U-02 privacy (the ledger never leaves the server).

## What the proposal must contain

- For each item: the problem with a concrete failing scenario, at least two options, the
  recommended one, and what it costs (wire fields, server tables, client store, tests).
- The exact draft wire and HTTP shape changes the recommendation needs, written as diffs against
  `wire.ts` and `http.ts` in prose or code blocks inside the proposal (not applied), and which
  `contracts-draft` schemas would change with them.
- How each option keeps hard rules 8, 9 and 10 (durable means acknowledged, one effect per txnId,
  the server revalidates) and R-19 (indivisible groups, `validateFinal`).
- Epoch handling: what happens to history across a restore or a new epoch (sync-and-server says it
  is explained to the user).
- Which acceptance IDs and tests would cover it, and a task breakdown the owner could approve.
- What the source does not say, marked as such. Never present a guess as a requirement.

## Report

`docs/tasks/reports/TASK-86-codex.md`, Prettier-formatted: what you read, the recommendation in
five lines, open questions for the owner, `npm run check` output (format must pass).
