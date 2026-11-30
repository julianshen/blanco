# @blanco/server

Demo-grade reference service, `PLAN-server` S3. It uses `node:http` with `ws`, PGlite behind an
in-process storage port, and Ajv 8 against the draft schemas in `contracts-draft/`. Scaling,
migrations, backups and quotas are out of scope (R-22).

## Start

From the repository root:

```sh
npm install
DATABASE_URL=memory:// DEMO_IDENTITY_ENABLED=1 npm start -w @blanco/server
```

The server listens on `http://127.0.0.1:8787` by default. The `start`, `dev` and `reset` scripts
run the TypeScript sources through `tsx`. Check it with:

```sh
curl http://127.0.0.1:8787/api/v1/health
```

For a durable demo database, omit `DATABASE_URL` (default `.data/pglite`) or point it at a directory:

```sh
DATABASE_URL=.data/pglite DEMO_IDENTITY_ENABLED=1 npm start -w @blanco/server
```

`ALLOWED_ORIGINS` is a comma-separated allowlist used for HTTP and WebSocket upgrades. Requests
without an `Origin` header (curl, tests) are allowed; browser origins must match.

## Reset

Reset is explicit and discards the demo data:

```sh
npm run reset -w @blanco/server
```

This removes the `DATABASE_URL` directory. `memory://` is a no-op. A restart never recreates an
existing database: the schema is applied only when `boards` is absent.

## Settings

| Variable                | Default        | Meaning                                                         |
| ----------------------- | -------------- | --------------------------------------------------------------- |
| `PORT`                  | `8787`         | HTTP and WebSocket port.                                        |
| `HOST`                  | `127.0.0.1`    | Bind address.                                                   |
| `PUBLIC_API_BASE`       | `/api/v1`      | Advertised HTTP base (diagnostics only; routes stay `/api/v1`). |
| `ALLOWED_ORIGINS`       | empty          | Comma-separated Origin allowlist.                               |
| `DATABASE_URL`          | `.data/pglite` | PGlite directory, or `memory://`.                               |
| `DEMO_IDENTITY_ENABLED` | off            | Enables `POST /api/v1/demo/sessions`.                           |
| `TICKET_TTL_MS`         | `60000`        | WebSocket ticket lifetime.                                      |
| `TOKEN_TTL_MS`          | `43200000`     | Demo bearer token lifetime (12 hours).                          |
| `CHECKPOINT_COMMITS`    | `500`          | Checkpoint after this many commits [arch p19].                  |
| `CHECKPOINT_BYTES`      | `5242880`      | Checkpoint after this many submitted operation bytes.           |

## Demo identities

`POST /api/v1/demo/sessions` with `{"identity":"ian"}` returns a bearer token. The seed identities
are `ian` (Ian, editor), `yuki` (Yuki, editor), `viewer` (Vera, viewer) and `commenter` (Cora,
commenter). Board roles come from membership; S1 creates the owner membership only, and invite
routes are later phases. Use the bearer token on board routes.

## Routes

| Method and path                       | Notes                                                                  |
| ------------------------------------- | ---------------------------------------------------------------------- |
| `GET /api/v1/health`                  | `{"status":"ok"}` or `degraded`; no versions or counts.                |
| `POST /api/v1/demo/sessions`          | Needs `DEMO_IDENTITY_ENABLED`; returns a demo bearer token.            |
| `POST /api/v1/boards`                 | Bearer plus `Idempotency-Key`; creates the board and owner atomically. |
| `GET /api/v1/boards/{id}`             | Bearer plus membership; returns role, capabilities and policy.         |
| `POST /api/v1/boards/{id}/sessions`   | Bearer plus membership; issues one single-use WS ticket.               |
| `GET /api/v1/boards/{id}/state`       | `?epoch=&seq=` selects a frozen checkpoint for any member.             |
| `GET /api/v1/boards/{id}/versions`    | Lists versions for any member.                                         |
| `POST /api/v1/boards/{id}/versions`   | Editor or owner; pins the current checkpoint; needs `Idempotency-Key`. |
| `GET …/versions/{versionId}/preview`  | Owner only; returns the live baseline and the frozen state URL.        |
| `POST …/versions/{versionId}/restore` | Owner only, against `expectedEpoch` and `expectedSeq`.                 |

The ticket response advertises the WebSocket path in `channels.ws` as
`/api/v1/boards/{id}/ws`. Send `hello` first; a `hello` with `epoch=0` or another epoch gets
`reset`, the checkpoint at the state URL, the commits after it, then `ready`. A matching epoch with
`since` gets the missing commits and `ready`. `ping` gets `pong`. `submit` is durably acknowledged
with an `ack` after the database commit and broadcast as an ordered `commit`; `history.undo` and
`history.redo` are server-checked. `presence.set` is accepted and ignored until S4.

## Draft gaps

- The OpenAPI document has no concrete WebSocket path; only `sessionTicket.channels.ws` constrains
  it to an origin-relative path. The server chooses `/api/v1/boards/{id}/ws` and advertises it.
- `demo/sessions` is POST-only in the OpenAPI document, so the identity list lives in this README.
- The problem registry has no `NOT_IMPLEMENTED` code; `submit` uses `UNAVAILABLE` with
  `retryable: false`.
