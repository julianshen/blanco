/**
 * Selection transform gesture: move, corner/edge resize and rotate on the single selection.
 * Source: guide p6 row G-17, architecture p7 (one gesture is one transaction, previews stay out
 * of history) and the TASK-117 grid snap. Pure math lives here; renderers draw the handles from
 * the same layout, and hosts pass their design metrics in so this package stays theme-free.
 */

import {
  applyTransform,
  invertTransform,
  poseCorners,
  snapGridPose,
  worldTransformOf,
  type Transform,
} from "@blanco/geometry";
import type { Id, Point, Pose, Scene, SceneNode } from "@blanco/model";
import type { ToolContext, ToolDefinition, ToolPointer } from "./contracts";

export type HandleId = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "rotate";

/** Every handle that resizes; the rotate handle is not one of them. */
export type ResizableHandle = Exclude<HandleId, "rotate">;

/** Handle and hit sizes in CSS px at 100% zoom; hosts read them from `@blanco/theme`. */
export interface TransformMetrics {
  /** Visual side of a corner or edge handle square. */
  readonly handle: number;
  /** Hit radius for a mouse pointer. */
  readonly mouseHit: number;
  /** Touch target diameter; the hit radius is half of it. */
  readonly touchHit: number;
  /** Distance from the top edge to the rotate handle. */
  readonly rotateGap: number;
}

export interface HandleLayout {
  readonly id: HandleId;
  /** Centre of the handle in the node's parent space. */
  readonly at: Point;
}

const MIN_SIZE = 16;

const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Corner, edge and rotate handle centres for one pose, in parent space. Sizes scale by `1/zoom`
 * so they stay constant on screen; callers convert to world space with the node's parent
 * transform for drawing and hit tests.
 */
export function transformHandles(
  pose: Pose,
  zoom: number,
  metrics: TransformMetrics,
): readonly HandleLayout[] {
  if (!Number.isFinite(zoom) || zoom <= 0) return [];
  const [tl, tr, br, bl] = poseCorners(pose);
  const gap = metrics.rotateGap / zoom;
  const mid = midpoint(br, bl);
  // Outward normal of the bottom edge (the local +y direction rotated with the pose). The
  // rotate handle sits below the shape: the selection bar covers the strip above it.
  const dx = br.x - bl.x;
  const dy = br.y - bl.y;
  const length = Math.hypot(dx, dy) || 1;
  const rotateAt = { x: mid.x - (dy / length) * gap, y: mid.y + (dx / length) * gap };
  return [
    { id: "nw", at: tl },
    { id: "n", at: midpoint(tl, tr) },
    { id: "ne", at: tr },
    { id: "e", at: midpoint(tr, br) },
    { id: "se", at: br },
    { id: "s", at: midpoint(br, bl) },
    { id: "sw", at: bl },
    { id: "w", at: midpoint(bl, tl) },
    { id: "rotate", at: rotateAt },
  ];
}

/** Nearest handle within the pointer's screen hit radius, compared in world coordinates. */
export function hitTransformHandle(
  pose: Pose,
  parentWorld: Transform,
  zoom: number,
  metrics: TransformMetrics,
  world: Point,
  pointerType: ToolPointer["pointerType"],
): HandleId | null {
  const radiusWorld = (pointerType === "mouse" ? metrics.mouseHit : metrics.touchHit / 2) / zoom;
  let best: { id: HandleId; distance: number } | null = null;
  for (const handle of transformHandles(pose, zoom, metrics)) {
    const at = applyTransform(parentWorld, handle.at);
    const distance = Math.hypot(at.x - world.x, at.y - world.y);
    if (distance <= radiusWorld && (best === null || distance < best.distance))
      best = { id: handle.id, distance };
  }
  return best?.id ?? null;
}

/** Walks the parent chain and returns the node's parent-space-to-world transform. */
export function worldTransformOfNode(scene: Scene, node: SceneNode): Transform {
  const byId = new Map(scene.nodes.map((item) => [item.id, item]));
  const chain: Pose[] = [];
  const seen = new Set<Id>();
  let current = node.parentId === null ? undefined : byId.get(node.parentId);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.push(current.pose);
    current = current.parentId === null ? undefined : byId.get(current.parentId);
  }
  return worldTransformOf(chain.reverse());
}

/** True when the node or any ancestor is locked. [arch p9] */
export function lockedNode(scene: Scene, node: SceneNode): boolean {
  const byId = new Map(scene.nodes.map((item) => [item.id, item]));
  const seen = new Set<Id>();
  let current: SceneNode | undefined = node;
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    if (current.locked) return true;
    current = current.parentId === null ? undefined : byId.get(current.parentId);
  }
  return false;
}

