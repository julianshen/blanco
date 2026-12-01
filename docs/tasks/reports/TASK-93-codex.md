# TASK-93 original-resolution asset policy

`allowsStoredOriginalRead` in `apps/server/src/http.ts` applies the board's `native` minimum
role to reads of stored original-resolution assets. The asset handler validates the requested
variant and runs that one check for `original`, explicit `preview`, and the default preview.
All three currently return the stored original on success. Denial remains HTTP 403 with
`PERMISSION_DENIED` and “Export policy denies this image”.

The `image` key covers PNG and SVG export. Native file export retains its existing
`native` check. The board continues to show “Image unavailable: Export policy denies this
image”. R-09 records the owner's 2026-12-01 ruling. The review disposition records the
key as settled and carries the distinct downscaled preview as open.

## Verification

The R-09, TASK76-C02 and hard rule 10 server tests use real authenticated board members and
persist both crossed policies:

| Native minimum | Image minimum | Viewer original, preview and default | Owner original, preview and default |
| -------------- | ------------- | ------------------------------------ | ----------------------------------- |
| Owner          | Viewer        | 403 with the existing problem        | 200 and original PNG bytes          |
| Viewer         | Owner         | 200 and original PNG bytes           | 200 and original PNG bytes          |

The TASK76-C02 shared browser case now persists `native: owner` with `image: viewer`. The
owner's retry recovers the upload and the owner sees the image. A viewer gets 403 for
default, preview and original. Desktop and phone show the same denial message. The
invalid-variant and cross-room assertions still run.

Before changing the handler, each server case failed on HTTP 200 where the viewer should
receive 403. The updated browser case failed on the same status check.

### Mutation tests

Each mutation bypassed the gate for one resolved variant in a disposable copy. The other
variant's test still passed.

```text
$ npm run test -- apps/server/src/assets.test.ts -t 'native gates'
Unmodified: 2 passed | 4 skipped (6)
Original bypass: 1 failed | 1 passed | 4 skipped (6), exit code 1
Preview bypass:  1 failed | 1 passed | 4 skipped (6), exit code 1
```

Both targeted failures observed HTTP 200 instead of 403 for the affected viewer request.

### Browser evidence

- Desktop at 1100 × 760 CSS px — `/private/tmp/blanco-task93-evidence/denied-image-desktop.png`
- Emulated phone at 390 × 844 CSS px — `/private/tmp/blanco-task93-evidence/denied-image-phone.png`

Physical devices were not verified.

### Gate output

The gates ran in a disposable copy of `55bb4f2` with the TASK-93 changes overlaid. Ports
4173 and 4174 were busy, so the default and offline Playwright configs in the copy used
4233 and 4234 respectively. All four commands exited 0.

```text
$ VITEST_MAX_WORKERS=3 npm run check
Test Files  106 passed (106)
     Tests  1316 passed (1316)

$ npm run e2e:shared -w apps/demo -- --output /tmp/blanco-task93-shared-results
31 passed (2.1m)

$ npm run e2e -w apps/demo -- --output /tmp/blanco-task93-default-results
183 passed (2.0m)

$ npm run e2e:offline -w apps/demo -- --output /tmp/blanco-task93-offline-results
3 passed (4.5s)
```

### OpenAPI follow-up

The asset-read description in the contracts-draft generator now names the `native`
export policy for both variants and cites R-09 and TASK-93. The generator uses a
description specific to `getAsset` so the follow-up stays within `contracts-draft`.
The regenerated document changes only that description.

```text
$ WRITE_OPENAPI=1 npm run test -- contracts-draft/verify.test.ts
Tests  136 passed (136)

$ npm run test -- contracts-draft/verify.test.ts
Tests  136 passed (136)
```
