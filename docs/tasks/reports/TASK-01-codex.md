# TASK-01 implementation report — Codex

## Files

- `packages/model/src/order.ts`
- `packages/model/src/order.test.ts`
- `packages/model/src/text-key.ts`
- `packages/model/src/text-key.test.ts`
- `packages/model/src/indexes.ts`
- `packages/model/src/indexes.test.ts`
- `packages/model/src/validate.ts`
- `packages/model/src/validate.test.ts`
- `packages/model/src/digest.ts`
- `packages/model/src/digest.test.ts`
- `packages/model/src/test-fixtures.ts`
- `packages/model/src/index.ts` — added exports only.
- `docs/tasks/reports/TASK-01-codex.md`

No protected declarations, dependencies, configuration, schemas or geometry files were edited. No staging or commit commands were run. Formatting writes were limited to the new model files and its export entry point.

## Exports

- `compareOrder`: bytewise key ordering with stable-id tie-break, including raw strings outside the key alphabet.
- `isOrderKey`: R-11 alphabet, nonempty key and nonzero final digit; rejects line terminators as well as uppercase and non-ASCII characters.
- `keyBetween`: shortest valid key for ordered bounds, with null boundaries, explicit empty/reversed-gap results and initial `h`.
- `KeyBetweenResult`: discriminated success, `invalid-bound`, or `no-gap` result.
- `textKey`: node, node-part and edge field encoding; invalid segments throw `RangeError`.
- `parseTextKey`: inverse encoding with explicit owner kind; rejects unsupported edge-part keys.
- `SceneIndexes`: read-only maps for node ids, edge ids, parent children, bound-target edges and asset-reference nodes.
- `indexScene`: detached, recursively frozen snapshot with map wrappers exposing no mutators; sorted children, deduplicated target/asset memberships, and no mutation or freezing of caller objects.
- `SceneIssue`: `{ defect, id, detail }` semantic diagnostic.
- `validateScene`: accumulates duplicate ids, missing references, parent cycles, invalid numeric placement and endpoint data. Uses iterative cycle traversal and reports only cycle members, once each. Unknown plugin types/props remain valid; port definitions are left to rules.
- `canonicalJson`: sorts scene collections by id and every object's keys by UTF-16 code unit, preserves semantic array order, uses JSON number/string spelling, omits undefined object properties, and rejects nonfinite serialized numbers.
- `canonicalDigest`: encodes canonical JSON as UTF-8 without Node or DOM APIs and calls the injected asynchronous SHA-256 implementation.
- Test-only helpers `node`, `edge`, `asset`, `scene` in `test-fixtures.ts` supply local fixture data and are not exported from the package entry point.

## Commands

Tests were written first. The initial `npx vitest run packages/model` failed all five suites because the implementation modules did not exist. After implementation, the final scoped checks were:

```text
$ npx vitest run packages/model
Test Files  5 passed (5)
     Tests  29 passed (29)
  Duration  136ms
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

Formatting was applied with `npx prettier --write` naming only the twelve model implementation, test, helper and entry-point files listed above. The four protected declaration files were not formatted or changed.

A separate `node --input-type=module` in-memory check transpiled `digest.ts` with the already installed TypeScript package, imported the resulting module through a data URL, and supplied `node:crypto.createHash("sha256")`. No generated file was written. It verified the fixed-scene hash and compared five Unicode boundary samples against Node's own UTF-8 encoding:

```text
Pinned SHA-256 and five UTF-8 boundary samples passed with node:crypto.
2bbd1b0f3097bdfd6cf11f4711ea0f9a8f54925df7376098a0dc4bbaa5f92b0d
exit 0
```

The pinned scene is `{format:"blanco",version:1,id:"b",title:"",nodes:[],edges:[],assets:[]}`. Tests also cover 2,000 seeded random insertions and a 20,000-node parent chain.

## Guesses

- **R-11 midpoint interpretation:** `[draft]` takes the midpoint of the admissible fixed-length ranks, rounding down. Therefore `(a,b)` gives `ai`, `(h,null)` gives `q`, `(null,1)` gives `0i`, and `(a,a1)` gives `a0i`. `(null,null)` is the explicit special case `h`. A midpoint landing on a forbidden trailing zero uses the lower valid neighbor when available. The prose does not precisely define whether the midpoint includes inadmissible boundary digits; a coordinator ruling or authoritative key-generation examples would settle this. An asynchronous clarification was requested; no answer had arrived when this report was written.
- **Key result shape:** `[draft]` distinguishes invalid bounds from equal/reversed bounds. Generation has no length cap; the authority must use R-11's rebalance threshold rather than claiming that a mathematically valid long key does not exist.
- **Text-key rejection:** `[draft]` uses `RangeError`, with owner kind `node | edge` supplied to parsing. Owner ids are preserved rather than subjected to field-segment restrictions. The SDK's eventual error-handling convention would settle this API choice.
- **Index shape and ordering:** `[draft]` uses `ReadonlyMap`, null for root membership, arrays of immutable objects for memberships, and scene order for non-child membership lists. The function expects unique object ids; callers can run validation first. Duplicate-node/edge indexing otherwise follows Map's final-value behavior, while child order uses `compareOrder`. A consumer API contract would settle alternative shapes or invalid-input handling.
- **Semantic diagnostics:** `[draft]` treats node/edge ids as one namespace, reports one duplicate issue per repeated id, and attributes missing-reference issues to the referring object. Duplicate-node cycle analysis follows the first occurrence. Nonpositive dimensions use `nonfinite-coordinate`, the available defect category specified by the brief. A final semantic-validation contract would settle diagnostic granularity and naming.
- **Canonical root:** `[draft]` serializes only declared Scene fields, including optional plugins, excluding accidental session-only root data while retaining all nested portable plugin properties. Undefined object properties are omitted; undefined array entries/holes use JSON's null convention. Non-JSON values and cycles throw `TypeError`. Schema-valid scenes already exclude those extra value kinds; an explicit malformed-input contract would settle them.

## Contract problems

- No protected declaration needed modification.
- R-11's midpoint boundary convention needs the clarification described above; it is isolated in `order.ts` and pinned by explicit examples.
- The existing SceneDefect union has no distinct nonpositive-dimension category. The implementation follows the task's instruction to include it under `nonfinite-coordinate` and explains the distinction in the diagnostic detail.
- The pure package config has `types: []`. Importing `node:crypto` directly in `digest.test.ts` caused TS2591 and downstream lint type errors. As instructed, the config was not changed. That import was removed; Vitest verifies bytes passed to a hash stub and the returned pinned digest, while the separate in-memory Node check verifies the actual cryptographic hash. The repository test therefore does not itself run Node crypto.

## Not verified

- The midpoint interpretation is not an owner ruling. It remains the documented working choice until settled.
- No operation application, server rebalance, wire processing, HTTP, ZIP import, storage, rendering or spatial index was implemented or exercised.
- Semantic validation assumes schema-valid object shapes. It does not validate plugin schemas, shape-defined ports, unknown file versions or malformed non-Scene runtime objects.
- The inserted-order property test samples 2,000 deterministic insertions; it is not a proof over every possible string. There is no benchmark for extremely long keys or deeply nested plugin data.
- SHA-256 correctness was verified using the separate Node check, not a `node:crypto` import inside the TypeScript test suite. Production callers remain responsible for supplying SHA-256 and a valid digest encoding.
- Geometry and the root repository suite were deliberately not run or changed. All reported checks are scoped to the model package.
