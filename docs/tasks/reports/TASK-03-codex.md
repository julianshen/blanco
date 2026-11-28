# TASK-03 implementation report — Codex

## Files

- `packages/model/src/sha256.ts`
- `packages/model/src/sha256.test.ts`
- `packages/model/src/utf8.ts`
- `packages/model/src/digest.ts`
- `packages/model/src/digest.test.ts`
- `packages/model/src/apply.ts`
- `packages/model/src/apply-shape.ts`
- `packages/model/src/apply.test.ts`
- `packages/model/src/index.ts`
- `docs/tasks/reports/TASK-03-codex.md`

No protected declarations, schemas, dependencies, package configuration or geometry files were edited. No staging or commit commands were run.

## Exports

- `sha256Hex(bytes)`: synchronous FIPS 180-4 SHA-256 of the supplied Uint8Array view, returning lowercase hexadecimal. Does not mutate the bytes; schedules and working state are per invocation. The round constants are frozen.
- `sha256Utf8(text)`: synchronous SHA-256 using the shared UTF-8 encoder. Lone surrogate code units become U+FFFD; valid pairs remain their Unicode scalar value.
- `canonicalDigestSync(scene)`: hashes canonical JSON synchronously using the pure implementation. The existing injected asynchronous `canonicalDigest` remains available and uses the same UTF-8 encoder.
- `ApplyEnv`: the requested structural environment, with tombstone lookup, asset metadata lookup, optional text engine, operation limit and requestId.
- `Applied`: the resulting scene, first-touch unique affected ids, reverse operations and ids requiring tombstones.
- `applyOps(scene, ops, env)`: ordered atomic structural application with R-24 problem codes. It implements node addition, placement, removal, locks and asset references; edge upsert/removal; asset attachment; object-only field paths; conditional text replacement and injected text edits. It rejects unexpanded domain/history operations. It does not mutate the input scene and does not implement authorization, port validation, field classes or domain rules.
- Internal module exports, not re-exported by the package: `encodeUtf8` in `utf8.ts`; `record`, `validOperation` and `operationId` in `apply-shape.ts`.

Ordinary inverses restore prior placement, assets, properties, text and records in reverse application order. A draft reconstruction fallback handles values the existing wire cannot directly unset; details and limits follow below. Asset attachment deliberately has no inverse, as the brief requires.

## Commands

Tests were written first. The SHA suite initially failed because `sha256.ts` did not exist, and the new synchronous digest test failed because `canonicalDigestSync` was absent. The apply suite initially failed because `apply.ts` did not exist. An additional exact-inverse regression exposed the absent-property issue before the fallback was implemented.

Final scoped done-check:

```text
$ npx vitest run packages/model
Test Files  7 passed (7)
     Tests  53 passed (53)
  Duration  538ms
exit 0

$ npm run typecheck -w @blanco/model
> @blanco/model@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json
exit 0

$ npx eslint packages/model --max-warnings 0
(no diagnostics)
exit 0

$ npx prettier --check packages/model
Checking formatting...
All matched files use Prettier code style!
exit 0
```

Prettier writes named only the files written for this task under `packages/model/src/`.

Independent hash check, run through `node --input-type=module`: the already installed TypeScript compiler transpiled the new SHA/UTF-8 modules in memory, and data-URL modules were compared against `node:crypto`. No generated files or dependency changes were needed.

```text
513 binary lengths (0–512) and five Unicode/surrogate strings match node:crypto.
exit 0
```

This includes padding transitions at 55/56/63/64 bytes and subsequent block boundaries. Repository tests independently pin the empty, abc, 448-bit and million-a FIPS vectors, the existing canonical scene digest, replacement encoding of lone surrogates, and byte-view boundaries.

The apply suite includes:

