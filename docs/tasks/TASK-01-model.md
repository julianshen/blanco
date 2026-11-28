# TASK-01: `packages/model` pure functions

Write directory: `packages/model/src/`. Package: `@blanco/model`. No DOM, no dependencies.

Read: `docs/specs/architecture.md` sections "Document model", "Versioning", "Canonical digest";
`docs/specs/revisions.md` R-11; `packages/model/src/scene.ts`;
`contracts-draft/examples/scene.json` (read it for realistic values and copy what you need into
the tests; do not import across packages).

Not in this task: applying operations to a scene, wire frames, HTTP, ZIP import, spatial index.

## 1. Order keys (`order.ts`), R-11

Exports: `compareOrder(a, b)` over `{ order, id }`, `isOrderKey(s)`, `keyBetween(lo, hi)` where
either bound may be `null`, returning `Result<OrderKey>`-like success or a value that says no key
exists (choose the shape; tag it `[draft]`).

Invariants:

- R-11: a valid key is non-empty, uses only `0-9a-z`, and does not end in `0`.
- R-11: `keyBetween(null, null)` is `h`.
- R-11: for valid `lo < hi`, the result `k` satisfies `lo < k < hi` bytewise and is a valid key.
- R-11: the result is the shortest such key; among equally short ones, the one whose last digit
  is nearest the midpoint of the gap, rounding down. Test with hand-computed cases, including
  `keyBetween("a", "b")`, `keyBetween("h", null)`, `keyBetween(null, "1")` and
  `keyBetween("a", "a1")`.
- R-11: `keyBetween(k, k)` reports that no key exists. So does `lo > hi`.
- arch p5: comparison is bytewise, never locale-aware (`"Z"` is not a valid key, but compare
  `"a"` with `"B"`-like raw strings through the comparator to prove no `localeCompare`), and
  equal keys order by `id`.
- Property test without a library: 2,000 seeded random insertions between random neighbours keep
  the list strictly sorted and every key valid. Use a small seeded generator in the test file.

## 2. Text keys (`text-key.ts`)

Exports: `textKey(address)` and `parseTextKey(ownerId, key, owner)` or an equivalent pair.

- scene.ts `TextKey`: node field maps to `field`, part field to `partId/field`, edge field to
  `field`.
- A segment containing `/` or an empty segment is rejected, not escaped.
- Round trip: `parse(textKey(a))` equals `a` for all three address forms.

## 3. Indexes (`indexes.ts`), arch p5 "Indexes"

Export `indexScene(scene)` returning an immutable value with: node by id, edge by id, children
of a parent (root is `null`) already sorted by `compareOrder`, edges by bound target node id,
and nodes by referenced asset id. No spatial index.

- arch p5: children come back in order-key order with id tie-break.
- An edge with two endpoints bound to one node appears once for that node.
- hard rule 5: nothing in the result is addressed by array position.
- The function does not mutate or freeze its input and returns equal content for equal input.

## 4. Semantic validation (`validate.ts`), arch p5 "Validation after schema"

Export `validateScene(scene)` returning a list of `{ defect: SceneDefect, id, detail }`
(shape is `[draft]`). Empty list means valid. It never throws on schema-valid input.

- duplicate-id: two nodes, two edges, or a node and an edge sharing an id (ids are one
  namespace; tag `[draft]` if the spec does not say so and list it under Guesses).
- unknown-reference: `parentId`, a bound endpoint's target, or an `assetIds` entry that does not
  resolve.
- parent-cycle: a node that is its own ancestor, including a self-parent. Terminates on any
  input; each node in the cycle is reported once.
- nonfinite-coordinate: `NaN` or `±Infinity` in a pose, a point endpoint or a fallback point.
  Also `w <= 0` or `h <= 0` (arch p5 "w and h are positive").
- invalid-port is **not** checked here: ports are defined by shapes in `@blanco/rules`. Say so in
  the doc comment.
- hard rule 11: a node of an unknown `type` with arbitrary `props` produces no defect.
- All defects are reported, not only the first.

## 5. Canonical JSON and digest (`digest.ts`), arch p24

Exports: `canonicalJson(scene): string` (synchronous) and
`canonicalDigest(scene, sha256)` where `sha256: (utf8: Uint8Array) => Promise<Sha256>` is
supplied by the caller. Injecting the hash keeps this package free of DOM and Node types.

- arch p24 step 2: nodes, edges and assets are sorted by ASCII id whatever the input order.
- step 3: object keys are sorted by UTF-16 code unit at every depth. Test with keys `"a"`,
  `"B"`, `"é"`, `"\u{1F600}"` and `"￿"` (the last two order differently by code unit than by
  code point).
- step 4: numbers serialize as `JSON.stringify` does (`-0` → `0`, `1e21`, `0.1`).
- step 5: arrays inside `props` keep their order.
- Two scenes that differ only in key order or collection order have the same canonical JSON.
  A change to any `props` value changes it.
- `undefined` properties are omitted. Non-finite numbers are rejected rather than written as
  `null`.
- The digest of a fixed small scene is pinned as a literal in the test, computed with
  `node:crypto` inside the test via the injected function. If you cannot import `node:crypto`
  in the test under this package's tsconfig, report it instead of changing the tsconfig.
