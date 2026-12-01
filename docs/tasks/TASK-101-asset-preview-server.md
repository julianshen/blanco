# TASK-101: server stores and serves a browser-made image preview (R-09, owner 2026-12-02)

Today every shared image is served as the stored original, and both variants are gated by the
room's `native` export policy (TASK-93, `58a74e4`). DISPOSITION "Parked with the backend" lists a
distinct downscaled preview. On 2026-12-02 the owner ruled:

1. **Who sees the preview:** every member who can open the board. Only the original stays gated
   by `native`.
2. **Who makes it:** the uploader's browser shrinks the image and uploads both. The server stores
   what it is given and does not decode images. It trusts the uploader for the preview's content;
   record that as a known limit of the demo-grade backend (R-22).

OpenCode builds the browser side in parallel (TASK-102) against the contract below. Do step 1
first and tell me when it is in the working tree, since TASK-102 typechecks against it.

## Contract (all names `[draft]`)

- `packages/model/src/http.ts`:
  - `reserveAssetRequest` gains `preview?: { sha256: Sha256; mediaType: string; bytes: number }`.
  - `assetReservation` gains `previewContentPath?: string`, present while a declared preview is
    not yet stored.
  - New `ASSET_PREVIEW_MAX_EDGE = 1024` (longest side in pixels, working value, R-15 style: the
    owner may change it). The server does not enforce it; the browser does.
- `PUT {previewContentPath}` stores the preview. `previewContentPath` is the content path with
  `?variant=preview`. The server checks the bytes against the declared `sha256`, `bytes` and
  `mediaType` exactly as it does for the original, and the media type must be in
  `ASSET_MEDIA_TYPES`, with the same size limit.
- An asset whose reservation declared a preview becomes `ready` only when both contents are
  stored. Reserving an existing asset again returns its state; once a preview is stored, a later
  reservation's preview fields are ignored. An existing asset without a preview accepts a
  preview declared by a later reservation.
- `GET .../assets/{id}?variant=preview`: any board member gets the preview bytes and media type.
  An asset with no stored preview falls back to the original only when `native` allows it;
  otherwise `PERMISSION_DENIED` as today. `variant=original` is unchanged.

## Write

`packages/model/src/http.ts` (asset bodies and the constant only), `apps/server/src` (asset
routes, storage, new tests named `asset-preview*.test.ts`), `contracts-draft` (schemas, the
`storage.sql` asset columns, `src/openapi.ts` and the regenerated `openapi.json`,
`verify.test.ts` only if the schema check needs it), `docs/specs/revisions.md` (R-09: the
preview is readable by every member, the original needs `native`, the preview is made by the
browser and trusted; owner, 2026-12-02), `docs/reviews/DISPOSITION.md` (move the preview bullet
from "Parked with the backend" to Closed with this task). Never check out, restore or stash any
file. Do not touch `packages/shared-client`, `packages/konva` or `apps/demo`.

## Tests (cite R-09)

- A viewer on a board whose `native` is `none` gets the preview and is denied the original.
- A legacy asset with no preview: the viewer is denied; an editor allowed by `native` gets the
  original bytes through `variant=preview`.
- Preview bytes that do not match the declared digest, size or type are rejected; the asset stays
  pending.
- An asset with a declared preview is not `ready` after only the original is stored.
- Mutations: gate the preview by `native` again; mark ready after the original alone; skip the
  preview digest check. Each must fail a test.

`VITEST_MAX_WORKERS=3 npm run check`. The shared browser suite may fail until TASK-102 lands;
say which cases.

## Report

`docs/tasks/reports/TASK-101-codex.md`, Prettier-formatted: contract as built, tests, mutation
results, check output.