- Exact codes for every R-24 row, requestId, nonretryability and failing-object attribution.
- Missing-during-call versus external-tombstone behavior, including tombstoned parent/endpoint references.
- Third-operation failure with no partial returned scene or input mutation.
- Locked-node mutations and the allowed lock/child/edge exceptions.
- Parent cycles, bound-edge/child deletion prerequisites, edge text initialization and preservation.
- Known asset references, metadata lookup, attachment idempotence and the no-inverse attachment exception.
- Object-only property paths, missing intermediate creation, absent-unset no-op behavior and inert `__proto__` keys.
- Conditional text hashes, node-part and edge addresses, absent engine and injected rejection.
- 100/101-operation boundaries and an explicit raised limit.
- Exact restoration of absent lock/text properties on a connected node with a locked descendant.
- **500 deterministic valid transactions**, with explicit coverage assertions for every length 1–10 and all ten included operation kinds. They include additions/removals, edge upserts, placement, fields, asset references, locks and text.replaceIf; they exclude asset.attach and text.edit as instructed. Each transaction's inverse restores identical canonical JSON, and unknown plugin payloads remain intact.

## Guesses

- **Exact inverse fallback — `[draft]`:** the wire has no operation that unsets a text key or removes the optional locked property. For a node needing either restoration, the inverse removes its bound edges, unlocks/removes the affected subtree from leaves upward, then re-adds the original full nodes parent-first and the original edges. An absent edge text key uses edge.remove followed by edge.put of the original edge. This uses only existing operation types and does not change protected declarations. A direct restore/unset operation approved by the coordinator could replace this fallback. Clarification was requested; no ruling had arrived at report time, so this remains a documented implementation choice, not an accepted contract revision.
- **Inverse operation budget — `[draft]`:** a reconstruction inverse can exceed the original transaction's operation count or the default 100-op limit. Its atomic replay requires the caller to supply a sufficiently large explicit maxOps. It must not be split silently. This needs a caller-level inverse/rollback contract; it is not authorization to bypass a public transaction limit.
- **Net removals — `[draft]`:** removed contains first-removal-ordered ids that remain absent at the end. A remove/re-add within an inverse must not ask the caller to tombstone a live id. A coordinator ruling should make this explicit if a different event-level removal list is desired.
- **Malformed shapes — `[draft]`:** the structural guard validates the operation fields it consumes, finite positive poses, order syntax, JSON property values, text addresses and object-only paths. Unknown plugin type names and property keys are not interpreted. Extra operation fields are not treated as a domain schema. Schema/role/domain validation remains the surrounding pipeline's job.
- **Errors and empty input — `[draft]`:** an empty batch succeeds as a no-op; a negative/noninteger operation limit is VALIDATION. TOO_LARGE attributes the error to the first operation over the limit when an object id is available. Unexpanded operations without a target have no affected list. Injected failures retain their code/message but use the apply call's requestId/target and are nonretryable at this structural boundary.
- **Callback purity:** textEngine must be a pure or independently staged transformation. This function cannot roll back external engine state or arbitrary side effects performed by an injected callback. The same applies to side effects in environment lookups. This is stated in the applyOps doc comment.

## Contract problems

1. **Wire inverses cannot directly restore absence.** `node.lock` only writes a boolean; `text.replaceIf` only writes a string. Replacing absence with false/empty text changes canonical JSON. The regression demonstrated this on a node with children and a bound edge, so simply removing/re-adding that node alone was invalid. The implemented reconstruction fallback preserves exact state, but is more expensive and should be reviewed as a draft choice.
2. **Inverse size is not bounded by forward size.** Even without reconstruction, undoing a locked node addition needs unlock plus remove. The existing ApplyEnv limit supports larger atomic batches, but the brief does not define an automatic inverse allowance. The implementation does not silently raise the limit. Large reconstruction inverses may therefore require an explicit caller override.
3. **Structural inverse is not conditional personal undo.** Reconstructing saved records can overwrite later edits if misused. Rules/history must select eligible scope before calling structural apply, as R-24/R-19 require. Likewise, tombstones supplied for a later committed epoch can prohibit restoration; the property test establishes immediate structural rollback, not cross-epoch resurrection.
4. **asset.attach has no wire inverse.** The implementation retains the attached asset after replaying other inverses, exactly as the task's explicit exception specifies. Asset garbage collection is outside this task.

No protected declaration was changed to conceal or resolve these issues.

## Not verified

