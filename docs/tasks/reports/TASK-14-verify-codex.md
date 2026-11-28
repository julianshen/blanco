# TASK-14 verification — Codex

## Verdict

**fail** — four implementation defects and one XML-test defect reproduced. The six existing tests and all scoped gates pass, but they miss scope leakage, canonical connector arrowheads, rotated fallback geometry, and significant matrix-rounding error.

Independent XML parsing confirmed that the tested hostile document text, IDs, type labels and edge labels produce well-formed output. The failure in XML verification is the repository's checker: deliberately invalid generated XML can pass all six tests.

Reviewed the brief, architecture p5/p6 export and fallback requirements, product Data and export, D-02 acceptance, core shape exporters and connector property declarations. Only this report was written in the repository.

## Done-check output

| Command                                       | Independent result                                   |
| --------------------------------------------- | ---------------------------------------------------- |
| `npx vitest run packages/export`              | Exit 0; 1 file, 6 tests passed                       |
| `npm run typecheck -w @blanco/export`         | Exit 0; `tsc --noEmit -p tsconfig.json`              |
| `npx eslint packages/export --max-warnings 0` | Exit 0; no diagnostics                               |
| `npx prettier --check packages/export`        | Exit 0; `All matched files use Prettier code style!` |

Copied export source/tests into `/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task14-verify-b7ton194`. The temporary Vitest configuration resolves Blanco imports to the working checkout. The baseline copied suite also passed 6/6. Implementation bytes matched the working checkout after restoring all mutants.

External probes: **15 tests, 8 failed / 7 passed**. Two scope variants, two arrow variants, and two checker failures consolidate into the five findings below. No repository dependencies were added: independent parsing used Python's standard-library `xml.etree.ElementTree` from temporary tests.

Reproduction command:

```sh
node /Users/julianshen/prj/blanco/node_modules/vitest/vitest.mjs run \
  --root /var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task14-verify-b7ton194 \
  --config /var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task14-verify-b7ton194/vitest.config.mjs \
  src/probes.test.ts
```

Current expected exit: 1. Output: `/tmp/task14-probes.log`. Mutation driver: `/tmp/task14-mutants.py`; per-mutant logs and copied baseline log are in the temporary directory.

## Invariant coverage

| Invariant                                                                 | Existing test                                                                                               | Can it fail / limits                                                                                                                                                                              |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Well-formed XML and union viewBox with 16-unit margin                     | `produces well-formed XML with viewBox including 16-unit margin and edges after nodes`                      | Margin mutation M01 killed. XML checker accepts malformed documents: M08/M09 survive. Independent parser probes pass for the actual tested hostile values.                                        |
| Composed world matrix                                                     | `arch p5: rotated child of a translated parent gets composed matrix`                                        | M02 killed. Despite its title, the fixture rotates the parent, not the child. External parent-and-child rotations with ancestors excluded from selection pass. Large-scale precision probe fails. |
| Section/selection include descendants only; empty scope fails             | `scope: section and selection exports include descendants and nothing else; empty scope returns VALIDATION` | M03 killed. Fixture contains no edges. External unselected edge probes fail for both scopes.                                                                                                      |
| Missing unknown/no-exporter/asset objects listed; placeholder versus omit | `arch p6: unknown type, no-exporter, and core.image listed in missing and drawn or omitted per fallback`    | M04 killed; all three reasons asserted. No rotated local-bounds case: external fallback probe fails.                                                                                              |
| Parent-before-child and sibling order                                     | `paint order follows order keys (parents before children, siblings by compareOrder)`                        | M05 killed. External tie-breaking and input-array permutation probe passes, including stable missing-list ordering.                                                                               |
| Edges after nodes                                                         | First test                                                                                                  | Directly compares the edge and last node positions in the output.                                                                                                                                 |
| Bound port resolved in world space, missing port falls back               | First test creates a bound endpoint but does not assert its path coordinates                                | M12 survives: returning local port coordinates does not change its asserted union viewBox. External rotated-port and missing-port probe passes on the real implementation.                        |
| Arrowheads follow actual edge props                                       | First test uses `{arrow:true}` on `core.edge`                                                               | M11 killed for that fixture, but it is not the core connector contract. Both canonical arrow-property probes fail.                                                                                |
| Escaped label text at midpoint                                            | First test asserts escaped ampersand, but not midpoint                                                      | M06 killed. External hostile edge text passes real XML parsing; midpoint formula inspected.                                                                                                       |
| `<`, `&`, quotes and non-BMP document text                                | `escapes <, &, quotes and preserves non-BMP characters deterministically`                                   | Its fake shape does the node-text escaping itself. External production core-sticky exporter probe also passes, including invalid controls and a lone surrogate.                                   |
| Equal input yields deterministic output                                   | Last test calls twice and compares strings                                                                  | M07 killed. External scene-array permutation/tie ordering also passes. Assumes deterministic shape callbacks.                                                                                     |
| Colours from `@blanco/theme`                                              | **None**                                                                                                    | M10 survives. Inspection and an external parsed-attribute check confirm current exporter-owned colours are theme values.                                                                          |
| No cursor/handle/overlay output; no live canvas dependency                | **No explicit assertion**                                                                                   | API/source inspection: only scene data and shape definitions are consumed; no transient view or canvas input.                                                                                     |

