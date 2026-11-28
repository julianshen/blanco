# TASK-21: the native `.blanco` file in `packages/export`

Write directory: `packages/export/src/` (new `native.ts` and tests). Add `fflate` to
`packages/export` dependencies (coordinator decision, OD-10) and run `npm install` once.
Dependencies stay pure: no DOM APIs; bytes are `Uint8Array`.

Read: `docs/specs/architecture.md` "Native file" (format, import limits, publish), "Reference
limits", "Versioning"; `docs/specs/product.md` "Data and export" and A-01; `docs/specs/acceptance.md`
A-01 and D-02; `contracts-draft/schemas/scene.schema.json` and `model.schema.json`;
`packages/model` (`validateScene`, `canonicalJson`, `sha256Hex`, `LIMITS`); hard rule 11.

## API `[draft]`

```ts
export function writeNativeFile(
  scene: Scene,
  assets: ReadonlyMap<Sha256, Uint8Array>,
): Result<Uint8Array>;
export function readNativeFile(
  bytes: Uint8Array,
  limits?: Partial<typeof LIMITS>,
): Result<{
  readonly scene: Scene;
  readonly assets: ReadonlyMap<Sha256, Uint8Array>;
}>;
```

## Rules (arch p6)

- `scene.json` at the root, UTF-8; asset bytes at `assets/{sha256}`, one entry per distinct
  digest; no `assets/` directory when there are none. Writing is deterministic (same input, same
  bytes): fixed entry order and timestamps.
- Reading checks before trusting anything: total decompressed size against `archiveBytes`, entry
  count against `archiveEntries`, entry names (no absolute paths, no `..`, no backslashes, no
  duplicates, only `scene.json` and `assets/<64 hex>`), each asset's SHA-256 equals its name and
  its size and media type match the scene's record, single asset size against `assetBytes`.
  Stop decompressing as soon as a limit is exceeded (a zip bomb must not exhaust memory).
- Then parse `scene.json`, check `format` and `version` (an unknown major version returns
  `INCOMPATIBLE_VERSION`, arch p5), and run `validateScene`; any defect is `VALIDATION` listing it.
- Every field the reader does not understand is kept exactly (hard rule 11, P-05).
- Failures never return a partial scene.

## Tests

- A-01: write then read returns a scene with the same `canonicalJson` and identical asset bytes,
  including unknown plugin data and part ids.
- Deterministic output.
- Each limit and each bad name rejected with the right code; a crafted high-ratio archive is
  rejected without decompressing it fully.
- A tampered asset (bytes not matching the name) and a missing asset are rejected.
- Unknown major version gives `INCOMPATIBLE_VERSION`.
