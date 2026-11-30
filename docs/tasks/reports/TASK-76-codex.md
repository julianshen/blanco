# TASK-76 implementation report

The shared client now reserves, uploads, retries, and reads assets through the session's
authenticated HTTP transport. The shared demo uses the same image picker as a local board and
shows upload progress, the server's failure message, and a retry action. A new image still cannot
be attached live with the current server protocol. Both browsers paint the image when a fresh
authoritative checkpoint contains its metadata.

## Implemented and verified

- `stage` hashes the bytes with SHA-256 and reserves before sending the PUT. The asset ID and
  idempotency key remain stable for reattempts with the same file and name. `retry` coalesces
  outstanding PUTs and reuses the existing reservation after a failed PUT. The asset is ready
  after the server confirms the reservation is already ready or accepts the PUT.
- The asset capability requires both a server welcome offer and a configured HTTP port. Owners
  and editors can stage. Reads go through authenticated HTTP, preserve the server's media type,
  and still require server authorization. Closing the session aborts asset requests and removes
  access to the asset port.
- Session status counts uploads that are pending or failed. The testing authority covers the
  lifecycle, including a structural edit that settles while a PUT failure is outstanding.
  The real-server test uses a test-side `AssetStore.put` decorator. It returned 503 on the initial
  PUT, Ian's title edit still received an ACK, retrying the same content URL returned 204, and
  a subsequent GET returned the exact PNG. The header withheld “Synced” while the upload was
  outstanding.
- The browser probe uploaded through the UI, proved the live replay gap, then explicitly created
  a version in test setup to obtain a checkpoint at the attachment sequence. After reopening,
  both members' canvases contained the server PNG's pixel `[23, 197, 41, 255]`. The same asset ID
  in another board returned 404.

## Server contract gap

The server accepts `asset.attach` only once the bytes are ready. Its commit contains the asset ID
but omits the `SceneAsset` name, digest, media type, size, and dimensions used by `applyOps`.
Asset GET is a byte download subject to export policy. Its response supplies bytes and media type. Readers' access to the response depends on
export policy. A forced baseline reconnect
can return a checkpoint preceding the attachment and replay the same incomplete commit.

The live browser case failed first because the picker was absent. With the shared picker present
and the upload durable, it failed the canvas pixel assertion. A new attachment is refused locally
with a clear error until the protocol can supply its authoritative metadata. The live pixel case
is marked `fixme`. A separate active browser test pins the server evidence and the successful
checkpoint rendering path. The outage test verifies upload readiness after retry. Canvas
placement after retry is blocked by the same contract gap.

The following frames were observed on the real server. IDs unrelated to the result and excess
fields are shortened or omitted.

```text
PUT /boards/<room>/assets/<asset>/content
503 {"code":"UNAVAILABLE","message":"The object store is unavailable","retryable":true}
PUT same URL after restoring the test store -> 204
GET /boards/<room>/assets/<asset> -> 200 image/png

{"t":"ack","txnId":"asset-metadata-probe","epoch":1,"seq":1,"outcome":"applied"}
{"t":"commit","txnId":"asset-metadata-probe","epoch":1,"seq":1,"ops":[
  {"op":"asset.attach","assetId":"<asset>"},
  {"op":"node.add","node":{"id":"asset-metadata-image","type":"core.image"}},
  {"op":"node.assets","id":"asset-metadata-image","assetIds":["<asset>"]}
]}
{"t":"hello","protocol":1,"epoch":0,"since":0}
{"t":"reset","epoch":1,"seq":0,"stateUrl":"/api/v1/boards/<room>/state?epoch=1&seq=0"}
GET /boards/<room>/state?epoch=1&seq=1 -> 404
```

A checkpoint covering the attachment or server-authored metadata in the ordered stream would
give peers the information needed to apply the transaction. Pending upload bytes live only in the open session.

## Mutation evidence

