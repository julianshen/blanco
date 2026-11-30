# TASK-61: history descriptions travel with transactions (P-03, TASK-60 contract gap)

Starts after TASK-56 (S3) is committed. Write directories: `packages/model/src/wire.ts` and
`contracts-draft/schemas` (`client-frame.schema.json`, `server-frame.schema.json`) together, as
CLAUDE.md requires; `packages/shared-client/src/`; `apps/server/src/`. Never check out, restore or
stash any file.

Read: `docs/specs/product.md` P-03 ("readable history descriptions"); `docs/tasks/reports/TASK-60-codex.md`
(the wire contract gap: captions fall back to "updated"); `packages/model/src/wire.ts` `Txn` and
`CommitFrame`; `packages/session/src/contracts.ts` `SubmitOptions.description` and
`Change.attribution`; `contracts-draft/verify.test.ts`.

## Behaviour `[draft]`

- `Txn.description?: string` and `CommitFrame.description?: string`, at most 200 characters, plain
  text, never markup; schemas updated in the same commit.
- The shared adapter sends `SubmitOptions.description` on the wire; the server validates it with
  the frame, stores it with the commit, and broadcasts it in `commit`; catch-up and replay keep it.
- `Change.attribution.description` then carries it, so captions read "{name} just {verb} this
  {object}" from the real description instead of "updated".

## Tests

Contract verification for both frames; shared adapter sends and receives it; server stores,
broadcasts and replays it after restart; an over-long description is rejected with `VALIDATION`;
the react caption uses it.

## Report

`docs/tasks/reports/TASK-61-<agent>.md`, Prettier-formatted, with `npm run check` output.
