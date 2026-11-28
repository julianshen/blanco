# TASK-30 verification

## Verdict

**Fail.** The happy path works, including a real IndexedDB abort that leaves the board unchanged
and a byte-exact native archive round trip. Invalid image bytes can still be committed and make
native export fail. A valid imported asset can also take over the ID of a newly inserted image
with a different digest, so the successful insert points to the wrong bytes.

## Done-check output

Ran the checks in an isolated copy of the working tree. Its dev server used port 4178, and its
generated browser evidence stayed in temporary storage.

| Command                                                                               | Result                                    |
| ------------------------------------------------------------------------------------- | ----------------------------------------- |
| `npx vitest run packages/local packages/editor packages/konva apps/demo`              | 24 files, 158 tests passed                |
| `npm run typecheck -w @blanco/local`                                                  | Exit 0                                    |
| `npm run typecheck -w @blanco/editor`                                                 | Exit 0                                    |
| `npm run typecheck -w @blanco/konva`                                                  | Exit 0                                    |
| `npm run typecheck -w @blanco/demo`                                                   | Exit 0                                    |
| `npx eslint packages/local packages/editor packages/konva apps/demo --max-warnings 0` | Exit 0, no diagnostics                    |
| `npx prettier --check packages/local packages/editor packages/konva apps/demo`        | All matched files use Prettier code style |
| `npm run e2e -w @blanco/demo`                                                         | 20 passed in Chromium                     |

Independent probes are in `/tmp/blanco-task30-review.Md2lS6/packages/local/src/task30-probe.test.ts`
and `/tmp/blanco-task30-review.Md2lS6/apps/demo/e2e/task30-probe.test.ts`. Several browser probes
assert the observed bad behavior so they can document the reproduction explicitly.

## Invariant coverage

| Invariant                                                              | Shipped test                                                                                                                        | Can it fail? Independent evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 25 MiB per image, PNG/JPEG/WebP                                        | `assets.test.ts`, “stages PNG/JPEG/WebP, parses dimensions, deduplicates identical bytes, and rejects unsupported types or >25 MiB” | The test catches raising the limit or removing the MIME allowlist. It stages a synthetic PNG and rejects GIF by its declared MIME. It has no valid JPEG or WebP fixture and no mismatched MIME/bytes case. My probe accepted exactly 25 MiB, rejected one byte over, and reopened actual 17×9 Chromium-encoded JPEG and WebP files with correct dimensions. See RV30-01.                                                                                                          |
| Digest identity, original bytes, ready status and asset capability     | Same stage test, plus “atomic insert persists across IndexedDB reopen and failing attachAsset leaves no node”                       | A constant digest or unavailable stage status fails. Concurrent staging of identical bytes returned one ID. In Chromium, inserting the same PNG with two names produced two nodes, two journal entries and **one** asset row. Reopen and restage returned the same ID and the original bytes. The shipped tests miss cross-digest ID collisions. See RV30-02.                                                                                                                     |
| `core.asset.insert` submits attach, add and assign together            | `asset-commands.test.ts`, “inserts a core.image with asset.attach, node.add, and node.assets in one transaction”                    | Omitting `node.assets` fails. The test checks final scene contents and misses an extra submission. An independent real-editor probe checked the exact submitted operation list in each insert's journal entry and exercised undo and redo across the same local session.                                                                                                                                                                                                          |
| `attachAsset` write group, durable settlement and rollback             | `assets.test.ts`, “atomic insert persists across IndexedDB reopen and failing attachAsset leaves no node”                           | Removing the memory failure injection or IndexedDB asset write fails. The shipped abort half uses the memory backend. In Chromium I wrapped the real `IDBObjectStore.put`, captured `assets`, `boards`, `nodes`, `journal` and `leases` in its transaction, and aborted from the asset request's success callback. The demo reported “Atomic write failed,” the optimistic node disappeared, and head, nodes, assets and journal were all zero both immediately and after reload. |
| Bitmap paints once per asset per stage, missing bytes show placeholder | `image.test.ts`, “decodes an asset once per stage and draws a placeholder when missing”                                             | The test catches duplicate decoding and removal of the placeholder. It mounts one stage with two nodes sharing one asset and a missing asset. My Chromium probe distinguished actual green image pixels from the placeholder. Returning bytes to the same stage exposes RV30-03.                                                                                                                                                                                                  |
| Reload and `.blanco` export/import retain a usable image               | `e2e/assets.test.ts`, “insert PNG shows image, survives reload, and exports/imports in .blanco”                                     | The test checks node/asset counts and successful import. It stays green when the renderer always paints placeholders. My separate test sampled actual canvas pixels after insert, reload, import and reload of the imported board, then compared the archive attachment byte for byte. The gallery's separate “Save editable file” path also retained the exact bytes.                                                                                                            |
| Insert image control and error handling                                | `e2e/assets.test.ts`, same browser test                                                                                             | The test calls `setInputFiles` on the hidden input. There is no shipped keyboard or rejected file-read assertion. A synthetic read failure and sequential keyboard navigation expose RV30-04 and RV30-05.                                                                                                                                                                                                                                                                         |

