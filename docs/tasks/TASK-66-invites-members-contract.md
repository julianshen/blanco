# TASK-66: draft the invite and member HTTP bodies (OD2-05 in part, TASK65-01)

Contract work only. Write: `packages/model/src/http.ts` (the operation table entries and body
types for the seven operations below), `contracts-draft/schemas/http.schema.json` (their `$defs`),
the regenerated `contracts-draft/openapi.json` (built from the operation table by
`contracts-draft/src/openapi.ts`; never hand-edit it), and `contracts-draft/verify.test.ts` cases.
Do not touch `wire.ts`, the frame schemas, `model.schema.json`, `apps/*` or other packages: TASK-61
changes there are under verification. Never check out, restore or stash any file.

Read: `docs/tasks/reports/TASK-65-codex.md` TASK65-01; `docs/specs/sync-and-server.md` "HTTP" and
"Storage" (`members`, `invites`: at least one owner always, authorization changes lock the room and
increment `acl_rev`; receipts for invitation creation stored with the resource);
`contracts-draft/storage.sql` `members` and `invites`; `docs/specs/product.md` B-01 (role link,
phone by URL or QR code) and the roles; arch p17 and p22 (single-use secrets, credentials never in
URLs logged, role and expiry checks); the existing drafted bodies in `http.schema.json` for style.

## Operations

`listInvites`, `createInvite` (role, expiry, optional max uses; the response alone carries the
secret), `revokeInvite`, `redeemInvite` (secret in the body, never the query; returns the board id
and the role granted), `listMembers`, `setMemberRole` (at least one owner remains),
`removeMember` (same rule). Each with request and response bodies, `[draft]` tags, minimum roles
as the table already states, and problem codes from the registry for the failure cases.

## Tests

`contracts-draft/verify.test.ts`: the schemas accept valid examples and reject a missing role, an
unknown role, a secret in the wrong place, and extra properties; the generated document equals the
checked-in `openapi.json`; type and schema agree as for the other bodies.

## Report

`docs/tasks/reports/TASK-66-codex.md`, Prettier-formatted, listing every `[draft]` choice for the
coordinator to rule on. The server routes and the demo's role-link UI follow in a later task.

## Rulings on the draft (coordinator)

The drafted bodies are accepted as `[draft]`. Open points for the server task:

- **Invite DDL:** `contracts-draft/storage.sql` `invites` gains `max_uses` (positive, default 1)
  and `use_count` (default 0), and `expires_at` becomes required. The server task changes the DDL
  and the server together.
- **Replayable secret:** the secret is an HMAC of the invite id under a server key from the
  environment, so an idempotent `createInvite` retry recomputes the original response; only the
  secret's hash is stored, and the plaintext is never written durably or logged.
- **Targeted links** (section, object, comment) need a separate draft; these bodies are room-level.