Each change was applied individually in a copy outside the working tree and reverted in the
copy before the next run. The unit command was
`npm run test -- packages/shared-client/src/shared-adapter.test.ts -t '<test name>'`.
The browser command was
`npm run e2e:shared -w apps/demo -- --reporter=line --timeout=12000 -g '<test name>'`.

| Guarantee                          | Mutation                                   | Detected failure                                |
| ---------------------------------- | ------------------------------------------ | ----------------------------------------------- |
| SHA-256 at reservation             | Send a zero digest                         | Reservation arguments mismatch                  |
| Reserve before PUT                 | Send a PUT before POST                     | Unexpected premature PUT                        |
| Pending while uploading            | Mark ready before PUT replies              | Status was ready instead of pending             |
| Ready after PUT                    | Leave status pending after success         | Ready assertion timed out                       |
| Server failure details             | Replace the PUT problem                    | Stored problem differs                          |
| Retry same reservation             | Change the ID on retry                     | Retry cannot resolve the original reservation   |
| Reservation idempotency            | Generate a fresh key per attempt           | Request keys differ                             |
| Read bytes and media type          | Return an empty Blob                       | Missing image media type                        |
| Closed session                     | Leave the asset port open                  | Status still reports ready                      |
| Viewer permission                  | Skip the client role check                 | A viewer attempts POST                          |
| Welcome negotiation                | Advertise assets unconditionally           | Session reports a capability the server omitted |
| Save state                         | Exclude uploads from pending count         | Session reports zero pending changes            |
| Editing through an outage          | Block submissions while assets are pending | Pending upload prevents a structural edit       |
| Shared picker                      | Remove it from the shared board            | The outage test cannot find the picker          |
| Authorized reads and canvas pixels | Strip the bearer from asset GET            | Canvas pixel assertion fails                    |

All 15 mutations exited 1. The live new-attachment path has no green baseline to mutate. The copy
was deleted.

## Commands and output

Physical devices are not verified.

```text
$ npm run test -- packages/shared-client/src/shared-adapter.test.ts -t TASK-76
Before implementation: 3 failed, 1 passed
After implementation:  5 passed | 62 skipped (67)

$ npm run check
First run: format, lint and typecheck passed
TASK-77 T-04 point 1: Test timed out in 15000ms
Test Files  1 failed | 100 passed (101)
Tests       1 failed | 1245 passed (1246)
exit 1

$ npm run check
All matched files use Prettier code style!
eslint . --max-warnings 0
npm run typecheck --workspaces --if-present
Checkpoint verification failed
Test Files  101 passed (101)
Tests       1246 passed (1246)
exit 0

$ npm run e2e:shared -w apps/demo
Running 21 tests using 1 worker
PASS: an object-store outage leaves a retryable image while title edits sync
PASS: the server emits an attachment ID without the metadata peers need
SKIP: Ian inserts an image through the shared board and Yuki sees its pixels
1 skipped
20 passed (1.8m)
exit 0

$ npm run e2e -w apps/demo -- e2e/assets.test.ts --reporter=line
Running 2 tests using 1 worker
2 passed (2.0s)
exit 0
```

The checkpoint diagnostic came from the recovery tests. The first repository gate hit a timeout
in the concurrent TASK-77 crash test. The rerun passed with zero lint warnings and no suppressions.

## Rework (codex)

- **TASK76-C01.** The server now resolves newly registered assets and saves their metadata with
  the durable commit. Broadcast, WebSocket catch-up, and checkpoint replay use the recorded
  values. For older demo commits without metadata, replay resolves the asset from its
  reservation. The wire type and schema changed together.
- The client submits the image transaction after upload readiness and waits for authoritative
  metadata before rendering. It rejects an attachment commit that lacks both metadata and an
  existing scene asset. The transport also rejects malformed metadata. The live browser case
  passed with Ian and Yuki on their original connections. A separate case disconnected a peer,
  restarted the server after the attachment, and confirmed catch-up carried the same metadata
  and drew the image.
