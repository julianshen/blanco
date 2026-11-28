# TASK-30 Images on a local board (D-02) report

## Files

- `packages/local/src/assets.ts`: `createLocalAssets()` implementing `AssetPort` (`stage`, `status`, `retry`, `read`) with PNG/JPEG/WebP media-type checks, `LIMITS.assetBytes` (25 MiB) enforcement, SHA-256 hashing and deduplication, and PNG/JPEG/WebP pixel dimension parsing.
- `packages/local/src/backend.ts`: added optional `assets?: readonly AssetRecord[]` on `LoadedBoard` and `TransactionWrite`.
- `packages/local/src/memory-backend.ts`: stores `AssetRecord` blobs per board without JSON serialization loss, returns them on `load`, and triggers `"attachAsset"` failure injection when `write.assets?.length`.
- `packages/local/src/idb-backend.ts`: persists `AssetRecord` (with `SceneAsset` metadata) atomically inside `WRITE_GROUPS.attachAsset` alongside `boards`/`nodes`/`journal`/`privateState`, and restores `assets` + `scene.assets` on `load`.
- `packages/local/src/adapter.ts`: wired `createLocalAssets()`, declared `"assets"` in `capabilities`, passed `assetInfo` to `runTransaction`, attached `write.assets` for `asset.attach` transactions, rolled back `scene.assets` on write failure, and marked persisted assets on settlement.
- `packages/local/src/assets.test.ts`: unit tests for media types, 25 MiB limit, deduplication, IndexedDB reopen persistence, and atomic rollback on `attachAsset` failure.
- `packages/local/src/local.test.ts`, `packages/local/src/undo.test.ts`: updated capability expectations to `["history", "export", "assets"]`.
- `packages/editor/src/asset-commands.ts`: `createAssetInsertCommand()` implementing `core.asset.insert { assetId, pose? }` (`asset.attach`, `node.add` of `core.image`, `node.assets` in one transaction).
- `packages/editor/src/commands.ts`: registered `createAssetInsertCommand()` in `createCorePlugin`.
- `packages/editor/src/asset-commands.test.ts`: unit test for `core.asset.insert`.
- `packages/konva/src/stage.ts`: per-stage decoded `assetCache` (`createImageBitmap` / `Image`), `Konva.Image` rendering for `core.image`, placeholder fallback when missing/loading, and cleanup on `dispose()`.
- `packages/konva/src/image.test.ts`: unit test verifying one decode per asset per stage and placeholder rendering when missing.
- `apps/demo/src/imported-boards.ts`: seeds and merges `AssetRecord`s and `scene.assets` for imported `.blanco` archives.
- `apps/demo/src/index.tsx`: added `<InsertImage />` control (`stage` -> `core.asset.insert`) and included stored `assets` in Start-page `exportBoard`.
- `apps/demo/e2e/assets.test.ts`: Playwright test inserting a PNG, reloading, exporting `.blanco`, and re-importing.

## Exports

- `createLocalAssets` (`packages/local/src/assets.ts`): local `AssetPort` + `assetInfo` / `pendingRecords` / `markPersisted` helpers.
- `createAssetInsertCommand` (`packages/editor/src/asset-commands.ts`): `core.asset.insert` command definition.

## Commands

- `npx vitest run packages/local/src packages/editor/src packages/konva/src apps/demo/src` — PASS (`24 files`, `158 tests` passed; `packages/editor/src/asset-commands.test.ts` re-run after final 1-line fix: `1 file`, `1 test` passed).
- `npm run typecheck -w @blanco/local`, `@blanco/editor`, `@blanco/konva`, `@blanco/demo` — PASS (exit 0).
- `npx eslint packages/local/src packages/editor/src packages/konva/src apps/demo/src apps/demo/e2e --max-warnings 0` — PASS (exit 0).
- `npx prettier --check` on all modified/created files — PASS.
- `npm run e2e -w @blanco/demo` — PASS (`18 passed`).

## Guesses

