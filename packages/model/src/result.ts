/**
 * Result, cleanup and export policy: types every layer names, including pure rules.
 *
 * Moved from the draft contract set (docs/specs/revisions.md R-17). Tags on each declaration:
 * [arch pN] or [product pN] means the name or rule is on that page. [draft] means the spec
 * requires the concept and does not give this name or shape.
 */

import type { Problem, Role } from "./wire";

/** Explicit success-or-problem result. [arch p8 "Result<Receipt>"] */
export type Result<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly problem: Problem };

/** Removes a subscription or registration. Safe to call more than once. [arch p4, p10] */
export type Cleanup = () => void;

/**
 * Who may take content out of a room. Each key names the minimum role, or `none`.
 * [draft: docs/specs/revisions.md R-09, proposed]
 */
export interface ExportPolicy {
  readonly native: Role | "none";
  readonly image: Role | "none";
  readonly clipboard: Role | "none";
}
