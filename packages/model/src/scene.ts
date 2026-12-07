/**
 * Scene document types. Source: architecture spec p5, p6 and product spec p5, p6.
 *
 * Moved from the draft contract set (docs/specs/revisions.md R-17). Tags on each declaration:
 * [arch pN] or [product pN] means the name or rule is on that page. [draft] means the spec
 * requires the concept and does not give this name or shape.
 */

/** Stable identifier. Never an array index. [arch p5] */
export type Id = string;

/** JSON value as stored in `props`. [arch p5] */
export type JsonValue =
  null | boolean | number | string | JsonValue[] | { readonly [key: string]: JsonValue };

/** Lowercase hex SHA-256 digest, 64 characters. [arch p6] */
export type Sha256 = string;

/** ASCII order key, sorted bytewise, ties broken by id. [arch p5] */
export type OrderKey = string;

/** Media types an attachment may have. [product p6, arch p6] */
export const ASSET_MEDIA_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type AssetMediaType = (typeof ASSET_MEDIA_TYPES)[number];

/** A point in world or local coordinates. [draft] */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * Placement in the parent's coordinate space. [arch p5]
 * `x`, `y` locate the unrotated top-left corner. `w` and `h` are positive.
 * `r` is clockwise rotation in radians around the local centre.
 * A pose is one indivisible value for conflict resolution. [arch p15]
 */
export interface Pose {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly r: number;
}

/**
 * Address of one text field. [arch p11: "Address fields by nodeId, partId and field"]
 * `partId` is absent for a field that belongs to the node itself.
 */
export interface NodeTextAddress {
  readonly nodeId: Id;
  readonly partId?: Id;
  readonly field: string;
}

/** Address of the label text of an edge. The key in `SceneEdge.texts` is `field`. [draft] */
export interface EdgeTextAddress {
  readonly edgeId: Id;
  readonly field: string;
}

export type TextAddress = NodeTextAddress | EdgeTextAddress;

/**
 * Key of one entry in `SceneNode.texts`. [draft]
 * `field` for a node-level field, `partId/field` for a field inside a part.
 * Neither segment may contain `/`, so a `partId` used in a text address is restricted the same
 * way and every address maps to exactly one key.
 */
export type TextKey = string;

/** One object on the board. [arch p5] */
export interface SceneNode {
  /** [arch p5] */
  readonly id: Id;
  /** Namespaced plugin type, for example `blanco.kanban.card`. [arch p5, p10] */
  readonly type: string;
  /** Plugin data version of this node. [arch p5] */
  readonly v: number;
  /** Parent node, or null for a root node. [arch p5] */
  readonly parentId: Id | null;
  /** [arch p5] */
  readonly order: OrderKey;
  /** [arch p5] */
  readonly pose: Pose;
  /** Domain properties. Parts live here, each with a stable `partId`. [arch p5] */
  readonly props: Readonly<Record<string, JsonValue>>;
  /** Plain UTF-8 text fields. [arch p5, p11] */
  readonly texts: Readonly<Record<TextKey, string>>;
  /** [arch p5] */
  readonly assetIds: readonly Id[];
  /** Authenticated creator's member ID. Absent on older objects. [draft, R-28] */
  readonly createdBy?: Id;
  /** Persistent lock enforced by the authority. [arch p9 states the rule; field name is draft] */
  readonly locked?: boolean;
}

/** A free endpoint at a fixed world position. [arch p5 "world points"] */
export interface PointEndpoint {
  readonly kind: "point";
  readonly x: number;
  readonly y: number;
}

/**
 * An endpoint bound to a port. [arch p5 "bound(target,portId,fallback)"]
 * `fallback` is the world point used when the target or port is unavailable.
 */
export interface BoundEndpoint {
  readonly kind: "bound";
  readonly target: Id;
  readonly portId: string;
  readonly fallback: Point;
}

export type Endpoint = PointEndpoint | BoundEndpoint;

/** A relationship between two endpoints. [arch p5; product p6 "Relationship ID and type"] */
export interface SceneEdge {
  /** [product p6] */
  readonly id: Id;
  /** Namespaced relationship type, for example `core.connector`. [product p6] */
  readonly type: string;
  /** Plugin data version of this edge. [draft, by analogy with SceneNode.v] */
  readonly v: number;
  /** [arch p5] */
  readonly a: Endpoint;
  /** [arch p5] */
  readonly b: Endpoint;
  /** Stacking order among edges and nodes. [draft] */
  readonly order: OrderKey;
  /** Routing, arrowheads and domain properties. [product p5 E-04; shape is draft] */
  readonly props: Readonly<Record<string, JsonValue>>;
  /** Label text. [product p5 E-04; storage in `texts` is draft] */
  readonly texts: Readonly<Record<TextKey, string>>;
}

/** One attachment. Bytes are stored at `assets/{sha256}` in the archive. [arch p6, product p6] */
export interface SceneAsset {
  /** [product p6] */
  readonly id: Id;
  /** [arch p6] */
  readonly sha256: Sha256;
  /** Original filename. [product p6] */
  readonly name: string;
  /** [product p6] */
  readonly mediaType: AssetMediaType;
  /** Size in bytes. [arch p6 "digest, size and media type"] */
  readonly size: number;
  /** Pixel dimensions. [product p6] */
  readonly width: number;
  readonly height: number;
}

/** Identity of a plugin whose data appears in the scene. [product p6 "plugin identities"; shape is draft] */
export interface ScenePluginRef {
  readonly id: string;
  readonly version: string;
}

/** The portable document. [arch p5] */
export interface Scene {
  readonly format: "blanco";
  readonly version: 1;
  readonly id: Id;
  readonly title: string;
  readonly nodes: readonly SceneNode[];
  readonly edges: readonly SceneEdge[];
  readonly assets: readonly SceneAsset[];
  /** [product p6; field name is draft] */
  readonly plugins?: readonly ScenePluginRef[];
}

/** Reference limits. Hosts may tighten them. [arch p6, p18] */
export const LIMITS = {
  assetBytes: 25 * 1024 * 1024,
  roomAssetBytes: 250 * 1024 * 1024,
  archiveBytes: 300 * 1024 * 1024,
  archiveEntries: 10_000,
  opsPerTransaction: 100,
  frameBytes: 512 * 1024,
  presenceBytes: 4 * 1024,
  presencePerSecond: 15,
} as const;

/** Problems found by semantic validation after schema validation. [arch p5] */
export const SCENE_DEFECTS = [
  "duplicate-id",
  "unknown-reference",
  "parent-cycle",
  "nonfinite-coordinate",
  "invalid-port",
] as const;
export type SceneDefect = (typeof SCENE_DEFECTS)[number];

/** Display name for a frame without a stored title. [R-29 §3.3] */
export const UNTITLED_SECTION = "Untitled section";
export function sectionDisplayTitle(title: string | undefined): string {
  const trimmed = title?.trim();
  return trimmed?.length ? trimmed : UNTITLED_SECTION;
}
