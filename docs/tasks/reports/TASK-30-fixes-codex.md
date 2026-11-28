# TASK-30 remaining image fixes

## Files

- `packages/local/src/assets.ts` decodes images before staging and derives new asset IDs from the full digest.
- `packages/local/src/index.ts` exports the digest ID helper for the demo importer.
- `packages/local/src/assets.test.ts` uses complete PNG, JPEG and WebP fixtures and exercises the staged pipeline with a decoder double.
- `packages/konva/src/stage.ts` redraws recovered assets after confirmation and cleans up pending fallback decodes.
- `apps/demo/src/imported-boards.ts` normalizes imported asset IDs and their references.
- `apps/demo/src/index.tsx` saves the normalized archive for a new import before opening the board.
- `apps/demo/e2e/asset-regressions.test.ts` covers the four remaining cases.
- `apps/demo/e2e/assets.test.ts` verifies opaque image pixels before reload, after reload and after native import.
- `apps/demo/e2e/files.test.ts` checks canonical references while retaining the existing unknown-plugin round-trip assertion.
- `docs/tasks/reports/TASK-30-fixes-codex.md` records the result.

## Exports

- `assetIdForDigest` maps a full SHA-256 digest to the local asset ID used for new records and
  imports.
- `normalizeImportedAssetIds` maps incoming asset metadata, node asset lists and the core image
  asset field to the digest IDs before the new board is published.

| Finding | Reproduction and fix                                                                                                                                                                                                                                                                                                                                                                                 |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RV30-01 | Chromium rejected the 24-byte PNG prefix, but the picker saved it before the fix. Staging now checks the declared format and encoded dimensions, measures the bytes, hashes them, and requires successful browser decoding. The regression checks that the invalid insert leaves head, nodes, assets and journal at zero. It also checks valid PNG, JPEG and WebP fixtures through the real decoder. |
| RV30-02 | Two archives with different PNGs and the same portable asset ID initially opened with the same ID. New imports now use digest IDs in their scenes and saved archives. The regression imports and paints both colors in distinct boards.                                                                                                                                                              |
| RV30-03 | Held the same-asset re-insert through the optimistic frame and let IndexedDB confirm it. The stage had stayed grey until another input event. It now schedules a frame when confirmation makes a missing entry eligible for retry. The test observes the restored pixel on the same stage after settlement.                                                                                          |
| RV30-06 | Held an HTML Image decode before either callback while the stage owned its blob URL. Disposal now revokes the pending URL, detaches the handlers and settles the decode cleanup once.                                                                                                                                                                                                                |

All four Playwright regressions failed before the implementation changes.

## Commands

| Command                                                                                 | Result                                          |
| --------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `npx vitest run packages/local packages/editor packages/konva apps/demo`                | 24 files, 162 tests passed                      |
| `npm run typecheck -w @blanco/local`, `@blanco/editor`, `@blanco/konva`, `@blanco/demo` | All exit 0                                      |
| `npx eslint packages/local packages/editor packages/konva --max-warnings 0`             | Exit 0, no diagnostics                          |
| `npx eslint apps/demo --max-warnings 0`                                                 | Exit 0, no diagnostics                          |
| `npx prettier --check packages/local packages/editor packages/konva apps/demo`          | All matched files use Prettier code style       |
| `npm run e2e -w @blanco/demo`                                                           | 31 passed in Chromium in the isolated final run |
| `git diff --check -- packages/local/src packages/konva/src apps/demo`                   | Exit 0                                          |

## Guesses

- **[draft] Digest IDs and compatibility.** New imports converge on a single ID per full digest.
  Duplicate archive records for the same digest keep the first metadata record. Already-saved
  boards retain their original IDs and journal references. If a legacy record already occupies
  a new asset's digest ID on that board, staging allocates a suffixed ID.
- **[draft] Decoder selection.** Staging uses `createImageBitmap` when available and HTML Image
  decoding otherwise. The Node unit tests stub the decoder. The Chromium tests check actual
  image bytes.

## Contract problems

None.

## Not verified

Physical file pickers, other browser engines and operating-system quota exhaustion were outside
this run. Chromium exercised the HTML Image renderer's pending-disposal path with the bitmap
decoder disabled.