- No shared-server behavior, transaction-id deduplication, commit/ACK pipeline, authorization, port validity, plugin field classes, endpoint disposition expansion or final domain-rule validation was implemented. Those belong to the surrounding rules/session layers.
- No real Yjs/OT engine was integrated. Text injection tests cover visible text and Result propagation, not causal state or selective engine undo.
- The 500 seeded inverse tests cover the required operation set and lengths, not every possible scene. Oversized reconstruction rollback needs a deliberate caller maxOps override and was not claimed to succeed under the default limit for arbitrarily large scenes.
- Input immutability tests use deep JSON snapshots of JSON scene fixtures. Returned scenes use structural sharing; this is not a deep-freezing API or protection against callers mutating shared objects after the call.
- Hash checks are conformance tests and an independent Node comparison, not a formal cryptographic audit. Very large allocation limits were not exercised.
- Geometry and root-wide checks were deliberately untouched. All done-checks are scoped to model.

## Fixes

Implemented all five items in the coordinator's TASK-03 review ruling and the R-24 absence/default and inverse-size bullets. This section supersedes the reconstruction fallback and unbounded inverse-budget discussion above; net removals are now accepted rather than a guess.

- **Files changed:** `packages/model/src/apply.ts`, `packages/model/src/apply.test.ts`, and this report only.
- **Touched defaults:** `node.lock(false)` removes the optional property. Both text operations remove their addressed key when the resulting text is empty. Explicit imported false/empty values remain intact until their own field is touched; other text keys and plugin properties remain intact.
- **Direct inverses:** removed the subtree/edge reconstruction fallback. Lock and text operations each return one direct inverse. A locked node addition still requires unlock plus removal; all inverses are bounded by twice the forward operation count. The public doc comment states the equivalence and caller replay limit. No exports or protected declarations changed.
- **Inverse property:** the 500 seeded transactions compare canonical JSON after test-local normalization of false locks and empty node/edge text values. Canonical serialization itself is unchanged. Every generated transaction asserts the two-times size bound and replays with `maxOps: 20`, twice its forward limit of 10. Generated text replacements now also include empty results.
- **Regression coverage:** connected-node inverses have exactly one operation and affect only the target; imported defaults survive unrelated node and edge updates; empty results from both text operations remove node, part and edge keys while retaining unrelated empty keys. A full-limit transaction of 100 locked additions generates exactly 200 inverse operations and replays atomically with `maxOps: 200`. Remove/re-add sequences report only net removals.
- **Test-first evidence:** before the implementation fix, the focused apply suite failed three regressions: unlock retained false, a connected-node inverse contained eight operations instead of one, and empty text retained its key. After the fix all pass.

Scoped done-check results:

```text
npx vitest run packages/model
Test Files  7 passed (7)
Tests       56 passed (56)

npm run typecheck -w @blanco/model
> tsc --noEmit -p tsconfig.json
(exit 0)

npx eslint packages/model --max-warnings 0
(no output; exit 0)

npx prettier --check packages/model
Checking formatting...
All matched files use Prettier code style!
```

No remaining contract question for these five items. Structural inverse replay still does not establish conditional personal undo, cross-epoch restoration, or real Yjs/OT engine undo. The asset.attach no-inverse exception remains as specified. No geometry files or root-wide checks were touched.

## Follow-up

- **Change (`packages/model/src/apply.ts`):** Updated the `catch (error)` block in `applyOps` to re-throw any error that is not an instance of `Failure` (`if (!(error instanceof Failure)) throw error;`) instead of converting unexpected errors into `VALIDATION` problems. Verified that all malformed-input paths in `apply.ts` already go through `validOperation` or `fail(...)` (`Failure`).
- **Test (`packages/model/src/apply.test.ts`):** Added `"R-24: unexpected errors thrown by injected callbacks propagate instead of becoming VALIDATION"` covering plain `Error` throws from both `textEngine` and `assetInfo`.
- **Done-check:** `npx vitest run packages/model` (`7 passed`, `57 passed`), `npm run typecheck -w @blanco/model` (exit 0), `npx eslint packages/model --max-warnings 0` (exit 0), `npx prettier --check packages/model` (exit 0).
