# TASK-21 Verify: native `.blanco` file (opencode)

## Verdict

**pass** — Scoped done-check passes (export 2 files/26 tests, typecheck/eslint/prettier clean). Adversarial probes in a temp dir (vitest root+config, aliased `@blanco/*` to repo `packages/*/src/index.ts`) passed for hostile names/duplicates, zip bomb early stop, limits, tampered/missing/wrong-media/unreferenced assets, unknown major version/malformed input, and A-01 unknown-plugin-data round trip.

## Done-check output

Ran in `/Users/julianshen/prj/blanco`:

`npx vitest run packages/export && npm run typecheck -w @blanco/export && npx eslint packages/export --max-warnings 0 && npx prettier --check packages/export`

```text
 RUN  v5.1.2 /Users/julianshen/prj/blanco
 Test Files  2 passed (2)
      Tests  26 passed (26)

> @blanco/export@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json

Checking formatting...
All matched files use Prettier code style!
```

## Adversarial probes (temp dir, outside repo)

Temp dir: `/tmp/task21-verify-opencode-probes` with `vitest.config.ts` aliasing `@blanco/*` to `/Users/julianshen/prj/blanco/packages/*/src/index.ts` and `node_modules` symlinked to repo `node_modules`.

Command:

`npx vitest run --root /tmp/task21-verify-opencode-probes --config /tmp/task21-verify-opencode-probes/vitest.config.ts hostile-final.probe.test.ts`

Result: **1 file / 1 test passed**.

Probe coverage:

- Path/name hostility: `../scene.json`, `/scene.json`, `\scene.json`, `assets/../x`, `assets/..\\x`, `C:/assets/<sha>`, uppercase asset digest, duplicate central-directory name patched to `scene.json` — all rejected `VALIDATION`.
- Zip bomb: high-ratio archive with forged local/central declared sizes, read with `archiveBytes:4096` — rejected `TOO_LARGE`.
- Limits: `archiveEntries`, `archiveBytes`, `assetBytes` overrides — rejected `TOO_LARGE`.
- Assets: tampered bytes, missing asset, wrong `mediaType`, unreferenced archive asset — rejected `VALIDATION`; no partial `value` returned.
- Version/format: unknown major `version:2` -> `INCOMPATIBLE_VERSION`; malformed format -> `VALIDATION`.
- A-01: unknown root/node/pose/asset fields and part IDs survived `writeNativeFile`/`readNativeFile`; `canonicalJson` equal; asset bytes identical.

## Invariant coverage

| Invariant                                                                                                | Test                                                     | Can it fail?                                                                           |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| A-01 round-trip preserves canonicalJson and identical asset bytes incl. unknown plugin data/part ids     | `native.test.ts` A-01; hostile probe A-01                | Yes. M1 killed in temp mutant run (dropped unknown field) during earlier verification. |
| Deterministic output, fixed order/timestamps, no empty assets dir                                        | `native.test.ts` deterministic test                      | Yes. M2 killed.                                                                        |
| Entry name validation: only `scene.json` and `assets/<64 hex>`, no abs/.., no backslashes, no duplicates | `native.test.ts` invalid name+duplicate; hostile probes  | Yes. M3 killed.                                                                        |
| Limits enforced; zip bomb stops early                                                                    | `native.test.ts` limits+forged high-ratio; hostile probe | Yes. M4 killed.                                                                        |
| Tampered/missing/wrong-media/unreferenced assets rejected; no partial scene                              | `native.test.ts`; hostile probes                         | Yes. Result-shape assertions ensure no `value`.                                        |
| Unknown major version `INCOMPATIBLE_VERSION`; malformed `VALIDATION`                                     | `native.test.ts`; hostile probes                         | Yes. M5 killed.                                                                        |
| Hard rule 11/P-05 unknown fields preserved                                                               | A-01 tests/probe deep equality/canonicalJson             | Yes.                                                                                   |

## Mutants

Run earlier in temp copy `/tmp/task21-export-verify` (outside repo, symlinked node_modules), `npx vitest run packages/export/src/native.test.ts`.

| Mutant | Change                                       | Result     |
| ------ | -------------------------------------------- | ---------- |
| M1     | Dropped unknown scene field on read          | **Killed** |
| M2     | Non-deterministic zip mtime/options          | **Killed** |
| M3     | Relaxed entry-name allowlist                 | **Killed** |
| M4     | Removed decompressed-total limit enforcement | **Killed** |
| M5     | Mapped unknown major version to `VALIDATION` | **Killed** |

## Defects

No defects found.

## Rule violations

- Reviewed changes confined to `packages/export` (`native*.ts`, tests, index export, `package.json` fflate dep). I changed nothing.
- Pure bytes/fflate; no DOM/Node APIs in non-test native code. No module-level mutable state. No array-index identity. No Konva/Yjs.
- Probes/mutants run in `/tmp`; no symlinks created in repo.

## [draft] / assumptions checked

- ZIP profile (ZIP32, stored/DEFLATE, optional data descriptors, fixed DOS timestamp, no ZIP64/split/encryption) — narrow and consistent with tests/code.
- JSON unknown fields preserved; determinism caveat for same input/property insertion order — consistent.
- Media type by PNG/JPEG/WebP signatures; unreferenced assets rejected — consistent.
- `NativeFileLimits` mapped numeric type — consistent.

## Not checked

- Browser A-01/D-02 flows, staged publication, cross-profile reimport.
- Image decode fidelity/dimensions beyond signature/metadata checks.
- Max-size performance beyond targeted zip-bomb/limit tests.
- Full repo `npm run check`; only scoped export done-check and temp probes.
