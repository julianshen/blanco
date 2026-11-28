# TASK-24 PNG export and demo file operations

## Files

- `packages/export/src/png.ts` rasterizes SVG in the browser and reads image originals for embedding.
- `packages/export/src/png.test.ts` checks dimension validation, SVG image embedding and missing-image fallbacks.
- `packages/export/src/svg.ts` returns document dimensions, embeds prepared image data URLs and colors core stickies from theme tokens.
- `packages/export/src/index.ts` exports the browser PNG API.
- `apps/demo/src/board-files.tsx` provides PNG, SVG and editable-file downloads, import, scale and fallback controls.
- `apps/demo/src/imported-boards.ts` validates and durably publishes imported archives, supplies the import baseline to the local backend and exposes original attachments to the demo.
- `apps/demo/src/index.tsx` mounts the file controls and switches to a successfully imported board.
- `apps/demo/tsconfig.json` enables existing Node type declarations for the Playwright download and upload fixtures.
- `apps/demo/e2e/files.test.ts` checks PNG dimensions and pixels, native round trips, corrupt import isolation, image bytes and unknown plugin data after an edit and reload.
- `docs/tasks/reports/TASK-24-codex.md` records the implementation and verification.

## Exports

- `exportPng({ svg, width, height, scale })` returns `Promise<Result<Blob>>`. It validates scale and dimensions before allocating a canvas, rasterizes the document SVG at the requested size and releases the object URL and canvas backing store.
- `readSvgImages(scene, read)` reads each referenced original once per export. Decodable PNG, JPEG and WebP originals become data URLs. The pure SVG exporter lists images whose originals are unavailable and applies the requested fallback. The read callback keeps session dependencies at the host boundary.
- `SvgExportRequest.imageSources` is an optional asset-ID map. `SvgExport.width` and `height` expose the document bounds, including the existing viewBox margin.
- `BoardFiles` adds the demo file controls. `decodeArchive`, `loadArchive`, `saveArchive`, `importedBackend` and `importedAssets` provide the demo import integration.

## Commands

The first focused Vitest run failed on the missing PNG module. The first Chromium PNG check returned black pixels inside both stickies. The core sticky fragment relied on the default SVG fill. The pure exporter now applies the theme's sticky fill and uses the theme text color independently. The browser checks pass with the original pixel assertions.

| Command                                                                                                                                                                | Result                                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `npx vitest run packages/export apps/demo`                                                                                                                             | 4 files, 31 tests passed                                                                   |
| `npm run typecheck -w @blanco/export`                                                                                                                                  | Exit 0                                                                                     |
| `npm run typecheck -w @blanco/demo`                                                                                                                                    | Exit 0                                                                                     |
| `npx eslint apps/demo packages/export --max-warnings 0`                                                                                                                | Exit 0, no diagnostics                                                                     |
| `npx prettier --check packages/export apps/demo/src apps/demo/e2e apps/demo/index.html apps/demo/package.json apps/demo/tsconfig.json apps/demo/playwright.config.mjs` | All matched files use Prettier code style                                                  |
| `npm run e2e -w @blanco/demo`                                                                                                                                          | 10 Chromium tests passed                                                                   |
| `npm run build -w @blanco/demo`                                                                                                                                        | Built successfully. Vite reported a 587.26 kB JS chunk above its 500 kB warning threshold. |
| `git diff --check`                                                                                                                                                     | Exit 0                                                                                     |

The stop-gate findings were resolved with Node declarations, Error rejections that preserve IndexedDB causes, and a block-bodied canvas callback.

## Guesses

- **[draft] Raster size and defaults.** The PNG API defaults to 2×, rounds fractional output dimensions up, and limits each scaled side to 16,384 pixels. The demo also offers 1× and 0.5×. Transparent pixels outside document objects match the SVG.
- **[draft] Fallback.** Whole-board PNG and SVG list each object needing fallback and offer retry, placeholders, omission or cancellation. Editable files require the exact original bytes.
- **[draft] Import publication.** The demo bounds compressed file bytes before reading them. The native codec then validates the archive, scene and assets. The demo publishes the entire validated archive as one IndexedDB record under a fresh UUID and only then switches boards. The URL selects the imported board on reload. The prior board remains addressable through browser history.
- **[draft] Import baseline.** Import starts with an empty history and keeps portable node, edge and asset IDs. The first edit writes the surviving baseline objects and the edit through the existing fenced local transaction. Later edits use the normal affected-record path. The archive retains the portable metadata and attachment bytes that the current local snapshot store cannot represent.

## Contract problems

- The local adapter exposes opening and transactional editing. It has no publish-validated-scene operation or attachment persistence API. A demo-owned archive record and backend wrapper supply the import baseline and the read side of the asset port. An adapter-level import would replace this bridge.
- The renderer and shape definitions provide no complete raster representation for an object without an SVG exporter. The demo offers explicit placeholder or omission fallback.
- Core sticky SVG fragments omit presentation values. The pure exporter supplies theme colors in the owning export package.

## Not verified

Verification covered desktop Chromium. Safari and Firefox canvas encoding, maximum-size allocations at the accepted limit, and browser storage failures during an import remain unverified.
