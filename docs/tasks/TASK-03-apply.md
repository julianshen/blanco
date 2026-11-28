# TASK-03: structural apply and pure SHA-256 in `packages/model`

Write directory: `packages/model/src/`. No DOM, no Node, no dependencies.

Read: `docs/specs/revisions.md` R-24 (the rules of this task) and R-11; `docs/specs/architecture.md`
"Document model" and "Commands"; `docs/specs/sync-and-server.md` sections on conflicts and
deletion; `packages/model/src/wire.ts` (`Op` and its members, `Problem`) and `scene.ts`; the
existing `order.ts`, `text-key.ts`, `validate.ts`, `digest.ts` in this package.

## 1. `sha256.ts`

`sha256Hex(bytes: Uint8Array): Sha256` and `sha256Utf8(text: string): Sha256`, synchronous,
pure, lowercase hex. Move the UTF-8 encoder out of `digest.ts` into a shared internal module and
reuse it. Add `canonicalDigestSync(scene)` next to `canonicalDigest`; keep `canonicalDigest`.

- FIPS 180-4 vectors: `""`, `"abc"`, the 448-bit `"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"`,
  and one million `"a"`.
- `sha256Utf8` of a string with a lone surrogate: state and test what happens (WHATWG encoders
  write U+FFFD; match that).
- `canonicalDigestSync` of the TASK-01 pinned scene equals the pinned literal in `digest.test.ts`.

## 2. `apply.ts`

```ts
export interface ApplyEnv {
  /** Ids deleted earlier. Default: none. */
  readonly isTombstoned?: (id: Id) => boolean;
  /** Metadata for asset.attach. Absent asset → NOT_FOUND. */
  readonly assetInfo?: (assetId: Id) => SceneAsset | undefined;
  /** Applies a text.edit to the current text. Absent → VALIDATION. */
  readonly textEngine?: (current: string, op: TextEditOp) => Result<string>;
  /** Default LIMITS.opsPerTransaction. The authority raises it for an expanded rebalance (R-11). */
  readonly maxOps?: number;
  /** Used for Problem.requestId. */
  readonly requestId: string;
}
export interface Applied {
  readonly scene: Scene;
  readonly affected: readonly Id[]; // each id once, in first-touch order
  readonly inverse: readonly Op[]; // applying these to `scene` restores the input
  readonly removed: readonly Id[]; // ids that must be tombstoned by the caller
}
export function applyOps(scene: Scene, ops: readonly Op[], env: ApplyEnv): Result<Applied>;
```

Behaviour per operation (codes from R-24):

- Operations apply in order; a later one sees the effect of an earlier one. If any fails the
  whole call fails and nothing is returned but the problem, whose `affected` names the failing
  object. The input scene is never mutated.
- Node and edge ids share one namespace (as in `validate.ts`).
- `node.add`: id free and not tombstoned; parent null or an existing node; node not locked
  check does not apply. The node is stored as given.
- `node.place`: node and parent exist; the new parent is not the node or its descendant;
  sets `parentId`, `order` and, when present, `pose`. `between` is ignored here (the authority's
  key choice is not structural).
- `node.remove`: fails if the node has children or any edge is bound to it. Inverse is a
  `node.add` of the full prior node.
- `node.lock`: allowed on a locked node. Every other operation that changes a locked node
  (place, remove, assets, field set or unset, text) fails with `RULE_VIOLATION`. Adding a child
  to a locked parent is allowed. An edge bound to a locked node is allowed.
- `node.assets`: every id exists in `scene.assets`.
- `edge.put`: upsert. Bound endpoints target existing nodes. `texts` applies only when the edge
  is new. Port validity is not checked here.
- `edge.remove`, `asset.attach` (adds the asset from `assetInfo` if absent; no inverse, and
  say so in the doc comment), `field.set`, `field.unset`: `path` is non-empty; segments address
  object properties only; reaching an array or a primitive on the way is `VALIDATION`.
  `field.set` creates missing intermediate objects. `field.unset` of an absent path is a no-op
  that still counts as affected.
- `text.replaceIf`: current text is `""` when the key is absent. Hash mismatch is `CONFLICT`.
  The key comes from `textKey` in `text-key.ts`.
- `text.edit`: through `env.textEngine`.
- `domain.run`, `history.undo`, `history.redo`: `VALIDATION` ("must be expanded first").

## Invariants and tests

- R-24: every row of the R-24 table has a test producing exactly that code.
- arch p15 C-05: a `node.place` on an id removed earlier in the same call fails with
  `NOT_FOUND`. Across calls, with `isTombstoned` returning true for that id, it fails with
  `DELETED`. A `node.add` reusing a tombstoned id fails with `DELETED`. Test all three.
- Atomicity: a failing third op leaves no trace; the returned problem names it.
- Inverse property: for 500 seeded random valid transactions of 1 to 10 operations over a
  generated scene (excluding `asset.attach` and `text.edit`), `applyOps(applied.scene,
applied.inverse)` succeeds and its `canonicalJson` equals the input's. This is the core test.
- Immutability: the input scene deep-equals a structured clone taken before the call.
- `affected` lists each id once. `removed` lists exactly the removed ids.
- hard rule 11: `props` of unknown types and unknown keys survive every operation untouched.
- `maxOps`: 100 ops pass, 101 fail with `TOO_LARGE`, and `maxOps: 1000` admits 101.

## Review ruling (coordinator)

From `reports/TASK-03-codex.md`, contract problems 1 and 2. R-24 now has two new bullets,
"Absence is the default" and "Inverse size". Apply them:

1. `node.lock` with `locked: false` deletes the property. A text operation whose resulting text is
   `""` deletes the key. Explicit `false` or `""` arriving in input stays until touched.
2. Remove the reconstruction fallback (removing and re-adding subtrees). Every inverse is built
   from the direct opposite operations, at most two per forward operation.
3. The inverse property test compares `canonicalJson` after a test-local normalization that
   drops `locked: false` and `""` text values from both sides. Add a case showing that a node
   imported with `locked: false` keeps it through an unrelated operation.
4. Add a test that the inverse of every generated transaction has at most twice as many
   operations, and replays with `maxOps` of twice the limit.
5. `removed` stays as you defined it (net removals). Accepted.
