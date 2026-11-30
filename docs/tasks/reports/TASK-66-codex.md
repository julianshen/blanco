# TASK-66 — Invite and member HTTP contracts

Drafted seven response bodies and three request bodies. The operation table, JSON Schema,
and generated OpenAPI agree. The four GET and DELETE operations take their resource IDs
from the existing paths, per the coordinator's ruling.

## Files

- `packages/model/src/http.ts` adds operation metadata, typed bodies and shared descriptions.
- `contracts-draft/schemas/http.schema.json` adds the matching closed schemas.
- `contracts-draft/openapi.json` was regenerated from the operation table.
- `contracts-draft/verify.test.ts` adds typed examples, disallowed inputs, and OpenAPI assertions.
- `docs/tasks/reports/TASK-66-codex.md` records the draft choices and remaining decisions.

## Exports

- `InviteRole` admits editor, commenter and viewer, as in the draft storage constraint.
- `InviteDescription` contains invitation metadata suitable for the list and creation response.
- `MemberDescription` contains the board member's ID and effective role.
- `HttpBodies` and `HTTP_BODY_NAMES` gain ten entries. Only the create-invite response and the
  redeem-invite request allow a secret.

## Commands

The test-first run failed all 20 TASK-66 cases. The operation assertions found missing body
references, and the schema assertions could not resolve the new definitions.

```text
$ npx --no-install vitest run contracts-draft/verify.test.ts -t TASK-66 --no-color
Tests  20 failed | 109 skipped (129)

$ WRITE_OPENAPI=1 npx --no-install vitest run contracts-draft/verify.test.ts --no-color
Tests  129 passed (129)

$ npx --no-install prettier --write contracts-draft/openapi.json
contracts-draft/openapi.json

$ npx --no-install vitest run packages/model contracts-draft --no-color
Test Files  8 passed (8)
     Tests  188 passed (188)

$ npm run typecheck -w @blanco/model -w @blanco/contracts-draft
> tsc --noEmit -p tsconfig.json
(exit 0 in both workspaces)

$ npx --no-install eslint packages/model contracts-draft --max-warnings 0
(exit 0, no output)

$ npx --no-install prettier --check packages/model/src/http.ts contracts-draft/schemas/http.schema.json contracts-draft/openapi.json contracts-draft/verify.test.ts docs/tasks/reports/TASK-66-codex.md
All matched files use Prettier code style!
```

The read-only verification run compares the generated OpenAPI with the checked-in JSON.
Additional tests cover all seven methods, paths and minimum roles, the existing key policy,
both role enums, expiry and use-count input types, secret placement, and extra properties
at the top level and inside descriptions.

## Guesses

| Operation         | Request                         | Response                  |
| ----------------- | ------------------------------- | ------------------------- |
| List invitations  | GET path only                   | `{ invites }`             |
| Create invitation | `{ role, expiresAt, maxUses? }` | `{ invite, secret }`      |
| Revoke invitation | DELETE path only                | `{ inviteId, revokedAt }` |
| Redeem invitation | `{ secret }`                    | `{ boardId, role }`       |
| List members      | GET path only                   | `{ members }`             |
| Set member role   | `{ role }`                      | `{ member }`              |
| Remove member     | DELETE path only                | `{ memberId }`            |

- Invitation descriptions carry `inviteId`, `role`, `expiresAt`, the effective `maxUses`,
  `useCount`, and `revokedAt` (`null` until revoked). Revocation retries keep the original
  timestamp. Member descriptions carry `memberId` (the actor ID) and `role`. Lists have no
  pagination, ordering guarantee, names, or creator metadata in this draft.
- Both timestamps are nonnegative integer UTC epoch milliseconds representable as a JavaScript
  Date. Creation requires expiry in the future. A redemption at or after expiry is invalid.
  The use limit is a positive safe integer and defaults to one. The service counts successful
  redemptions and enforces the effective limit while holding the room lock.
- Invitation grants use the three non-owner roles from the draft SQL. Member role changes use
  all four roles. An invitation grants membership on the board, with no section, object or
  comment target in these bodies.
- The secret is an opaque, nonempty string with no encoding or entropy requirement in the
  schema. Redemption takes it only in the JSON body. The contract keeps it out of all other
  bodies, request URLs, logs and errors. The eventual sharing URL or QR representation is a
  separate UI decision.
- A new redemption by an existing member returns `CONFLICT`. An authorized receipt replay
  performs no new redemption, consumes no further use and cannot recreate a removed membership.
  Revocation affects future redemptions. Member removal disconnects the existing member.
  Issuing or revoking an invite and changing membership take the room lock and increment
  `acl_rev` when they change state.
- `VALIDATION` covers malformed input and a creation expiry that is past or present.
  `NOT_FOUND` groups undisclosable or absent resources and unknown, expired, revoked, or
  exhausted invites. `UNAUTHENTICATED` covers absent or invalid identity. `PERMISSION_DENIED`
  covers insufficient role when the resource can be disclosed. A last-owner violation returns
  `RULE_VIOLATION`. A changed payload under the same POST or PATCH key returns `ID_REUSE`.
- The existing generator requires `Idempotency-Key` on the two POSTs and exposes it as optional
  on the PATCH and DELETEs. It continues to use `2XX` and the registry-backed Problem response.

## Contract problems

- The draft invite DDL has nullable expiry and no use-limit or redemption count columns.
  The server task needs to settle their persistence and any compatibility rule for old rows.
- Idempotent creation receipt replay must reproduce the original authorized creation response
  while storing only a hash for secret lookup and keeping plaintext out of durable storage.
  The storage design for a replayable secret is open.
- The product describes links scoped to a section, object, or comment. These bodies cover the
  room-level role link for S5. Targeted links need a separate draft.

## Not verified

Live role and expiry checks, atomic locks and counters, last-owner enforcement, secret
generation and storage, HTTP route behavior, and the browser or QR flow require the later
server and demo work. The current checks verify contract shapes and documentation.
