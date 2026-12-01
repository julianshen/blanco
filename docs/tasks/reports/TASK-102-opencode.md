# TASK-102 report: browser-made image preview

Status: implemented against the TASK-101 model types and server working tree. No commit made.

## Shared client

- `SharedAdapterOptions` has the optional `[draft]` host hook
  `makePreview(file: Blob): Promise<Blob>`. `SharedAssets` invokes it before reservation and
  declares the preview digest, media type and size in `reserveAssetRequest.preview`.
- `AssetTransport.put` accepts the optional trailing variant (`"preview"` or `"original"`).
  The original is uploaded first; the preview follows. A failed preview leaves the original
  stored, and `retry` resumes only the missing preview. A failed original retries from the
  original.
- A rejected preview maker returns a `VALIDATION` problem whose message is exactly
  “Could not prepare a preview of the image.” No reservation is made in that case.
- Without `makePreview`, the previous original-only behaviour is unchanged.

## Demo

- `apps/demo/src/image-preview.ts` decodes the file, scales the longest side down to at most
  `ASSET_PREVIEW_MAX_EDGE` (never up), draws it to a canvas, encodes WebP, and falls back to PNG
  when WebP encoding is unavailable. Every image is re-encoded, including small ones.
- `shared-server-api.ts` passes `makePreview` into the shared adapter and routes the preview PUT
  through the content path with `?variant=preview`.
- `packages/konva/src/stage.ts` paints the `"preview"` variant. The shared unavailable-images
  notice reads the preview problem. Native download and editable-file export keep using
  `"original"`; the local adapter still ignores the variant.
- Added the approved preview failure text to the Undrawn working copy note in
  `docs/design/design-system.md`.

## Tests

- New `packages/shared-client/src/asset-preview.test.ts` cites R-09 and checks the reservation
  declaration, original-before-preview order, preview-only retry, and the exact maker-failure
  message.
- New `apps/demo/e2e/asset-preview.test.ts` uploads a 2000 × 1500 image through the real editor,
  checks the preview is 1024 × 768 and WebP, then opens the board as a viewer with `native: none`.
  The viewer frames the image (desktop zooms out about the canvas centre; phone uses **Fit board**),
  asserts the image bounds are wholly below the header, samples the image centre in page
  coordinates, has no unavailable notice, gets 200 for preview and 403 for the original. Desktop
  and phone screenshots are captured after framing.
- Updated the stage image assertion to read `"preview"` and adjusted the existing shared-image
  tests for the WebP preview's lossy pixel and the new preview/native policy. The old asset-policy
  assertion now checks preview readability and original denial separately.

## Mutations

Run against `apps/demo/e2e/asset-preview.test.ts` in a disposable copy:

- **Stage reads original again:** the framed image-visible assertion stayed false; the
  `native: none` viewer had no preview to draw.
- **`makePreview` not called:** the reservation had no `preview`; the test failed with
  `body.preview` undefined.
- **No downscale:** preview dimensions were 2000 × 1500 instead of 1024 × 768.

The unmodified shared-client preview tests and browser test passed before the mutations.

## Verification

```text
VITEST_MAX_WORKERS=3 npm run check
Test Files  118 passed (118)
     Tests  1342 passed (1342)
```

Ports 4173 and 4174 were occupied, so both browser suites ran in a disposable copy on port 4296:

```text
npm run e2e:shared -w apps/demo
31 passed (1.6m)

npm run e2e -w apps/demo
187 passed (1.9m)
```

Screenshots of the viewer board:

- `/tmp/blanco-task102-evidence/viewer-desktop.png`
- `/tmp/blanco-task102-evidence/viewer-phone.png`

Physical devices were not verified; these are Chromium desktop and phone-viewport screenshots.
The disposable run and mutation copies were deleted.
