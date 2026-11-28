# TASK-14: SVG export in `packages/export`

Write directory: `packages/export/src/`. Dependencies: `@blanco/model`, `@blanco/geometry`,
`@blanco/editor` (types, including the re-exported `ShapeDefinition`), `@blanco/theme`. No DOM:
the output is a string. PNG needs a canvas and is a later, browser-verified task.

Read: `docs/specs/architecture.md` "Native file" (Export, Fallback); `docs/specs/product.md` "Data
and export" and D-02; `docs/specs/acceptance.md` D-02; `packages/rules/src/core/shapes.ts` for
what `exportSvg` returns (local coordinates, one element, text escaped).

## API

```ts
export interface SvgExportRequest {
  readonly scene: Scene;
  readonly shape: (type: string) => ShapeDefinition | undefined; // editor.shape
  readonly scope:
    | { readonly kind: "board" }
    | { readonly kind: "section"; readonly id: Id }
    | { readonly kind: "selection"; readonly ids: readonly Id[] };
  readonly fallback: "placeholder" | "omit"; // the user's choice from the fallback dialog
}
export interface SvgExport {
  readonly svg: string;
  /** Objects without vector output, for the fallback dialog (arch p6 "list affected objects"). */
  readonly missing: readonly {
    readonly id: Id;
    readonly type: string;
    readonly reason: "no-exporter" | "unknown-type" | "asset";
  }[];
}
export function exportSvg(request: SvgExportRequest): Result<SvgExport>;
```

## Rules

- The `viewBox` is the union of the world bounds of the objects in scope, with a 16-unit margin
  `[draft]`. A section scope is the section and its descendants; a selection scope is the ids and
  their descendants. Empty scope: `VALIDATION`.
- Each node is wrapped in `<g transform="matrix(a b c d e f)">` with its world transform (arch p5),
  in paint order: parents before children, siblings by `compareOrder`.
- Edges are drawn after nodes as `<path>` between resolved endpoint positions (bound endpoints at
  the target port in world space, else the fallback), with an arrowhead marker when the edge's
  props ask for one, and the label text centred and escaped.
- No cursors, selection handles or text overlays (arch p6). Text comes from the document (the
  shape's `exportSvg`), never from a rendered canvas.
- A node whose shape has no `exportSvg`, or an unknown type, or a `core.image` (asset bytes are not
  available to a pure exporter): listed in `missing`; drawn as a dashed bounds rectangle with the
  type name when `fallback` is `placeholder`, left out when `omit`. Colours come from
  `@blanco/theme` only.
- Output is deterministic for equal input, and valid XML: escape every attribute and text value.

## Tests

- The output parses as XML (write a small well-formedness check in the test; no new dependency)
  and has the expected `viewBox`.
- arch p5: a rotated child of a translated parent gets the composed matrix.
- Scope: section and selection exports include descendants and nothing else.
- arch p6: an unknown type and a shape without an exporter are listed in `missing`, and drawn or
  omitted according to `fallback`.
- Paint order follows the order keys.
- Text with `<`, `&`, quotes and a non-BMP character survives escaping.

## Review ruling (after verification)

From `reports/TASK-14-verify-codex.md`. Fix RV14-01 to RV14-05, reproduction first.

- **RV14-01:** in a section or selection scope, an edge is included when it is itself selected, or
  when it has at least one bound endpoint and every bound endpoint targets an in-scope node. An
  edge with two point endpoints appears only in board scope or when selected. Its label goes with
  it.
- **RV14-02:** read the connector's `startArrow` and `endArrow` props as `packages/rules/src/core`
  defines them.
- **RV14-03:** fallback rectangles are drawn in the node's local space inside its transform, so
  they rotate with it, and the viewBox uses rotated world bounds.
- **RV14-04:** numbers are written with JSON number spelling (shortest round trip), not a fixed
  number of decimals.
- **RV14-05:** make the well-formedness helper reject the verifier's invalid samples.
