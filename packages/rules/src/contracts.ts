/**
 * Rule and shape contracts that run on both the client and the trusted server.
 * Source: architecture spec p10.
 *
 * Moved from the draft contract set (docs/specs/revisions.md R-17). Tags on each declaration:
 * [arch pN] or [product pN] means the name or rule is on that page. [draft] means the spec
 * requires the concept and does not give this name or shape.
 */

import type {
  Id,
  JsonValue,
  Op,
  Point,
  Pose,
  Result,
  Role,
  Scene,
  SceneEdge,
  SceneNode,
} from "@blanco/model";

/** A connection point. Coordinates are local to the node. [arch p10] */
export interface Port {
  readonly id: string;
  readonly at: Point;
  /** Part this port belongs to, when it is a sub-field port. [product p5 E-04] */
  readonly partId?: Id;
  readonly accepts?: "in" | "out" | "both";
}

/** Geometry a plugin reports for one node. [arch p10; product p11 P-02] */
export interface ShapeGeometry {
  /** Encloses all visible content, in local coordinates. */
  bounds(node: SceneNode): Pose;
  /** Precise hit test. `tolerance` is already converted to local units. [arch p5] */
  hitTest(node: SceneNode, local: Point, tolerance: number): boolean;
  ports(node: SceneNode): readonly Port[];
}

/** Field write classes. [arch p10] */
export type FieldAccess = "writable" | "command-only" | "read-only";

/** A validation failure with the field it concerns. [product p13] */
export interface FieldIssue {
  readonly path: readonly string[];
  readonly message: string;
  /**
   * A warning from `validateFinal` does not reject the transaction; it is returned with the
   * plan's warnings, for example a soft WIP limit on a raw `node.place` (U-03). [draft]
   */
  readonly severity?: "warning";
}

/** [arch p10 ShapeDefinition] */
export interface ShapeDefinition {
  /** Namespaced type. [arch p10] */
  readonly type: string;
  /** Current data version written by this definition. */
  readonly v: number;
  defaults(): Pick<SceneNode, "pose" | "props" | "texts">;
  validate(node: SceneNode): readonly FieldIssue[];
  /** Migrates data from version `from` to `from + 1`. [arch p10 "one-version migration"] */
  migrateOne(node: SceneNode, from: number): Result<SceneNode>;
  readonly geometry: ShapeGeometry;
  accessibleName(node: SceneNode): string;
  /** Human-readable identifier for UI, when the object has one. Never the internal id. [draft] */
  displayId?(node: SceneNode): string | undefined;
  /** Returns SVG markup for export, when the plugin provides vector output. */
  exportSvg?(node: SceneNode): string;
  fieldAccess(path: readonly string[]): FieldAccess;
}

/** What a domain rule may read. [arch p10, p14 "on a copy"] */
export interface RuleContext {
  readonly scene: Scene;
  readonly actorId: Id;
  readonly role: Role;
  /** Server time in milliseconds. Local adapters pass the device clock. [product p15] */
  readonly now: number;
  /** Room-private plugin state. [arch p19 plugin_private_state] */
  readPrivate(key: string): JsonValue | undefined;
}

/** [arch p10 "RulePlan may contain room-private writes saved atomically with the commit"] */
export interface RulePlan {
  /** Public, replayable operations. Only these are broadcast. */
  readonly ops: readonly Op[];
  readonly privateWrites: readonly { readonly key: string; readonly value: JsonValue | null }[];
  /** Non-blocking findings, for example a soft WIP limit. [product p16] */
  readonly warnings: readonly FieldIssue[];
}

/** Trusted, pinned rule set of one plugin. Pure. Runs on client and server. [arch p10] */
export interface DomainRules {
  readonly pluginId: string;
  readonly version: string;
  /** Converts `domain.run` into replayable operations, or refuses. */
  authorizeAndExpand(context: RuleContext, command: string, input: JsonValue): Result<RulePlan>;
  /** Checks the state that would result from a transaction, including raw ops. */
  validateFinal(context: RuleContext, next: Scene, affected: readonly Id[]): readonly FieldIssue[];
  /** What happens to an edge when one of its targets is deleted. [arch p5] */
  onTargetRemoved(edge: SceneEdge, removed: Id): "free-endpoint" | "remove-edge";
}
