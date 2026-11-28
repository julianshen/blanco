# TASK-21 Native .blanco files

## Files

- `packages/export/src/native.ts` implements the byte-oriented writer and reader.
- `packages/export/src/native-zip.ts` checks ZIP directory records, entry names, local headers, descriptors, lengths and CRC, and bounds decompression.
- `packages/export/src/native-scene.ts` validates UTF-8, known v1 fields and scene references.
- `packages/export/src/native.test.ts` tests portable round trips, determinism, limits, corrupt archives and format compatibility.
- `packages/export/src/index.ts` exports the native-file API.
- `packages/export/package.json` declares fflate. The authorized installation generated lockfile changes, including workspace entries for existing plugin work.
- `docs/tasks/reports/TASK-21-codex.md` records the implementation and verification.

## Exports

- `writeNativeFile(scene, assets)` writes a deterministic ZIP with scene.json first, then one entry per referenced digest in ASCII order. It checks scene structure, references, asset sizes, hashes and media signatures.
- `readNativeFile(bytes, limits?)` returns the complete scene and verified asset bytes after validation succeeds. It checks directory metadata before inflating and checks measured output during inflate. A failure returns only a problem. An unknown positive integer major version returns INCOMPATIBLE_VERSION.
- `NativeFileLimits` accepts numeric cap overrides. The reader applies tighter archive entry, decompressed archive byte and single asset byte limits. Other shared limits do not apply to this archive reader.

## Commands

The initial focused test run failed on the missing native module. The extended round-trip test exposed a further failure when the semantic validator treated an unknown pose field as a coordinate. The fix passes only declared pose fields to semantic validation and returns the original parsed object with all fields retained.

An offline install attempt exited with ENOTCACHED. The authorized retry ran one successful npm install and added fflate 0.8.3.

| Scoped command                                | Result                                    |
| --------------------------------------------- | ----------------------------------------- |
| `npx vitest run packages/export`              | 2 files, 26 tests passed                  |
| `npm run typecheck -w @blanco/export`         | Exit 0, no diagnostics                    |
| `npx eslint packages/export --max-warnings 0` | Exit 0, no diagnostics                    |
| `npx prettier --check packages/export`        | All matched files use Prettier code style |

The A-01 unit fixture retains unknown root and nested properties, part IDs, edges, order and exact image bytes. The high-ratio test patches both declared size fields and checks that the inflater receives fewer bytes than the full compressed payload. A streamed ZIP fixture also exercises data descriptors.

## Guesses

- **[draft] ZIP profile.** The reader accepts single-disk ZIP32 with stored and DEFLATE entries, including ZIP32 data descriptors. The writer stores entries without compression and uses a fixed DOS timestamp. ZIP64, split archives, encryption and other compression methods fall outside this profile.
- **[draft] Portable JSON.** Known fields follow the v1 schema. Additional JSON fields survive at every level, as required by the portable-data rule. JSON serialization keeps document array and property order. Determinism is for the same scene input and bytes. Semantically equal objects built with different property insertion orders can produce different archives.
- **[draft] Asset matching.** Media checks use PNG, JPEG and WebP signatures. Unreferenced assets in an import reject, while a writer can take a broader cache map and selects the referenced entries. Asset dimensions are checked as positive integers in the scene record. The codec does not decode images to measure dimensions.
- **[draft] Import limits.** Host overrides can tighten the architecture caps. Archive and asset byte caps count decompressed bytes. Exceeded caps return TOO_LARGE.

## Contract problems

`Partial<typeof LIMITS>` would restrict each override to the literal default from the const model export. The equivalent mapped type widens those literals to numbers so hosts can specify smaller limits.

`validateScene` expects schema-checked input and treats every value inside pose as a coordinate. The codec validates known v1 structure locally and passes a known-pose view to semantic validation. The returned scene retains the actual portable data.

## Not verified

A-01 and D-02 browser flows, staged publication, cross-profile reimport, image decode fidelity, and maximum-size performance. This task delivers the pure codec used by those workflows.
