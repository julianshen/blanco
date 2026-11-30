# TASK-70 report: text engine, presence relay and assets (S4)

Status: implemented and verified on top of `823d152` (TASK-71 `0451190`, 15 s Vitest timeout).
Codex's TASK-71 demo changes and its tests in `apps/demo/e2e/shared-server.test.ts` are committed;
this work only adds the S4 cases to the end of that file and one `ASSET_DIR` in the shared-server
fixture.

## What changed

Server (`apps/server`):

- `text-engine.ts`: one isolated Yjs document per text field, keyed by
  `(node|edge, owner id, field key)`. `text.edit` validates the engine, address, base vector and
  update, integrates into an isolated copy, rejects an update that declares a second root or
  changes a tombstoned object, and returns the field text. The committed `text.edit` carries the
  normalized update. Live commits and durable replay share the same code.
- `submit.ts`: the engine is passed to `applyOps`; `engineState` is part of the room projection;
  checkpoints use the verified replay engine; live commits reconcile engine documents after
  `text.replaceIf`, `node.add`, `edge.put` and deletions; `asset.attach` resolves only ready assets
  in the same room.
- `recovery.ts`: `Checkpoint.engineState` is now built from the field documents instead of `[]`.
- `ws.ts`: `presence.set` is validated for size, rate and room, relayed to the other sockets with
  `actor` and `sessionId`, and answered with `value=null` on explicit removal, disconnect and
  expiry. Presence never touches `seq` or the board version.
- `assets.ts`, `storage.ts`, `http.ts`: filesystem `AssetStore`; `assets` table methods; reserve
  (`201`, idempotent), digest/size/image-checked `PUT` (safe retry), and `GET` with a fresh role and
  image-export-policy check. CORS preflight now allows `PUT`. Files live under `ASSET_DIR`,
  defaulting to `.data/assets`.
- `capabilities.ts`: advertises `offlineQueue`, `history`, `richTextMerge`, `presence`, `assets`.
- `config.ts`, `server.ts`, `test-support.ts`, `README.md`: `ASSET_DIR`, `PRESENCE_EXPIRY_MS`, asset
  store injection and route/settings docs.
- `apps/server/package.json`: adds `yjs` (the boundary policy permits it on the server).

Tests:

- `apps/server/src/text.test.ts`: convergence in one field, structure unchanged, independent node
  and part fields, other-field and deleted-node rejection, viewer refusal, checkpoint engine state
  and restart with a later text edit replayed from the durable log.
- `apps/server/src/presence.test.ts`: room-only relay with identity, 4 KiB and 15/s limits, null on
  disconnect and expiry, no `seq` change.
- `apps/server/src/assets.test.ts`: reserve, idempotent replay, digest mismatch, upload retry,
  cross-room and removed-member reads, `asset.attach`, and object-store failure while text and
  structure keep committing.
- `apps/demo/e2e/shared-server.test.ts`: three S4 cases (presence selection/cursor/avatar, same-field
  title edit convergence, and the asset HTTP path for both members).
- `vitest.config.js`: left as the coordinator committed it (`testTimeout: 15_000`); this task did
  not change the worker count.

## Verification

```text
$ npm run check
> npm run format:check && npm run lint && npm run typecheck && npm run test
...
 Test Files  98 passed (98)
      Tests  1221 passed (1221)
```

```text
$ npm run e2e:shared -w @blanco/demo
Running 17 tests using 1 worker
...
  ✓ C-07 S4: each browser sees the other's selection, cursor and avatar
  ✓ C-07 S4: two browsers edit one sticky title and converge
  ✓ S4: an uploaded image is readable by both members and stays inside its room
  17 passed
```

The S4 server cases are `text.test.ts` (5), `presence.test.ts` (3) and `assets.test.ts` (3); all
pass. The shared-server suite also includes the existing S1-S3, TASK-65 and Codex TASK-71 cases.

## Contract and client gaps (frames)

1. **`richTextMerge` is advertised but the shared client does not implement it.** The server's
   `welcome` now carries `richTextMerge`, but
   `packages/shared-client/src/shared-adapter.ts:53` only implements
   `["offlineQueue", "presence", "history"]`, so negotiation drops it.
   `packages/shared-client/src/text.ts:130-144` (the `TextBinding.replace` body) always submits
   `text.replaceIf`; the E2E attachment `text-client-frames` shows the S4 title edit sent
   `text.replaceIf` and never `text.edit`, while the same `welcome` advertises `richTextMerge`.
   True simultaneous typing in the demo therefore resolves as a hash conflict, not a Yjs merge.
   The server merge itself is proven by the two-editor `text.edit` test and the checkpoint replay
   test. No new frame or operation was invented for this.
2. **The shared client has no asset port.** `packages/shared-client/src/shared-adapter.ts:222-227`
   returns `UNAVAILABLE` from `stage`, `retry` and `read`, and `negotiate` never accepts `assets`,
   so `apps/demo/src/index.tsx:424` (`canInsert`) stays false and an image node cannot display even
   after a successful upload. The server half is real and tested end to end: reserve, PUT, GET by
   Ian and Yuki, and a cross-room 404. The E2E test is named for the HTTP path it can prove, not
   for a UI result the client cannot produce.
3. **Draft HTTP bodies.** `contracts-draft/openapi.json` gives no body for `putAssetContent` or
   `getAsset`. The server chose `204` with no body for a verified upload and raw image bytes with
   `content-type` for a read; the reservation `contentPath` stays origin-relative. This is recorded
   in `apps/server/README.md` under draft gaps. The Yjs field document uses the internal root name
   `text`; it is not a wire shape, but a real rich-text client must initialize from the checkpoint
   `engineState` for that field to share document history.
4. **Presence has no client gap found.** The S4 E2E sees the peer avatar and receives
   `presence.set` frames shaped as `{t, actor:{id,name}, sessionId, value:{device,selection,cursor,view}}`
   for the other browser, and the tests cover limits, disconnect and expiry.

## Not verified

Physical devices, hardware IME composition, touch and on-screen keyboard behaviour were not
exercised. Only desktop browser automation was run.

## Scratch files

No scratch copies remain. Test asset directories under `.data` were removed; the shared-server
fixture now writes assets into its own temporary directory.