/**
 * Recovers the pose of given size and rotation whose local point `(u, v)` lands on the fixed
 * parent-space anchor `anchor`. Rotation keeps turning about the local centre.
 */
export function poseFromAnchor(
  w: number,
  h: number,
  r: number,
  anchorLocal: Point,
  anchor: Point,
): Pose {
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const hw = w / 2;
  const hh = h / 2;
  const tx = anchor.x - cos * anchorLocal.x + sin * anchorLocal.y;
  const ty = anchor.y - sin * anchorLocal.x - cos * anchorLocal.y;
  return {
    x: tx - hw + cos * hw - sin * hh,
    y: ty - hh + sin * hw + cos * hh,
    w,
    h,
    r,
  };
}

/**
 * Pose produced by dragging one handle: the opposite corner or edge stays anchored, Shift keeps
 * the start aspect ratio, and the result never shrinks below `min`.
 */
export function resizePose(
  start: Pose,
  handle: ResizableHandle,
  pointerParent: Point,
  options: { readonly shift: boolean; readonly min?: number },
): Pose {
  const min = options.min ?? MIN_SIZE;
  const cos = Math.cos(start.r);
  const sin = Math.sin(start.r);
  const ex = { x: cos, y: sin };
  const ey = { x: -sin, y: cos };
  const corners = poseCorners(start);
  const [tl, tr, br, bl] = corners;
  let anchor: Point;
  let anchorLocal: Point;
  let w: number;
  let h: number;
  switch (handle) {
    case "se":
    case "sw":
    case "ne":
    case "nw": {
      anchor = handle === "se" ? tl : handle === "sw" ? tr : handle === "ne" ? bl : br;
      const v = { x: pointerParent.x - anchor.x, y: pointerParent.y - anchor.y };
      // The handle's own axis points away from the anchor; dragging across it clamps at `min`.
      const signX = handle === "se" || handle === "ne" ? 1 : -1;
      const signY = handle === "se" || handle === "sw" ? 1 : -1;
      w = Math.max(min, signX * (v.x * ex.x + v.y * ex.y));
      h = Math.max(min, signY * (v.x * ey.x + v.y * ey.y));
      if (options.shift) h = Math.max(min, w * (start.h / start.w));
      anchorLocal =
        handle === "se"
          ? { x: 0, y: 0 }
          : handle === "sw"
            ? { x: w, y: 0 }
            : handle === "ne"
              ? { x: 0, y: h }
              : { x: w, y: h };
      break;
    }
    case "e":
    case "w": {
      anchor = handle === "e" ? midpoint(tl, bl) : midpoint(tr, br);
      const v = { x: pointerParent.x - anchor.x, y: pointerParent.y - anchor.y };
      w = Math.max(min, (handle === "e" ? 1 : -1) * (v.x * ex.x + v.y * ex.y));
      h = options.shift ? Math.max(min, start.h * (w / start.w)) : start.h;
      anchorLocal = handle === "e" ? { x: 0, y: h / 2 } : { x: w, y: h / 2 };
      break;
    }
    case "s":
    case "n": {
      anchor = handle === "s" ? midpoint(tl, tr) : midpoint(br, bl);
      const v = { x: pointerParent.x - anchor.x, y: pointerParent.y - anchor.y };
      h = Math.max(min, (handle === "s" ? 1 : -1) * (v.x * ey.x + v.y * ey.y));
      w = options.shift ? Math.max(min, start.w * (h / start.h)) : start.w;
      anchorLocal = handle === "s" ? { x: w / 2, y: 0 } : { x: w / 2, y: h };
      break;
    }
  }
  return poseFromAnchor(w, h, start.r, anchorLocal, anchor);
}

/** Pose produced by dragging the rotate handle: the rotation follows the pointer about the centre. */
export function rotatePose(start: Pose, startPointerParent: Point, pointerParent: Point): Pose {
  const c = { x: start.x + start.w / 2, y: start.y + start.h / 2 };
  const from = Math.atan2(startPointerParent.y - c.y, startPointerParent.x - c.x);
  const to = Math.atan2(pointerParent.y - c.y, pointerParent.x - c.x);
  return { ...start, r: start.r + (to - from) };
}

type ObservePointer = (phase: string, pointer: ToolPointer) => void;

interface GestureBase {
  readonly node: SceneNode;
  readonly startPose: Pose;
  /** Gesture start in the node's parent space. */
  readonly start: Point;
}

type Gesture =
  | (GestureBase & { readonly kind: "move" })
  | (GestureBase & { readonly kind: "rotate" })
  | (GestureBase & { readonly kind: "resize"; readonly handle: ResizableHandle });

