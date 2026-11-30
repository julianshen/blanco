# TASK-68: invites, members and CORS on the reference server (TASK65-01, 02, 04)

Write directories: `apps/server/`, `contracts-draft/storage.sql` (invite columns, per the TASK-66
rulings) and `contracts-draft/examples/scene.json` (TASK65-04), with any contract test the DDL or
fixture needs. Do not edit `packages/*` or `apps/demo`. No test-only hooks in production handlers.
Never check out, restore or stash any file.

Read: `docs/tasks/TASK-66-invites-members-contract.md` including "Rulings on the draft";
`packages/model/src/http.ts` and `contracts-draft/schemas/http.schema.json` for the seven bodies;
`docs/tasks/PLAN-server.md` "After S5"; `docs/tasks/reports/TASK-65-codex.md` TASK65-01, 02, 04;
`docs/specs/sync-and-server.md` "Storage" and "Security" (room lock and `acl_rev` on authorization
changes, at least one owner, removed members disconnected and denied downloads, single-use secrets,
credentials out of URLs, errors and logs).

## Behaviour

- **Invites and members:** implement the seven operations exactly as drafted. Invite secret is an
  HMAC of the invite id under `INVITE_SECRET_KEY` (required at startup, documented in the README);
  only its hash is stored. Redemption under the room lock checks expiry, revocation and the use
  limit, adds the membership and increments `acl_rev`. Role change and removal keep at least one
  owner, take the room lock, increment `acl_rev`, and send `role.changed` to or disconnect the
  affected sockets at once.
- **CORS (B-05):** answer `OPTIONS` preflight and send `Access-Control-Allow-Origin` (exact origin,
  never `*`), allowed methods and headers for origins in `ALLOWED_ORIGINS`; refuse others. The
  WebSocket Origin check stays as it is.
- **Fixture:** update the TR-46 example scene to the current Kanban fields (`deadline`,
  `checklist`), keeping its ids and text.

## Tests

Server Vitest: every operation's role checks; secret never in any response but create, never in
logs or errors; replayed create returns the same secret; expired, revoked and exhausted invites;
last-owner refusal; role change and removal take effect on open sockets; CORS preflight for an
allowed and a refused origin and the actual request headers; contract verification for the
fixture. One mutation per guarantee in a copy outside the repo.

## Report

`docs/tasks/reports/TASK-68-opencode.md`, Prettier-formatted, with `npm run check` output.
