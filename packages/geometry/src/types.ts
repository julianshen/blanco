import type { Point } from "@blanco/model";

/** Maximum coordinate, size, and translation magnitude guaranteed by this package. [draft] */
export const GEOMETRY_MAX_MAGNITUDE = 1e12;

/** Minimum zoom guaranteed by this package. [draft] */
export const GEOMETRY_MIN_ZOOM = 1e-6;

/** Maximum zoom guaranteed by this package. [draft] */
export const GEOMETRY_MAX_ZOOM = 1e6;

/**
 * Structurally equal to `Camera` in `@blanco/editor`.
 * `screenCss = world * zoom + offset`. [arch p5; draft]
 */
export interface CameraView {
  readonly zoom: number;
  readonly offsetX: number;
  readonly offsetY: number;
}

/**
 * 2D affine matrix `[a, b, c, d, tx, ty]` mapping `(x, y)` to
 * `(a * x + c * y + tx, b * x + d * y + ty)`. [arch p5; draft]
 */
export type Transform = readonly [
  a: number,
  b: number,
  c: number,
  d: number,
  tx: number,
  ty: number,
];

/** Non-empty axis-aligned bounding box. [draft] */
export interface Bounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

/** Closed line segment between two points. [draft] */
export interface Segment {
  readonly a: Point;
  readonly b: Point;
}

/** Reason why a partial geometry operation failed instead of returning `NaN`. [draft] */
export type GeometryError =
  "singular-matrix" | "zero-zoom" | "invalid-pose" | "non-rigid-transform" | "non-finite";

/** Total result wrapper for geometry operations that can fail. [draft] */
export type GeometryResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: GeometryError };