const applySnap = (pose: Pose, snap: boolean, type: string): Pose =>
  snap && type !== "core.freehand" ? snapGridPose(pose) : pose;

/**
 * The desktop select tool: click selects, drag moves, and the transform handles of the single
 * selection resize and rotate. One gesture is one transaction; previews stay out of history;
 * TASK-117 grid snapping applies; locked objects neither move nor transform.
 */
export function createSelectTransformTool(options: {
  readonly id: string;
  readonly metrics: TransformMetrics;
  readonly observe?: ObservePointer | undefined;
}): ToolDefinition {
  let lastPointer: ToolPointer | null = null;
  let gesture: Gesture | null = null;

  const parentLocal = (context: ToolContext, node: SceneNode, world: Point): Point => {
    const scene = context.session.snapshot().scene;
    const inverse = invertTransform(worldTransformOfNode(scene, node));
    return inverse.ok ? applyTransform(inverse.value, world) : world;
  };

  const poseFor = (context: ToolContext, current: Gesture, pointer: ToolPointer): Pose => {
    const local = parentLocal(context, current.node, pointer.world);
    const snap = context.view.grid?.snap ?? false;
    if (current.kind === "resize")
      return applySnap(
        resizePose(current.startPose, current.handle, local, { shift: pointer.modifiers.shift }),
        snap,
        current.node.type,
      );
    if (current.kind === "rotate") return rotatePose(current.startPose, current.start, local);
    return applySnap(
      {
        ...current.startPose,
        x: current.startPose.x + (local.x - current.start.x),
        y: current.startPose.y + (local.y - current.start.y),
      },
      snap,
      current.node.type,
    );
  };

  return {
    id: options.id,
    transform: true,
    onPointerDown(context, pointer) {
      lastPointer = pointer;
      options.observe?.("down", pointer);
      gesture = null;
      const scene = context.session.snapshot().scene;
      // Handles of the single selection take priority, even on a press just outside the shape.
      const selected =
        context.view.selection.length === 1
          ? scene.nodes.find((item) => item.id === context.view.selection[0])
          : undefined;
      if (
        selected !== undefined &&
        !lockedNode(scene, selected) &&
        selected.type !== "core.freehand"
      ) {
        const handle = hitTransformHandle(
          selected.pose,
          worldTransformOfNode(scene, selected),
          context.view.camera.zoom,
          options.metrics,
          pointer.world,
          pointer.pointerType,
        );
        if (handle) {
          const base = {
            node: selected,
            startPose: selected.pose,
            start: parentLocal(context, selected, pointer.world),
          };
          gesture =
            handle === "rotate" ? { ...base, kind: "rotate" } : { ...base, kind: "resize", handle };
          return;
        }
      }
      const id = pointer.targets[0];
      const node = id === undefined ? undefined : scene.nodes.find((item) => item.id === id);
      context.setView({ selection: node ? [node.id] : [] });
      if (!node) return;
      if (node.parentId === null && !node.locked)
        gesture = {
          kind: "move",
          node,
          startPose: node.pose,
          start: parentLocal(context, node, pointer.world),
        };
    },
    onPointerMove(context, pointer) {
      lastPointer = pointer;
      options.observe?.("move", pointer);
      if (!gesture) return;
      context.setPreview({
        nodes: [{ ...gesture.node, pose: poseFor(context, gesture, pointer) }],
        edges: [],
      });
    },
    onPointerUp(context, pointer) {
      lastPointer = null;
      options.observe?.("up", pointer);
      const current = gesture;
      gesture = null;
      context.setPreview(null);
      if (!current) return;
      const scene = context.session.snapshot().scene;
      const live = scene.nodes.find((item) => item.id === current.node.id);
      if (
        live === undefined ||
        lockedNode(scene, live) ||
        (current.kind === "move" &&
          (live.parentId !== current.node.parentId || live.parentId !== null))
      )
        return;
      const pose = poseFor(context, { ...current, node: live }, pointer);
      const moved =
        current.kind === "rotate"
          ? Math.abs(pose.r - live.pose.r) > 1e-9
          : pose.x !== live.pose.x ||
            pose.y !== live.pose.y ||
            pose.w !== live.pose.w ||
            pose.h !== live.pose.h;
      if (!moved) return;
      context.commit(
        [{ op: "node.place", id: live.id, parentId: live.parentId, order: live.order, pose }],
        current.kind === "move"
          ? "Move object"
          : current.kind === "resize"
            ? "Resize object"
            : "Rotate object",
      );
    },
    cancel(context) {
      if (lastPointer) options.observe?.("cancel", lastPointer);
      lastPointer = null;
      gesture = null;
      context.setPreview(null);
    },
  };
}
