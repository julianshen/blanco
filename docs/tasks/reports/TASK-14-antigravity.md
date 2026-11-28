# TASK-14 Report (Antigravity)

## Summary

Implemented pure, deterministic SVG export in `packages/export/src/` (`exportSvg`, `SvgExportRequest`, `SvgExport`).

## Changes

- **`packages/export/src/svg.ts`**:
  - Implemented `exportSvg(request: SvgExportRequest): Result<SvgExport>`.
  - Resolves `board`, `section` (target + descendants + edges in scope), and `selection` (ids + descendants + edges in scope) scopes; returns `VALIDATION` on empty scope.
  - Composes world transforms through parent chains (`worldTransformOf`), orders nodes parents-before-children with siblings sorted by `compareOrder`, and wraps each node in `<g data-id="..." transform="matrix(a b c d e f)">`.
  - Renders edges after nodes in `compareOrder` order between resolved endpoint positions (port in world space or fallback), with `<marker id="blanco-arrow">` when `props` specify an arrowhead (`arrow`, `arrowhead`, `endArrow`, `markerEnd`) and escaped centred label text.
  - Reports nodes with `core.image` (`"asset"`), unknown types (`"unknown-type"`), or missing `exportSvg` (`"no-exporter"`) in `missing`, drawing dashed bounds placeholders with the type name using `@blanco/theme` (`colorValue`) when `fallback === "placeholder"` or omitting them when `fallback === "omit"`.
  - Computes `viewBox` as the union of in-scope world bounds with a 16-unit margin (`VIEWBOX_MARGIN = 16`), strips disallowed XML control/surrogate characters, and escapes attributes and text while preserving non-BMP characters.
- **`packages/export/src/index.ts`**: Re-exported `./svg`.
- **`packages/export/src/svg.test.ts`**: Added 6 tests with a strict XML well-formedness validator covering `viewBox` + margin, rotated/translated parent-child composed matrix (`arch p5`), `section`/`selection`/empty scope (`VALIDATION`), `missing` + `placeholder`/`omit` (`arch p6`), paint order, and XML escaping + non-BMP determinism.

## Scoped Done-Check

- `npx vitest run packages/export/src`: 1 file passed, 6 tests passed (`svg.test.ts`: 6)
- `npm run typecheck -w @blanco/export`: passed
- `npx eslint packages/export/src --max-warnings 0`: passed
- `npx prettier --check packages/export/src`: passed

## Fixes

Addressed `RV14-01` through `RV14-05` from `docs/tasks/reports/TASK-14-verify-codex.md` per "Review ruling (after verification)" in `docs/tasks/TASK-14-svg-export.md`:

- **RV14-01 (`packages/export/src/svg.ts`, `packages/export/src/svg.test.ts`):** Confirmed `edgeInScope` includes an edge in `section` or `selection` scope only when explicitly selected or when it has at least one bound endpoint and all bound endpoints target in-scope nodes (edges with two point endpoints appear only in `board` scope or when selected). Added regression test `RV14-01: section/selection edge scope includes bound-in-scope or explicitly selected edges only`.
- **RV14-02 (`packages/export/src/svg.ts` `renderEdge`):** Updated arrowhead rendering to read `edge.props["startArrow"] === "arrow"` and `edge.props["endArrow"] === "arrow"` as defined by `packages/rules/src/core`, emitting `marker-start="url(#blanco-arrow)"` and `marker-end="url(#blanco-arrow)"` independently.
  - Regression test: `RV14-02: core.connector startArrow and endArrow props control marker-start and marker-end`.
- **RV14-03 (`packages/export/src/svg.ts` `renderPlaceholder`):** When local `shape.geometry.bounds(node)` has non-zero rotation (`local.r !== 0`), wrapped the placeholder `<rect>` and `<text>` inside `<g transform="matrix(...)">` using `poseToTransform(local)` so fallback bounds rotate with the local pose.
  - Regression test: `RV14-03: rotated local fallback bounds are drawn rotated inside node transform`.
- **RV14-04 (`packages/export/src/svg.ts` `fmt`):** Replaced 6-decimal rounding (`toFixed(6)`) with shortest round-trip JavaScript numeric serialization (`n === 0 ? "0" : String(n)`), preserving small angles such as `1e-7` on large shapes.
  - Regression test: `RV14-04: matrix serialization uses shortest round-trip numbers without 6-decimal rounding loss`.
- **RV14-05 (`packages/export/src/svg.test.ts` `assertWellFormedXml`):** Strengthened the XML checker to enforce single-root document structure, reject duplicate attribute names, validate attribute/tag names, reject invalid XML characters and lone surrogates, and validate decimal/hex/named character references.
  - Regression test: `RV14-05: assertWellFormedXml rejects duplicate attributes and disallowed XML characters/refs`.

### Scoped done-check (after Fixes)

- `npx vitest run packages/export/src`: 1 file passed, 11 tests passed (`svg.test.ts`: 11)
- `npm run typecheck -w @blanco/export`: passed
- `npx eslint packages/export/src --max-warnings 0`: passed
- `npx prettier --check packages/export/src`: passed