## Mutants

All mutations were applied only to the temporary `svg.ts`, tested against the original six copied tests, then restored. Twelve executed mutants: **8 killed, 4 survived**.

| ID  | Mutation                                                               | Result                                         |
| --- | ---------------------------------------------------------------------- | ---------------------------------------------- |
| M01 | Margin 16 → 0                                                          | **Killed**, viewBox test                       |
| M02 | Compose only the node pose, dropping ancestor poses                    | **Killed**, matrix test                        |
| M03 | Stop adding descendants to the scope traversal                         | **Killed**, scope test                         |
| M04 | Disable the omit branch                                                | **Killed**, fallback test                      |
| M05 | Reverse sibling sort order                                             | **Killed**, paint-order and missing-list tests |
| M06 | Leave ampersands unescaped in exporter-owned values                    | **Killed**, first XML/edge-label test          |
| M07 | Append a random value to returned SVG                                  | **Killed**, determinism test                   |
| M08 | Add duplicate `data-bad` attributes to every root SVG element          | **Survived**, 6/6 passed                       |
| M09 | Add `data-bad="&#0;"` to every root SVG element                        | **Survived**, 6/6 passed                       |
| M10 | Replace `colorValue("border.strong")` with literal `"#123456"`         | **Survived**, 6/6 passed                       |
| M11 | Disable arrowheads entirely                                            | **Killed**, first test                         |
| M12 | Return a port's local position instead of applying the world transform | **Survived**, 6/6 passed                       |

M08/M09 are malformed XML, independently rejected by Python's XML parser. M10/M12 expose coverage gaps; the current colour and port implementations passed separate probes.

## Defects

### RV14-01 — P1: section and selection export include unrequested edges and their text

**Location:** `svg.ts:108–119`, `svg.ts:140–144`.

**Requirement:** TASK-14 defines scope as the section/selected IDs and their descendants, and the verification request explicitly says descendants only.

**Minimal reproduction:** scene with a section, its child, and an unselected edge `e`. Bind one endpoint to the child; put the other endpoint at world `(10000,10000)`; label the edge `outside-edge`. Export either:

```ts
{ kind: "section", id: "section" }
{ kind: "selection", ids: ["section"] }
```

**Observed in both independent tests:** the output includes `<g data-id="e">`, the `outside-edge` label, and a path to `(10000,10000)`. Its viewBox expands to `-16 -16 10032 10032`. The edge is neither explicitly selected nor a node descendant.

**Cause:** `edgeInScope` automatically includes an edge when all bound endpoints belong to included nodes; a fixed-point endpoint automatically satisfies the predicate regardless of its position. This also adds unselected internally bound relationships.

**Suggested fix:** apply the declared scope exactly. Selection can include edges by explicit ID; ancestry expands node IDs only. Do not infer edge ownership from incident nodes without a coordinator-approved scope rule. Add tests for fixed-point, internal-bound and external-bound edges, and verify both output IDs and viewBox.

### RV14-02 — P2: the canonical core connector arrow properties are ignored

**Location:** `svg.ts:247–266`; compare `packages/rules/src/core/rules.ts:55–64`.

**Requirement:** TASK-14 requires arrowhead markers when edge props request them. Core rules define `startArrow` and `endArrow` as `"none" | "arrow"`.

**Reproduction:** export a board containing one `core.connector` with point endpoints and either:

```ts
props: {
  startArrow: "arrow";
}
props: {
  endArrow: "arrow";
}
```

**Observed:** neither marker attribute nor marker definition is emitted. `startArrow` is never inspected; `endArrow` is checked against boolean `true`, not the accepted string. The existing test's `core.edge` with `{arrow:true}` is not a valid fixture for the built-in connector rules.

**Suggested fix:** consume the actual connector properties, independently emitting `marker-start` and `marker-end` for `"arrow"`. Cover start only, end only, both, and `"none"`; use a `core.connector` fixture accepted by core rules.

### RV14-03 — P2: rotated local fallback bounds are drawn unrotated and clipped

**Location:** `svg.ts:238–244`, and the `nodeWorldBounds`/placeholder calls in `exportSvg`.

**Requirement:** fallback is a dashed bounds rectangle; the viewBox encloses world bounds. `ShapeGeometry.bounds` returns a local **Pose**, including rotation.

**Reproduction:** identity node transform; registered shape without `exportSvg`; shape bounds:

```ts
{ x: 0, y: 0, w: 100, h: 20, r: Math.PI / 2 }
```

Export with `fallback: "placeholder"`.

