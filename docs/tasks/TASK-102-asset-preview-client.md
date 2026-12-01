# TASK-102: browser makes and draws the image preview (R-09, owner 2026-12-02)

On 2026-12-02 the owner ruled that every member who can open a shared board sees its images
through a smaller preview, while the original stays gated by `native`. The uploader's browser
makes the preview. Codex builds the server side in parallel (TASK-101). Read its brief,
`docs/tasks/TASK-101-asset-preview-server.md`, for the wire contract. Codex will add the model
types and `ASSET_PREVIEW_MAX_EDGE` to `packages/model/src/http.ts` first; start with the parts
that do not need them, and I will tell you when they are in.

## Work

1. `packages/shared-client`: the adapter config takes an optional host function
   `makePreview(file: Blob): Promise<Blob>` (shared-client stays DOM-free). When it is given,
   `stage` makes the preview, declares it in the reservation, and uploads the original and then
   the preview. `AssetTransport.put` gains the variant. `retry` resumes whichever part is
   missing. If `makePreview` fails, staging fails with a problem whose message is "Could not
   prepare a preview of the image." Without `makePreview`, behaviour is as today. This changes a
   public type of `@blanco/shared-client`: that is approved for this task; keep it `[draft]` and
   update `tools/types` expectations if they cover it.
2. `apps/demo`: a new `src/image-preview.ts` that decodes the file, scales the longest side down
   to at most `ASSET_PREVIEW_MAX_EDGE` (never up), and encodes WebP, falling back to PNG when the
   browser does not encode WebP. Re-encode even small images, so the preview never carries the
   original's bytes or metadata. Wire it into the shared adapter and pass the variant through
   `src/shared-server-api.ts`.
3. Drawing uses the preview: `packages/konva/src/stage.ts` reads `"preview"` for painting, and
   the unavailable-images notice in `apps/demo/src/shared-board.tsx` reads the preview's
   problem. Export, "Save editable file" and native download keep reading `"original"`. The
   local adapter ignores the variant, so single-user boards are unchanged.
4. `docs/design/design-system.md`: add "Could not prepare a preview of the image." to the
   "Undrawn working copy (R-15)" note.

Write: the files named above, `packages/shared-client/src` (new tests named
`asset-preview*.test.ts`), `apps/demo/e2e/asset-preview.test.ts`, and existing tests only where
they assert the variant read by the stage. Do not touch `apps/server`, `contracts-draft` or
`packages/model`. Never check out, restore or stash any file.

## Tests (cite R-09)

- shared-client: with `makePreview` the reservation declares the preview and both parts upload;
  a failed preview upload is retried without re-uploading the original; `makePreview` failure
  gives the message above.
- Browser: a 2000 × 1500 image uploaded by an editor produces a preview whose longest side is
  1024; a viewer on a board whose `native` is `none` sees the image drawn (no unavailable
  notice) and still cannot download the original.
- Mutations: the stage reads `"original"` again; `makePreview` not called; no downscale. Each
  must fail a test.

`VITEST_MAX_WORKERS=3 npm run check`, the shared suite and the default suite. Ports 4173 and
4174 are busy: run browser suites in a disposable copy on other ports and say so.

Desktop and phone screenshots of the viewer's board showing the image. Physical devices not
verified.

## Report

`docs/tasks/reports/TASK-102-opencode.md`, Prettier-formatted.
