# TASK-30: images on a local board (D-02)

Write directories: `packages/local/src/` (not `store.ts`), `packages/editor/src/` (not
`contracts.ts`) for `core.asset.insert`, `packages/konva/src/` for the image painter, and
`apps/demo/` for an "Insert image" control. Codex is re-applying work in `packages/model` and
`packages/editor/src/object-commands.ts`: put the new command in a new file and touch nothing
else in the editor.

Read: `docs/specs/architecture.md` "Native file" (limits, media types), "Local storage" (assets
store, atomic write groups), "Reference limits"; `docs/specs/contracts.md` command row
`core.asset.insert` and the `assets` capability; `packages/session/src/contracts.ts` (`AssetPort`);
`packages/local/src/store.ts` (`AssetRecord`, `WRITE_GROUPS.attachAsset`); `docs/design/screens.md`
for the insert flow and errors.

- Local `AssetPort`: `stage(file, name)` reads the bytes, checks media type (PNG, JPEG, WebP) and
  the 25 MiB limit, computes SHA-256, reads pixel size, and stores the blob; identical bytes share
  one record. `read` returns the original. `status` is `ready` once stored. Declare the `assets`
  capability.
- `core.asset.insert { assetId, pose? }`: `asset.attach`, `node.add` of a `core.image`, `node.assets`
  in one transaction, all in the `attachAsset` write group (product p6 "local data and attachments
  save together").
- Konva draws images from the asset port, decoding once per asset per stage; a missing asset draws
  the placeholder.
- The native file export and import include the asset bytes (already supported by `native.ts`:
  wire the demo to pass them).

Tests: unit tests for limits, media types, deduplication and atomic insert (a failing asset write
leaves no node); Playwright: insert a PNG, it shows, reload keeps it, export `.blanco` and import it
keeps the image (D-02, A-01).

## Review ruling (after verification)

From `reports/TASK-30-verify-codex.md`: fix RV30-01 to RV30-06, each reproduction first as a failing
test. Bytes must decode as the declared media type and match their digest and size before staging
(RV30-01). Asset ids are never reused across boards or imports for different bytes: derive the
asset identity from the digest or remap ids on import (RV30-02). Read failures become `Result`
problems shown in the UI, never thrown (RV30-04). Insert image is a real, focusable control with an
accessible name (RV30-05, Q-01). Revoke every object URL (RV30-06).