- `[draft]` Parsed PNG/JPEG/WebP dimensions directly from binary headers in `readImageDimensions` (falling back to `1x1` if a synthetic test blob has no header) so `stage()` works identically in Node/jsdom and browsers without requiring DOM image decoding.
- `[draft]` Stored `SceneAsset` metadata as an optional `meta` field alongside `AssetRecord` in the IndexedDB `assets` store so `scene.assets` reconstructs exact dimensions and names on reopen without altering `store.ts`.

## Contract problems

- None blocking. `applyOps` requires `env.assetInfo(assetId)` for `asset.attach`, which `packages/local/src/adapter.ts` now supplies from `createLocalAssets`.

## Not verified

- Physical device file pickers and >25 MiB browser memory behavior in live Chromium.

## Fixes

Addressed `RV30-01` through `RV30-06` from `docs/tasks/reports/TASK-30-verify-codex.md` (each reproduced first as a failing test):

- **RV30-01** (`packages/local/src/assets.ts`, `packages/local/src/assets.test.ts`): Removed the `1x1` fallback in `readImageDimensions`, validated full PNG signature bytes, checked `bytes.byteLength === file.size`, and rejected empty, non-image, or MIME-mismatched blobs with `VALIDATION` before deduplicating or staging. Added valid JPEG (`17x9`) and WebP (`17x9`) fixtures alongside invalid/mismatched cases.
- **RV30-02** (`packages/local/src/assets.ts`, `packages/local/src/assets.test.ts`): Added `allocateAssetId` checking `persisted`, `staged`, and `scene.assets` so a newly staged asset never reuses an existing asset ID belonging to a different digest.
- **RV30-03** (`packages/konva/src/stage.ts`, `packages/konva/src/image.test.ts`): Stored `{ status: "missing", seq }` in `assetCache` and allowed one retry per new snapshot sequence when `editor.session.assets.status(assetId) === "ready"`.
- **RV30-04** (`packages/local/src/assets.ts`, `apps/demo/src/index.tsx`, `packages/local/src/assets.test.ts`, `apps/demo/e2e/assets.test.ts`): Wrapped `file.arrayBuffer()` and `sha256Hex()` in `try/catch` returning an `UNAVAILABLE` `Result` problem, and added `.catch()` handlers in `InsertImage` so read/settlement rejections surface in `role="alert"` without unhandled rejections.
- **RV30-05** (`apps/demo/src/index.tsx`, `apps/demo/e2e/assets.test.ts`): Replaced the `<label>` + `display: none` input with a focusable `<button type="button">Insert image</button>` triggering the hidden `<input type="file" aria-label="Insert image file" tabIndex={-1} aria-hidden="true" />`.
- **RV30-06** (`packages/konva/src/stage.ts`, `packages/konva/src/image.test.ts`): Revoked the fallback `URL.createObjectURL` URL in `decodeBlob`'s `catch` path when `HTMLImageElement` decode fails.

### Post-fix checks

- `npx vitest run packages/local/src packages/editor/src packages/konva/src apps/demo/src` — `24` files, `162` tests passed.
- `npm run typecheck -w @blanco/local`, `@blanco/editor`, `@blanco/konva` — Exit 0 (`@blanco/demo` typecheck hit 1 pre-existing error in concurrent `apps/demo/e2e/phone.test.ts:69`, outside TASK-30).
- `npx eslint packages/local/src packages/editor/src packages/konva/src apps/demo/src apps/demo/e2e/assets.test.ts --max-warnings 0` — Exit 0.
- `npx prettier --check packages/local/src packages/editor/src packages/konva/src apps/demo/src apps/demo/e2e/assets.test.ts` — Exit 0.
- `npm run e2e -w @blanco/demo -- e2e/assets.test.ts` — `2 passed (2.0s)` (`npm run e2e -w @blanco/demo` ran `20 passed` and `2` failures in concurrent `e2e/phone.test.ts` and `e2e/stage.test.ts`).