**Observed:** viewBox correctly reflects rotated bounds: x begins at 24, width 52 (visible x interval 24–76 after margin). But the placeholder is `<rect x="0" ... width="100" ...>` with no local rotation. Its left/right portions fall outside that viewBox. The placeholder and the reported geometry disagree.

**Cause:** bounds computation uses `poseCorners(local)` and therefore `local.r`; `renderPlaceholder` uses only x/y/w/h.

**Suggested fix:** apply the local bounds pose when drawing the placeholder, in addition to the node's world transform, or draw an appropriate bounds polygon. Ensure its label follows the intended fallback geometry. Test nonzero local bounds rotation plus a rotated parent.

### RV14-04 — P2: fixed six-decimal matrix serialization introduces large geometry errors

**Location:** `svg.ts:68–70` and both world-matrix serializations.

**Requirement:** arch p5 composed transforms; TASK-14 wraps each node with its world matrix. No six-decimal loss tolerance is specified.

**Reproduction:** one valid node:

```ts
pose: { x: 0, y: 0, w: 1e9, h: 10, r: 1e-7 }
```

All coordinates are within the geometry package's stated numeric domain. Inspect the emitted matrix and apply it to local corner `(w,0)`.

**Observed:** matrix coefficient `sin(r) ≈ 1e-7` is rounded to zero. The exported corner's Y differs from its world-space Y by approximately **100 world units**. Bounds are computed before this rounding, so drawing and viewBox use different geometry.

**Suggested fix:** serialize finite matrix entries with enough precision to preserve world geometry, preferably JavaScript's round-trippable numeric representation. Restrict cosmetic negative-zero normalization so it cannot erase significant coefficients. Add a large-dimension/small-angle regression and compare transformed corners rather than only matrix entries near 0/1.

### RV14-05 — P2: the “strict XML” test helper accepts invalid XML

**Location:** `svg.test.ts:15–74`.

**Requirement:** TASK-14 explicitly requires testing well-formed XML with a small checker and no new dependency.

**Minimal checker reproductions, all accepted without throwing:**

```text
<svg a="1" a="2"></svg>
<svg a="&#0;"/>
<svg><text>[literal U+0000]</text></svg>
```

The first has duplicate attributes; the other two contain an XML-forbidden character. Python's parser rejects them respectively with `duplicate attribute`, `reference to invalid character number`, and `not well-formed (invalid token)`.

More importantly, mutants M08/M09 insert the first two faults into the actual export result and **all six tests still pass**. The helper's comment claims surrogate validation, but it does not inspect character validity or numeric-reference code points.

**Suggested fix:** make the dependency-free checker reject invalid XML character ranges/references, duplicate attributes and malformed attribute names, and enforce the document structure it claims to validate. Add negative checker fixtures as well as hostile production-output fixtures. Keep an independent parser check in verification where available. This is a testing defect, not a claim that the unmodified exporter emits invalid XML for the hostile inputs that passed the external parser.

## Rule violations

- Verification changed only `docs/tasks/reports/TASK-14-verify-codex.md`. Copies, probes, mutations and parser calls were outside the repository. The temporary dependency symlink is outside the repository; no repository symlink was created.
- Visible implementation files are confined to `packages/export/src/`. No change to its dependency manifest or existing protected declaration was found. Shared-worktree status alone cannot attribute unrelated concurrent work.
- Production source uses the allowed model, geometry, editor types and theme imports. No DOM, Node, Konva or Yjs import, module-level mutable state, or array index used as object identity was found. Per-call maps/sets and local traversal indices are appropriate.
- Current exporter-owned fill/stroke colours are obtained from `colorValue`; the external parsed-colour check passed. Arbitrary shape-exporter markup is supplied by the plugin and is not rewritten by this package.
- Draft/assumption audit: the 16-unit margin is explicitly authorized. The report's extra “edges in scope” policy is not authorized by descendants-only scope (RV14-01). Arrow aliases/booleans substitute for the existing core contract (RV14-02). Six-decimal rounding is an undocumented fidelity policy (RV14-04). The report contains no separate Guesses section.
- Filtering XML-forbidden controls/surrogates rather than emitting them produced well-formed XML in the tested cases; this policy necessarily drops those non-XML characters. Non-BMP valid text survived.

## Not checked

- Browser SVG rasterization, screenshot fidelity, font metrics, PNG, native-file export/import, or the full browser D-02 workflow. This is a pure-string exporter verification.
- Malicious or malformed plugin-generated SVG fragments. The exporter inserts the plugin fragment verbatim; production core text escaping was independently exercised. The supplied plugin-exporter contract is assumed for other plugins.
- Exhaustive deep-tree/performance limits, invalid cyclic scenes or non-finite model inputs; document input validation belongs upstream. The large-shape precision finding uses finite valid input.
- Exact visual text extents, marker clipping or multiline typography. The label midpoint formula was inspected, and hostile labels were parsed.
- No fixes were made. Preserve the passing real-parser hostile-value checks, nested world/port transforms, deterministic ordering and missing-list behavior while addressing the findings.