## Mutants

Applied one change at a time and restored files only in
`/tmp/blanco-task30-mutants.4nK6Mo`.

| Change                                                           | Result                                                                                                                                                           |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accept exactly one byte over the limit in both size checks       | Killed by the local stage test                                                                                                                                   |
| Remove the declared MIME allowlist                               | Killed by the local stage test                                                                                                                                   |
| Use a constant digest for all blobs                              | Killed by the local stage test                                                                                                                                   |
| Keep a staged asset unavailable until persisted                  | Killed by the local stage test                                                                                                                                   |
| Replace all parsed dimensions with 1×1                           | Killed by the local IndexedDB reopen test                                                                                                                        |
| Skip the IndexedDB asset `put`                                   | Killed by the local IndexedDB reopen test                                                                                                                        |
| Ignore the memory backend's `attachAsset` failure                | Killed by the local atomic rollback test                                                                                                                         |
| Drop `node.assets` from the command                              | Killed by the editor asset command test                                                                                                                          |
| Submit an extra empty transaction before the image transaction   | **Survived** the editor asset command test. Record submit calls and assert exactly one call with the expected operations.                                        |
| Skip the cache hit while a decode is in flight                   | Killed by the Konva image test, which saw two decodes instead of one                                                                                             |
| Omit placeholder paint for a missing image                       | Killed by the Konva image test                                                                                                                                   |
| Always paint a placeholder even after successful bitmap decoding | **Survived** the shipped PNG Playwright test. The independent pixel test failed on the first insert, receiving `[238,238,243,255]` instead of `[23,197,41,255]`. |

## Defects

### RV30-01 — High — Invalid or mismatched image bytes are admitted and block native export

In `packages/local/src/assets.ts:202`, staging checks the Blob's declared MIME, then accepts the
dimension parser's 1×1 fallback at line 144. Stage any of these inputs and inspect the returned
result. All three were accepted.

- An empty Blob labelled `image/png`.
- `new Blob(["plain text"], { type: "image/png" })`.
- Valid PNG bytes labelled `image/jpeg`.

In Chromium, inserting the text payload through the picker committed head 1 with one node, one
asset and one journal record. Editable export then failed with “Incorrect asset media type.”
The architecture's PNG/JPEG/WebP limit applies to file contents. Native export independently
checks those contents in `packages/export/src/native.ts:27`.

**Suggested fix.** Before returning ready or reusing a digest, verify the actual bytes against the
declared supported format and require valid dimensions. Return `VALIDATION` when detection or
parsing fails. Replace the synthetic header-only fixture with valid PNG, JPEG and WebP files, and
assert that a rejected input still permits native export of the existing board.

### RV30-02 — High — Imported asset IDs can capture a different newly inserted image

At `packages/local/src/assets.ts:223`, a new ID uses a 16-hex digest prefix without checking its
current owner. The collision needs no matching digest prefix between the two image files. Native
files carry independent asset IDs.

1. Generate a green PNG B and a different blue PNG A. Choose A's asset ID as
   `asset-${sha256(B).slice(0, 16)}`, but record A's own digest and bytes in its valid `.blanco`.
2. Import that archive and insert B using the picker. The insert reports saved, and both node
   references now point at A's ID. The scene still has A's digest. The IndexedDB asset count for
   this imported board is zero because A comes from the seed archive and B's write was skipped.
3. The new image actually paints blue, including after reload. In a direct `AssetPort` probe,
   staging B instead shadowed the read of A with B's bytes, while `pendingRecords` returned no
   write because the ID already existed.

**Suggested fix.** Deduplicate by the full digest and allocate an ID proven free across existing
metadata, persisted records and staged records. Check that each ID is tied to the same digest
where assets are read, reused or skipped for persistence. Cover the collision through native
import, insertion and reload.

### RV30-03 — Medium — A missing placeholder persists after the bytes are restored

`packages/konva/src/stage.ts:111` returns cached missing entries forever. Insert a valid opaque
PNG, delete only its `assets` row in IndexedDB, then reload. The existing image shows the
placeholder. Insert the identical PNG again in that mounted board. Chromium committed head 2
with two nodes and one restored asset row. The affected canvas pixel remained placeholder grey
for the full assertion timeout. The brief requires the placeholder for missing assets, and the
screen guidance calls for a retry path after attachment failure.

