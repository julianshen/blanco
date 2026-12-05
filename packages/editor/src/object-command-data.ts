import { compareOrder, keyBetween } from "@blanco/model";
import type { Endpoint, JsonValue, Op, Point, Pose, Result, Scene, SceneNode } from "@blanco/model";
import {
  applyTransform,
  composeTransforms,
  invertTransform,
  pointsBounds,
  poseCorners,
  poseToTransform,
  reparentPose,
  snapGridPose,
  worldTransformOf,
} from "@blanco/geometry";
import type { Transform, Bounds } from "@blanco/geometry";
import type { CommandContext } from "./contracts";

export class CommandError extends Error {
  constructor(
    message: string,
    readonly code: "VALIDATION" | "RULE_VIOLATION" | "NOT_FOUND" | "TOO_LARGE" = "VALIDATION",
  ) {
    super(message);
  }
}
export function failed(error: unknown): Result<never> {
  if (!(error instanceof CommandError)) throw error;
  return {
    ok: false,
    problem: { code: error.code, message: error.message, requestId: "editor", retryable: false },
  };
}
export function record(value: JsonValue | undefined): Readonly<Record<string, JsonValue>> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new CommandError("Expected an object");
  return value;
}
export function string(value: JsonValue | undefined): string {
  if (typeof value !== "string" || !value.length)
    throw new CommandError("Expected a non-empty string");
  return value;
}
export function number(value: JsonValue | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value) || Math.abs(value) > 1e12)
    throw new CommandError("Expected a finite coordinate within 1e12");
  return value;
}
export function point(value: JsonValue | undefined): Point {
  const p = record(value);
  return { x: number(p["x"]), y: number(p["y"]) };
}
export function strings(value: JsonValue | undefined): string[] {
  if (!Array.isArray(value)) throw new CommandError("Expected an array of ids");
  return [...new Set(value.map(string))].sort();
}
export function textMap(value: JsonValue | undefined): Record<string, string> {
  const r = record(value),
    out: Record<string, string> = {};
  for (const [k, v] of Object.entries(r)) {
    if (typeof v !== "string") throw new CommandError("Expected text strings");
    out[k] = v;
  }
  return out;
}
export function pose(value: JsonValue | undefined, defaults?: Pose): Pose {
  const r = record(value);
  const p = { ...defaults, ...r };
  const result = { x: number(p.x), y: number(p.y), w: number(p.w), h: number(p.h), r: number(p.r) };
  if (result.w <= 0 || result.h <= 0) throw new CommandError("Dimensions must be positive");
  return result;
}
export function endpoint(value: JsonValue | undefined): Endpoint {
  const r = record(value);
  if (r["kind"] === "point") return { kind: "point", ...point(value) };
  if (r["kind"] === "bound")
    return {
      kind: "bound",
      target: string(r["target"]),
      portId: string(r["portId"]),
      fallback: point(r["fallback"]),
    };
  throw new CommandError("Invalid endpoint");
}
export function key(lo: string | null, hi: string | null = null): string {
  const result = keyBetween(lo, hi);
  if (!result.ok)
    throw new CommandError("Order interval needs authoritative rebalancing", "RULE_VIOLATION");
  return result.value;
}
export function nodesFor(scene: Scene, ids: readonly string[]): SceneNode[] {
  return ids
    .map((id) => {
      const node = scene.nodes.find((n) => n.id === id);
      if (!node) throw new CommandError(`Missing node ${id}`, "NOT_FOUND");
      return node;
    })
    .sort(compareOrder);
}
export function world(scene: Scene, id: string | null): Transform {
  const chain: Pose[] = [];
  const seen = new Set<string>();
  while (id !== null) {
    if (seen.has(id)) throw new CommandError("Parent cycle");
    seen.add(id);
    const n = nodesFor(scene, [id])[0];
    if (!n) throw new CommandError("Missing parent");
    chain.unshift(n.pose);
    id = n.parentId;
  }
  return worldTransformOf(chain);
}
export function convertPose(t: Transform, parent: Transform | null, size: Pose): Pose {
  const result = reparentPose(t, parent, size);
  if (!result.ok) throw new CommandError(`Invalid transform: ${result.error}`);
  return result.value;
}
export function translated(scene: Scene, n: SceneNode, delta: Point): Pose {
  const inv = invertTransform(world(scene, n.parentId));
  if (!inv.ok) throw new CommandError("Invalid parent transform");
  const [a, b, c, d] = inv.value;
  return pose({
    ...n.pose,
    x: n.pose.x + a * delta.x + c * delta.y,
    y: n.pose.y + b * delta.x + d * delta.y,
  });
}
export function snapPlacement(
  context: CommandContext,
  scene: Scene,
  nodeType: string,
  parentId: string | null,
  pose: Pose,
): Pose {
  if (!context.view.grid?.snap || nodeType === "core.freehand") return pose;
  return snapGridPose(pose, parentId === null ? undefined : world(scene, parentId));
}
export function box(context: CommandContext, scene: Scene, n: SceneNode): Bounds {
  const local = context.shape(n.type)?.geometry.bounds(n) ?? {
    x: 0,
    y: 0,
    w: n.pose.w,
    h: n.pose.h,
    r: 0,
  };
  const t = n.parentId === null ? poseToTransform(n.pose) : world(scene, n.id);
  const result = pointsBounds(poseCorners(local).map((p) => applyTransform(t, p)));
  if (!result) throw new CommandError("Object has no bounds");
  return result;
}
export function placed(n: SceneNode, p: Pose = n.pose, parentId = n.parentId, order = n.order): Op {
  return { op: "node.place", id: n.id, parentId, order, pose: p };
}
export function siblings(scene: Scene, parentId: string | null): SceneNode[] {
  return scene.nodes.filter((n) => n.parentId === parentId).sort(compareOrder);
}
export function lastKey(scene: Scene, parentId: string | null): string {
  return key(siblings(scene, parentId).at(-1)?.order ?? null);
}
export function locked(scene: Scene, n: SceneNode): boolean {
  let current: SceneNode | undefined = n;
  const seen = new Set<string>();
  while (current) {
    if (current.locked) return true;
    if (seen.has(current.id)) throw new CommandError("Parent cycle");
    seen.add(current.id);
    current = scene.nodes.find((p) => p.id === current?.parentId);
  }
  return false;
}
export function roots(scene: Scene, nodes: readonly SceneNode[]): SceneNode[] {
  const ids = new Set(nodes.map((n) => n.id));
  return nodes.filter((n) => {
    let parent = n.parentId;
    const seen = new Set<string>();
    while (parent !== null) {
      if (ids.has(parent)) return false;
      if (seen.has(parent)) throw new CommandError("Parent cycle");
      seen.add(parent);
      parent = scene.nodes.find((n) => n.id === parent)?.parentId ?? null;
    }
    return true;
  });
}
export function translatedWorld(t: Transform, delta: Point): Transform {
  return composeTransforms([1, 0, 0, 1, delta.x, delta.y], t);
}
export function localPoseWorld(p: Pose, parent: Transform): Transform {
  return composeTransforms(parent, poseToTransform(p));
}