- **TASK76-C02, amended.** The generated OpenAPI document advertises optional
  `variant=preview|original`, defaulting to `preview`. The adapter forwards the requested variant.
  Both currently serve the stored original and apply the `image` export policy. The browser test
  uses a room whose image policy requires owner access. The owner sees the image after retry.
  The viewer receives 403 for the default, explicit preview, and original and sees
  “Image unavailable: Export policy denies this image” on the board. A distinct downscaled
  rendition remains open.

### Before the rework

```text
$ npm run test -- contracts-draft/verify.test.ts packages/shared-client/src/shared-adapter.test.ts -t 'TASK76-C|hashes and reserves'
4 failed
- The schema rejected the asset metadata.
- The generated document lacked the variant query.
- The transport read did not forward the variant.
- Submitting the ready asset returned UNAVAILABLE.

$ npm run e2e:shared -w apps/demo -- -g 'TASK76-C' --reporter=line
2 failed
- Image pixel was [0, 0, 0, 0] instead of [23, 197, 41, 255].
- Under the initial ruling, preview returned 403 instead of 200.

$ npm run e2e:shared -w apps/demo -- -g 'both asset variants enforce policy' --reporter=line
1 failed with the initial original-only policy.
The amended regression expected 403 for a viewer's default preview, but got 200.

$ npm run test -- packages/shared-client/src/websocket.test.ts -t TASK76-C01
3 failed. The transport delivered malformed metadata to its callback.
```

### Mutation controls

Each change was applied and reverted individually in a disposable copy. Each targeted command
exited 1.

| Control                                            | Failure observed                                        |
| -------------------------------------------------- | ------------------------------------------------------- |
| Remove the schema's asset field                    | The complete commit fixture failed schema validation.   |
| Change the OpenAPI default to original             | The query contract assertion rejected the default.      |
| Forward original for every client read             | The transport spy expected preview.                     |
| Remove the client's readiness guard                | A pending attachment was accepted for submission.       |
| Deliver malformed metadata over WebSocket          | The transport passed invalid metadata to its callback.  |
| Supply synthetic metadata for an incomplete commit | The receiving client incorrectly advanced its sequence. |
| Omit metadata from live broadcast                  | The browser had to reconnect after the attachment.      |
| Omit metadata from catch-up                        | The replay frame arrived without `assets`.              |
| Skip the image policy for preview                  | The restricted viewer received 200 instead of 403.      |
| Skip the image policy for original                 | The restricted viewer received 200 instead of 403.      |
| Remove the unavailable message                     | The canvas test could not find the server's reason.     |

### Verification after the rework

```text
$ WRITE_OPENAPI=1 npm run test -- contracts-draft/verify.test.ts -t 'openapi.json'
1 passed
$ npx --no-install prettier --write contracts-draft/openapi.json

$ npm run e2e:shared -w apps/demo -- -g 'TASK76-C' --reporter=line
3 passed (28.5s)
```

```text
$ npm run e2e:shared -w apps/demo
PASS TASK76-C01: Ian inserts an image and Yuki draws it live
PASS TASK76-C01: a reconnecting peer receives asset metadata in catch-up
PASS TASK76-C02: retry recovers the upload and both asset variants enforce policy
21 passed (2.0m)
exit 0

$ VITEST_MAX_WORKERS=3 npm run check
All matched files use Prettier code style!
eslint . --max-warnings 0
npm run typecheck --workspaces --if-present
Checkpoint verification failed
Test Files  101 passed (101)
Tests       1253 passed (1253)
exit 0
```

The first workspace check stopped on lint in the concurrent TASK-78 file. An isolated check
then passed format, lint, and typecheck before four server tests timed out. The workspace retry
passed with three Vitest workers. The checkpoint diagnostic came from the checkpoint recovery
tests. The first full browser run timed out waiting for pixels during reconnect backoff. The test
now waits for the catch-up frame before asserting the pixels. The mutation copy was deleted.
Physical devices remain unverified.