**Suggested fix.** Invalidate a missing entry when the relevant asset becomes available again
or is explicitly retried. Allow one read per recovery attempt, and retain completed decoded
entries for unchanged assets. Assert that the same mounted stage replaces the placeholder after
recovery.

### RV30-04 — Medium — A failed file read escapes the Result API and the demo alert

At `packages/local/src/assets.ts:209`, `await file.arrayBuffer()` may reject. Calling `stage` with
a Blob subclass whose `arrayBuffer` rejects produced an exception instead of a problem result.
In Chromium, overriding `Blob.prototype.arrayBuffer` to reject for one selected `File` produced
an unhandled `pageerror` and no visible alert. Head, nodes, assets and journal stayed at zero.
The demo handles failed Results but its promise chain at `apps/demo/src/index.tsx:424` ends with
`finally` and never handles the rejection.

**Suggested fix.** Map byte-read or hashing failures to a local problem Result and surface an
accessible error in the demo if the host's asset port rejects. Add a failing-read fixture that
checks the alert and confirms no write.

### RV30-05 — Medium — Insert image is unreachable by keyboard

`apps/demo/src/index.tsx:410` renders a plain label around a file input with `display: none`. On
a writable blank board, 30 sequential Tab presses skipped the input. The existing Playwright
test bypasses interaction by invoking `setInputFiles` directly. This breaks the product's
keyboard and focus requirements in P-03/P-04.

**Suggested fix.** Use a focusable native button that opens the file picker or a focusable
labelled file input with a visible focus ring. Verify opening the picker from the keyboard.

### RV30-06 — Low — The HTML Image fallback leaks an object URL after decode failure

`packages/konva/src/stage.ts:97` creates a URL and returns ownership only if image decode
succeeds. In Chromium, disable `createImageBitmap`, force an error on the fallback
`HTMLImageElement` blob URL, and record calls to `URL.revokeObjectURL`. The image used a
placeholder and the stage removed its canvases on disposal, but the generated URL was never
revoked.

**Suggested fix.** Revoke the URL in the decode failure path as well as the success disposal
path. Cover both success and failure with the fallback enabled.

## Rule violations

The TASK-30 changes inspected stay within the brief's source directories and the named demo
entry point. The editor change in `commands.ts` registers the new command. The existing
`store.ts` and `contracts.ts` declarations were unchanged, and the TASK-30 implementation adds
no dependency. Other agents' concurrent work was outside this scope. The editor command uses
no DOM, Node, Konva or Yjs APIs. Staged maps and decode caches belong to sessions and stages.
Asset identity uses IDs and digests. RV30-02 describes the collision in ID allocation.

Parsing image dimensions locally is consistent with the brief when the parser can establish a
valid type and geometry. The draft 1×1 fallback is incompatible with that requirement, as shown
by RV30-01. The extra internal asset metadata stored alongside the blob is compatible with the
existing write group and keeps the public store declarations intact. The reopen tests verified
the metadata persisted with the blob.

## Not checked

Physical-device file pickers, other browser engines, operating-system quota exhaustion and
shared uploads were outside this verification. The atomic write probe used a real Chromium
IndexedDB transaction with an injected abort. The shipped memory failure test separately used
`QUOTA`.

## Re-verification

### Verdict

**Fail.** All six original reproductions passed against the fixes. Four related cases still fail
the coordinator's ruling. Staging accepts a PNG header without image data, separate imports can
reuse one asset ID for different bytes, a delayed commit can leave recovered bytes behind a
placeholder, and disposal leaves an in-flight fallback URL live.

### Done-check output

Ran in the temporary copy at `/tmp/blanco-task30-reverify.dtffgP`. The original probes were
adapted to the new picker control and rerun against the current code.

| Check                                                                                   | Result                                                                                         |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `npx vitest run packages/local packages/editor packages/konva apps/demo`                | 24 files, 162 tests passed                                                                     |
| `npm run typecheck -w @blanco/local`, `@blanco/editor`, `@blanco/konva`, `@blanco/demo` | All exit 0                                                                                     |
| `npx eslint packages/local packages/editor packages/konva apps/demo --max-warnings 0`   | Exit 0                                                                                         |
| `npx prettier --check packages/local packages/editor packages/konva apps/demo`          | All matched files use Prettier code style                                                      |
| `npm run e2e -w @blanco/demo -- assets.test.ts`                                         | 2 passed in Chromium                                                                           |
| Independent local probes                                                                | 5 passed                                                                                       |
| Independent Chromium probes                                                             | All 10 original paths passed. Four strengthened probes reproduced the remaining defects below. |

