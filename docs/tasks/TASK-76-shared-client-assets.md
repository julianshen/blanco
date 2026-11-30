# TASK-76: images on shared boards through the shared client (B-03, T-01, T-04)

Found by the TASK-72 audit (gap 2): the reference server stores assets (TASK-70), but the shared
client's `AssetPort` returns `UNAVAILABLE`, and the S4 image test uploads with raw HTTP. A shared
board cannot show or insert an image.

Write directories: `packages/shared-client/` (including `src/testing/`), `apps/demo/src/` for the
shared board's insert and display, and the S4 image test in `apps/demo/e2e/shared-server.test.ts`.
OpenCode is writing TASK-75 in `apps/demo/e2e/native-image-fixture.test.ts`, `apps/demo/e2e/fixtures/`
and `tools/fixtures/`: do not touch those. Do not edit `apps/server/` or other `packages/*`; report
server or contract gaps with frames. Never check out, restore or stash any file. Delete scratch
copies when done.

Read: `packages/session/src/contracts.ts` (`AssetPort`, `SessionStatus`); `packages/local/src` (how
the local adapter stages, reports status and reads assets, as the reference for behaviour);
`contracts-draft/openapi.json` `reserveAsset`, `putAssetContent`, `getAsset` and their bodies in
`contracts-draft/schemas/http.schema.json`; `apps/server/src/assets.ts` and `http.ts` (what the
server checks, including TASK70-V04); `docs/specs/sync-and-server.md` assets rows in "HTTP" and
"Storage" and "object storage down"; `docs/specs/acceptance.md` B-03, T-01, T-04;
`apps/demo/src/index.tsx` (the local "Insert image" flow) and `shared-board.tsx`. CLAUDE.md hard
rules 8, 9, 10.

## Behaviour

- `stage` computes SHA-256, reserves with an idempotency key, uploads the bytes, and reports
  `pending` until the server says `ready`; `retry` resumes safely with the same reservation;
  `read` fetches with the session's credentials and the server's media type; `status` reflects the
  real state, `failed` with the server's problem, `unavailable` when the session is closed.
- Advertise the asset capability only when the server's `welcome` declares it.
- An image node that references a staged asset is submitted only once the reservation exists;
  the header never shows "Synced" while an upload the user made is still pending (B-03, hard rule
  8). An upload that fails leaves text and structure editing working and the image visibly
  pending or failed with a retry.
- The demo's shared board gets the same "Insert image" control as a local board, and both
  members see the image drawn from the server's bytes.

## Tests

Shared-client Vitest against the testing authority (extend it to serve assets): stage, pending to
ready, retry after a failed PUT is one asset, read returns the bytes, a viewer cannot stage,
"Synced" waits for the upload. Shared-server Playwright: replace the raw-HTTP image test with one
where Ian inserts an image through the UI and Yuki sees it drawn; an upload with the asset store
down leaves the image pending while a title edit still syncs, and it becomes ready after the store
returns (use a test-side storage decorator, never a test hook in production handlers). One
mutation per guarantee in a copy outside the repo.

## Report

`docs/tasks/reports/TASK-76-codex.md`, Prettier-formatted, with `npm run check` and shared-server
suite output. State that physical devices are not verified.

## Rulings on the TASK-76 report (TASK76-C01, C02)

Do not ship an "Insert image" that uploads and then refuses. Finish the live path in this task.

- **C01, attachment metadata on the wire `[draft]`:** `asset.attach` carries only an id (arch p9,
  "registers a ready asset"), and only the server knows the ready asset's metadata. Add
  `assets?: readonly SceneAsset[]` to `CommitFrame` in `packages/model/src/wire.ts` and to the
  `commit` frame in `contracts-draft/schemas/server-frame.schema.json` in the same change, with a
  `contracts-draft/verify.test.ts` case: one entry for each asset the commit's `asset.attach`
  registers, as the server resolved it at commit. The server includes it on live broadcast and on
  catch-up replay (store it with the commit or rebuild it from the asset table; never omit it on
  replay). The shared client passes those entries to `applyOps` through `ApplyEnv.assetInfo` and
  rejects a commit whose `asset.attach` has no entry and no existing scene asset. Remove the local
  refusal and the `fixme`: Ian inserts an image through the UI and Yuki sees it drawn live, with no
  version or reconnect in the test. Also cover a reconnecting peer that catches up across the
  attach.
- **C02, reads versus downloads (R-09):** R-09 has the server enforce `native` and
  original-resolution downloads, not viewing. `getAsset` gains an optional `variant`
  query (`preview` default, `original`) in the operation table (`packages/model/src/http.ts`; its `query` entries are integer-only
  today, so extend them to allow an enum string and extend `contracts-draft/src/openapi.ts` to emit it;
  regenerate `openapi.json` with the generator, never by hand). `preview` is readable by any member
  of the room, whatever the export policy (the demo has no resizer, R-22, so it serves the stored
  bytes). `original` keeps today's policy check. `AssetPort.read(id, variant)` passes the variant.
  Which export key gates `original` is listed as an owner question in
  `docs/reviews/DISPOSITION.md` by the coordinator; keep the current `image` key until ruled.

- **C02 amended (security review, coordinator):** a `preview` that serves the stored original bytes
  is an original-resolution download, so it must pass the same export-policy check. Until the
  server produces a distinct downscaled rendition, both variants apply the policy check; keep the
  `variant` query and `AssetPort.read(id, variant)` so a real preview can be added later. Add a
  test: with `exportPolicy.image` tightened above the member's role, `preview` and `original` are
  both denied. A member denied by policy sees the image as unavailable with the reason, not a
  broken image. Generating a real preview rendition is listed as an open item.

Write directories for this extension, in addition to the above: `packages/model/src/wire.ts`,
`packages/model/src/http.ts`, `contracts-draft/` (schema, generated `openapi.json`,
`verify.test.ts`) and, in `apps/server/src/`, only the files that build or replay commit frames and
`http.ts` for `getAsset`. OpenCode is writing TASK-77 test files in `apps/server/src/crash.test.ts`
and `apps/server/src/testing/`: do not touch those.
