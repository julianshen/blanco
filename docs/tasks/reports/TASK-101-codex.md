# TASK-101 browser-made asset previews on the server

The owner’s 2026-12-02 R-09 ruling lets every board member read a stored preview, the default
GET variant. Reading the original requires `exportPolicy.native`, including when
`variant=preview` falls back to the original. The browser’s working longest-edge limit is `ASSET_PREVIEW_MAX_EDGE`
(1024 px). Under R-22 the server checks digest, byte count and supported image headers and trusts
the uploader for the preview’s pixels and resize.

## Contract and storage

- `reserveAssetRequest.preview` declares SHA-256, media type and byte count. A pending preview
  adds `previewContentPath` to the reservation. The path appends `?variant=preview` to the
  original content path.
- PUT defaults to the original. Each part has its own declared metadata and stored status.
  The asset becomes ready when its original and any declared preview have been stored.
  Identical PUTs are safe to retry. The current reservation state is returned for a replay
  of the same idempotency key and body. A different body under that key still returns
  `ID_REUSE`.
- A fresh reservation can add a preview to a legacy asset. A conflicting declaration for a
  still-pending preview returns `CONFLICT`. A stored preview is reused and later declarations
  leave it intact. An already stored original remains readable under `native` while a newly
  declared preview is pending.
- The preview has a board-scoped object key separate from originals. The draft SQL and
  PGlite initialization add preview metadata and a storage flag. Original dimensions and
  asset attachment metadata still describe the original.
- The HTTP schemas describe both new fields. The OpenAPI generator documents the upload
  variant and the current read policy. The generated JSON came from
  `WRITE_OPENAPI=1 npm run test -- contracts-draft/verify.test.ts` followed by Prettier.

R-09 and DISPOSITION record the ruling and the uploader trust limit.

## Tests and mutations

`apps/server/src/asset-preview.test.ts` uses PGlite and real authenticated HTTP. It checks both
upload orders, current reservation state, safe retry, legacy fallback, membership, the original’s
native policy, the preview’s own media type, and rejection of digest, byte count and type
mismatches. It also checks the supported media allowlist and upload byte limit. The earlier
asset tests cover the legacy original-only path.

Before the implementation, the preview suite failed all six initial cases. The old reservation
schema returned HTTP 400 for declarations with a preview. The completed suite in a disposable
copy of `b458b59` passed all seven cases.

```text
$ npm run test -- apps/server/src/asset-preview.test.ts
Baseline: 7 passed, exit 0
```

The mutations ran one at a time in the disposable copy. Each selected test exited 1.

| Mutation                                      | Filter after `-t`              | Failure                                             |
| --------------------------------------------- | ------------------------------ | --------------------------------------------------- |
| Gate the stored preview by `native` again     | `a stored preview is readable` | Viewer received 403 instead of 200.                 |
| Mark the asset ready after the original alone | `a stored preview is readable` | Storage reported `ready` instead of `pending`.      |
| Skip the preview digest comparison            | `a mismatched preview digest`  | The mismatched preview returned 204 instead of 400. |

## Repository and browser checks

Both commands exited 0 in the disposable `b458b59` copy with the TASK-101 changes overlaid.
This used the committed client and excluded the concurrent TASK-102 work.

```text
$ VITEST_MAX_WORKERS=3 npm run check
Test Files  117 passed (117)
     Tests  1339 passed (1339)

$ npm run e2e:shared -w apps/demo -- --output /tmp/blanco-task101-browser-results
31 passed (2.2m)
```

Both TASK76-C01 asset cases and the TASK76-C02 upload-retry/native-policy case passed.
TASK76-C02 exercises an original-only upload in this run. When the uploader declares
a stored preview, its legacy assertions that default and preview GETs return 403 for the
viewer apply only to the original-only fixture. The browser-generated preview journey
is part of TASK-102.