The Chromium controls still confirmed exact PNG bytes through reload and both editable export
paths, one record for repeat insertion, and a real IndexedDB abort leaving head, nodes, assets
and journal at zero.

### Findings by ruling

| Finding | Original reproduction                                                                                                                                                                                  | Re-verification                                                                                   |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| RV30-01 | Empty, plain-text and MIME-mismatched inputs now return `VALIDATION`. The malformed picker input left the board unchanged and editable export still worked. Actual PNG, JPEG and WebP fixtures passed. | **Open.** A header-only PNG still stages and commits.                                             |
| RV30-02 | Importing blue A at green B's proposed short ID, then inserting B in that board, now retains both digests and distinct IDs. B paints green before and after reload.                                    | **Open.** Separate imports still preserve a shared ID for different digests.                      |
| RV30-03 | Deleting the asset row, reloading and re-inserting the same PNG now restores the image in the original immediate-write probe.                                                                          | **Open.** Holding the write through the optimistic render leaves the stage grey after settlement. |
| RV30-04 | An unreadable Blob resolves to a failed Result. The picker shows “Could not read asset bytes,” emits no unhandled rejection, and leaves the board unchanged.                                           | **Fixed.**                                                                                        |
| RV30-05 | Tab reaches the named Insert image button, and Enter emits a file chooser event.                                                                                                                       | **Fixed.**                                                                                        |
| RV30-06 | A forced HTML Image decode error now revokes its fallback URL.                                                                                                                                         | **Open.** Disposing before either decode callback fires does not revoke the URL.                  |

### Remaining defects

- **RV30-01, High.** Take the first 24 bytes of a valid PNG with nonzero dimensions. Chromium
  `createImageBitmap` rejects that exact Blob. Selecting it through Insert image nevertheless
  settles at head 1 with one node, one asset, one journal entry and no alert.
  `packages/local/src/assets.ts:38` checks the signature and dimensions, and staging uses
  that as sufficient evidence at line 245. Require an actual decode of the declared format
  before writing the staged map. Use complete image fixtures and truncate a valid fixture in the
  regression test. The shipped JPEG and WebP success fixtures are byte headers constructed by
  the test and do not exercise image decode.
- **RV30-02, High.** Create two valid `.blanco` files with different opaque PNGs and the same
  asset ID `shared-portable-id`. Import each. Both render their own pixels and receive separate
  board IDs, but both scene assets retain `shared-portable-id` for different SHA-256 digests.
  `allocateAssetId` only checks the currently open board, and the demo import path retains the
  incoming IDs. Apply the ruling at the import boundary as well, updating the asset metadata
  and its references consistently.
- **RV30-03, Medium.** Delete the PNG asset row and reload to paint the missing placeholder.
  Call the demo's `delayWrites()`, re-insert the identical PNG, and allow the optimistic
  two-node scene to paint. Release the write. Head advances to 2, IndexedDB has an asset row,
  and “Saved locally” appears, but the canvas stays grey for the image assertion's full
  1.8-second timeout. Sending a wheel event to the same mounted stage immediately allows it to
  paint green. The optimistic scene signal arrives while `snapshot().seq` is unchanged. On
  confirmation the adapter emits status, while the stage listens to scene, view and preview
  changes. Invalidate by the recovered asset's availability or metadata and schedule a frame
  on changes relevant to a missing entry. Keep the delayed-write probe as the regression.
- **RV30-06, Low.** Disable `createImageBitmap`, instrument the URL methods, and hold the
  HTML Image fallback's blob load before either `load` or `error`. Dispose the stage while the
  load is pending. The stage removes its canvases without revoking the generated URL. The
  loading cache entry has no URL until decode settles. Track the URL as soon as it is created,
  release it and detach callbacks on disposal, and make cleanup safe when a callback arrives
  after disposal.

### Test gaps

The two prior surviving mutations still pass in the temporary mutation copy. The command test
still accepts an extra empty submit before insertion. The shipped PNG browser test still passes
with all decoded bitmaps painted as placeholders. Assert the exact submit count and compare
opaque image pixels in the supported browser flow.

The independent reproductions are in
`/tmp/blanco-task30-reverify.dtffgP/apps/demo/e2e/task30-probe.test.ts` and
`/tmp/blanco-task30-reverify.dtffgP/packages/local/src/task30-probe.test.ts`. Repository writes
were limited to this report. Physical file pickers and operating-system quota exhaustion remain
unverified.
