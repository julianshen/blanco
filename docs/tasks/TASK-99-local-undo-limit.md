# TASK-99: local undo limit matches the shared cap of 100 (OD2-06, R-25)

On 2026-12-01 the owner ruled on the local undo retention limit (DISPOSITION "Still open",
OD2-06): a single-user board keeps the same undo depth as a shared board, 100 changes.

Today `packages/local/src/undo.ts` has its own `MAX_UNDO_WINDOW = 200` (ordinary transactions
scanned for an undo target). The shared cap is `HISTORY_STACK_LIMIT = 100` in
`packages/model/src/http.ts`, used by `apps/server/src/history-heads.ts` and the demo copy in
`apps/demo/src/history-copy.ts`.

Write: `packages/local/src/undo.ts`, a new test file `packages/local/src/undo-limit.test.ts`,
the existing `packages/local/src/undo.test.ts` only where it imports `MAX_UNDO_WINDOW`,
`docs/reviews/DISPOSITION.md` (the OD2-06 bullet in "Still open"), `docs/review.md` only if it
carries an OD2-06 entry. Never check out, restore or stash any file.

## Work

1. The local window reads `HISTORY_STACK_LIMIT` from `@blanco/model`; remove the separate 200.
   Keep one name for the limit in the local package only if tests need it, and have it equal the
   model constant (no second literal).
2. The journal itself is not pruned. Rule 9 deduplicates retried transactions by looking up the
   journal record, so pruning would weaken it. Do not add pruning; say so in the ruling text.
3. DISPOSITION: move the OD2-06 bullet to a "Closed" line: local undo depth is 100, the same
   constant as the server (owner, 2026-12-01); the journal is kept whole for retry
   deduplication; cite this commit's task.
4. If the single-user demo shows any undo-unavailable text, check it matches the shared copy for
   `expired`; report what you find, do not change demo code.

## Tests (cite OD2-06, R-25)

- Undo reaches the 100th most recent own change and does not reach the 101st.
- The local limit equals `HISTORY_STACK_LIMIT` (import the model constant, no literal 100).
- Mutation: set the local limit back to 200 and to 99; both must fail a test.

`npm run check`. If a browser suite covers local undo depth, run it in a disposable copy on
ports other than 4173 and 4174 and say so.

## Report

`docs/tasks/reports/TASK-99-codex.md`, Prettier-formatted: changes, tests, mutation results,
`npm run check`.
