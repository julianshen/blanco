# @blanco/server

Demo-grade reference service, `PLAN-server` S4. It uses `node:http` with `ws`, PGlite behind an
in-process storage port, and Ajv 8 against the draft schemas in `contracts-draft/`. Scaling,
migrations, backups and quotas are out of scope (R-22).

## Start

From the repository root:

```sh
npm install
INVITE_SECRET_KEY=<long random value> DATABASE_URL=memory:// DEMO_IDENTITY_ENABLED=1 npm start -w @blanco/server
```

The server listens on `http://127.0.0.1:8787` by default. The `start`, `dev` and `reset` scripts
run the TypeScript sources through `tsx`. Check it with:

```sh
curl http://127.0.0.1:8787/api/v1/health
```

For a durable demo database, omit `DATABASE_URL` (default `.data/pglite`) or point it at a directory:

```sh
INVITE_SECRET_KEY=<long random value> DATABASE_URL=.data/pglite DEMO_IDENTITY_ENABLED=1 npm start -w @blanco/server
```

`ALLOWED_ORIGINS` is a comma-separated allowlist used for HTTP CORS and WebSocket upgrades.
Requests without an `Origin` header (curl, tests) are allowed; browser origins must match. The HTTP
handler answers `OPTIONS` preflight for an allowed origin with that exact origin (never `*`), the
allowed methods and headers. `INVITE_SECRET_KEY` is required at startup; it signs invite secrets
and must be a long random value kept out of logs.

## Open a shared board in two desktop browsers

Use a disposable on-disk database so membership and edits survive restart. From the repository
root, start the service in one terminal and Vite in another.

```sh
INVITE_SECRET_KEY=<long random value> DATABASE_URL=/tmp/blanco-shared-demo-db DEMO_IDENTITY_ENABLED=1 \
  ALLOWED_ORIGINS=http://127.0.0.1:5173 npm start -w @blanco/server
```

```sh
npm run dev -w @blanco/demo -- --port 5173 --strictPort
```

1. Open `http://127.0.0.1:5173`. Choose **Shared board**, select **Ian**, enter a title, and
   create the board. Keep this tab open. Copy the `room` value from the URL.
2. The reference service creates only Ian's owner membership. In this disposable database, add
   the other demo members as an operator. Stop the server with Ctrl-C first, then run the command
   below from the repository root. Use the copied room ID as `BOARD_ID`.
3. Restart the server with the same command and database path. Open **Board links → Open as
   Yuki** in a second browser or separate profile. Insert a sticky note in Ian's browser and
   check that Yuki sees it. Edit the note in Yuki's browser and check that Ian sees the new
   text. The **Open as viewer** and **Open as commenter** links open the same board read-only.
   These links select a demo identity. The membership stored on the server determines its role.

```sh
BOARD_ID='<room value from the URL>' node --input-type=module <<'JS'
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite("/tmp/blanco-shared-demo-db");
try {
  await db.query(
    `INSERT INTO members (board_id, actor_id, role)
     VALUES ($1, 'yuki', 'editor'), ($1, 'viewer', 'viewer'), ($1, 'commenter', 'commenter')
     ON CONFLICT (board_id, actor_id) DO NOTHING`,
    [process.env.BOARD_ID],
  );
} finally {
  await db.close();
}
JS
```

Vite proxies HTTP and WebSocket traffic under `/api/v1` to `http://127.0.0.1:8787`.
Set `BLANCO_SHARED_SERVER` when starting Vite to choose another upstream on that same-origin
path. A direct `?server=https%3A%2F%2Fservice.example` URL can reach another compatible origin
that serves CORS and admits the demo origin for WebSocket upgrades. This reference service answers
CORS preflight and response headers for origins in `ALLOWED_ORIGINS`, and the same list admits the
WebSocket upgrade. The Vite proxy remains the default for local development.

To repeat the desktop tests with a real server process, isolated browser contexts and a temporary
database, run `npm run e2e:shared -w @blanco/demo` from the root. The fixture provisions the demo
members and Kanban cards automatically.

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
| `ASSET_DIR`             | `.data/assets` | Directory for uploaded asset bytes.                             |
| `PRESENCE_EXPIRY_MS`    | `30000`        | Publish `value=null` after this long without an update.         |
| `INVITE_SECRET_KEY`     | required       | HMAC key for invite secrets; use a long random value.           |

## Demo identities

`POST /api/v1/demo/sessions` with `{"identity":"ian"}` returns a bearer token. The seed identities
are `ian` (Ian, editor), `yuki` (Yuki, editor), `viewer` (Vera, viewer) and `commenter` (Cora,
commenter). Board roles come from membership. Board creation adds only the owner membership;
owners create invites and manage members through the routes below. The invite secret appears only in
the creation response, and redemption takes it in the JSON body.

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
| `GET /api/v1/boards/{id}/invites`     | Owner only; non-secret invite descriptions.                            |
| `POST /api/v1/boards/{id}/invites`    | Owner plus `Idempotency-Key`; the response alone carries the secret.   |
| `DELETE …/invites/{inviteId}`         | Owner only; repeats keep the original revocation time.                 |
| `POST /api/v1/invites/redeem`         | Any identity plus `Idempotency-Key`; secret in the body only.          |
| `GET /api/v1/boards/{id}/members`     | Any member; member IDs and roles.                                      |
| `PATCH …/members/{memberId}`          | Owner only; keeps at least one owner and notifies open sockets.        |
| `DELETE …/members/{memberId}`         | Owner only; keeps at least one owner and disconnects the member.       |
| `POST /api/v1/boards/{id}/assets`     | Editor or owner; reserves an asset and returns `201` pending or ready. |
| `PUT …/assets/{assetId}/content`      | Editor or owner; digest, size and image checks, safe to retry.         |
| `GET …/assets/{assetId}`              | Any member; rechecks the role and image export policy.                 |

The ticket response advertises the WebSocket path in `channels.ws` as
`/api/v1/boards/{id}/ws`. Send `hello` first; a `hello` with `epoch=0` or another epoch gets
`reset`, the checkpoint at the state URL, the commits after it, then `ready`. A matching epoch with
`since` gets the missing commits and `ready`. `ping` gets `pong`. `submit` is durably acknowledged
with an `ack` after the database commit and broadcast as an ordered `commit`; `history.undo` and
`history.redo` are server-checked. `text.edit` merges into one Yjs document per named field and
broadcasts a normalized update; checkpoints carry those documents. `presence.set` is relayed to the
other sockets in the room after adding `actor` and `sessionId`, limited to 4 KiB and 15 updates/s,
and answered with `value=null` on disconnect and after the expiry interval.

## Draft gaps

- The OpenAPI document has no concrete WebSocket path; only `sessionTicket.channels.ws` constrains
  it to an origin-relative path. The server chooses `/api/v1/boards/{id}/ws` and advertises it.
- `demo/sessions` is POST-only in the OpenAPI document, so the identity list lives in this README.
- The problem registry has no `NOT_IMPLEMENTED` code; `submit` uses `UNAVAILABLE` with
  `retryable: false`.
- The draft OpenAPI document has no body for `putAssetContent` or `getAsset`; the server answers
  `204` with no body for a successful upload and raw image bytes for a read.
- The shared client in `packages/shared-client` does not send `text.edit` and its asset port is a
  stub, so the desktop demo edits text through `text.replaceIf` and cannot display shared images
  yet. The server capabilities and routes are ready for a client that implements them.
