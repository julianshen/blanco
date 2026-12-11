/**
 * Selection transform gesture: move, corner/edge resize and rotate on the single selection.
 * Source: guide p6 row G-17, architecture p7 (one gesture is one transaction, previews stay out
 * of history) and the TASK-117 grid snap. Pure math lives here; renderers draw the handles from
 * the same layout, and hosts pass their design metrics in so this package stays theme-free.
 */

import {
  applyTransform,
  composeTransforms,
  invertTransform,
  poseBounds,
  pointsBounds,
  poseCorners,
  poseToTransform,
  reparentPose,
  worldTransformOf,
  type Bounds,
  type Transform,
} from "@blanco/geometry";
import {
  canvasMetrics,
  comparePaintOrder,
  type Id,
  type Point,
  type Pose,
  type Scene,
  type SceneNode,
} from "@blanco/model";
import type { ToolContext, ToolDefinition, ToolPointer } from "./contracts";
import { movedPoses, nearbyGuides } from "./alignment";
import { box } from "./object-command-data";
import { type GuideLine, type GuideAnchors, snapGridPoint } from "@blanco/geometry";
import { key, siblings } from "./object-command-data";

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

export const MIN_RESIZE_SIZE = 16;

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

/**
 * Handles the guideline shows for a selection: stickies expose corners and rotate only, sections
 * resize without rotating, and a selection narrower or shorter than 24 screen px keeps just the
 * bottom-right handle. [§3.5]
 */
export function visibleHandleIds(type: string, pose: Pose, zoom: number): ReadonlySet<HandleId> {
  if (Math.min(pose.w, pose.h) * zoom < canvasMetrics.smallSelectionThreshold)
    return new Set<HandleId>(["se"]);
  if (type === "core.sticky") return new Set<HandleId>(["nw", "ne", "se", "sw", "rotate"]);
  if (type === "core.section")
    return new Set<HandleId>(["nw", "n", "ne", "e", "se", "s", "sw", "w"]);
  return new Set<HandleId>(["nw", "n", "ne", "e", "se", "s", "sw", "w", "rotate"]);
}

/** Nearest handle within the pointer's screen hit radius, compared in world coordinates. */
export function hitTransformHandle(
  pose: Pose,
  parentWorld: Transform,
  zoom: number,
  metrics: TransformMetrics,
  world: Point,
  pointerType: ToolPointer["pointerType"],
  accept?: (id: HandleId) => boolean,
): HandleId | null {
  const radiusWorld = (pointerType === "mouse" ? metrics.mouseHit : metrics.touchHit / 2) / zoom;
  let best: { id: HandleId; distance: number } | null = null;
  for (const handle of transformHandles(pose, zoom, metrics)) {
    if (accept && !accept(handle.id)) continue;
    const at = applyTransform(parentWorld, handle.at);
    const distance = Math.hypot(at.x - world.x, at.y - world.y);
    if (distance <= radiusWorld && (best === null || distance < best.distance))
      best = { id: handle.id, distance };
  }
  return best?.id ?? null;
}

/** Walks the parent chain and returns the node's parent-space-to-world transform. */
export function worldTransformOfNode(
  scene: Scene,
  node: SceneNode,
  byId = new Map(scene.nodes.map((item) => [item.id, item])),
): Transform {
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

/** World transform of the parent chain ending at `parentId` (identity for the board space). */
export function worldTransformOfParent(scene: Scene, parentId: Id | null): Transform {
  if (parentId === null) return worldTransformOf([]);
  const byId = new Map(scene.nodes.map((item) => [item.id, item]));
  const chain: Pose[] = [];
  const seen = new Set<Id>();
  let current = byId.get(parentId);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.unshift(current.pose);
    current = current.parentId === null ? undefined : byId.get(current.parentId);
  }
  return worldTransformOf(chain);
}

/**
 * One hit rule for the marquee preview and the final selection, in world space. [M8, N2]
 * Non-section objects are selected when the marquee touches their drawn (rotated) shape; a
 * section joins only when the marquee fully encloses its corners.
 */
export function marqueeSelection(
  scene: Scene,
  rect: Bounds,
  cornersOf: (node: SceneNode) => readonly Point[],
): readonly Id[] {
  const hits: Id[] = [];
  for (const node of scene.nodes) {
    const corners = cornersOf(node);
    const bounds = pointsBounds(corners);
    if (
      !bounds ||
      bounds.minX >= rect.maxX ||
      rect.minX >= bounds.maxX ||
      bounds.minY >= rect.maxY ||
      rect.minY >= bounds.maxY
    )
      continue;
    if (node.type === "core.section") {
      const enclosed = corners.every(
        ({ x, y }) => x >= rect.minX && x <= rect.maxX && y >= rect.minY && y <= rect.maxY,
      );
      if (enclosed) hits.push(node.id);
      continue;
    }
    if (touchesRotated(rect, corners)) hits.push(node.id);
  }
  return hits;
}

/** The AABB check covers the world axes. Check the two rotated rectangle axes as well. */
function touchesRotated(rect: Bounds, corners: readonly Point[]): boolean {
  const centre = { x: (rect.minX + rect.maxX) / 2, y: (rect.minY + rect.maxY) / 2 };
  for (let i = 0; i < 2; i++) {
    const a = corners[i],
      b = corners[i + 1];
    if (!a || !b) return false;
    const nx = b.y - a.y,
      ny = a.x - b.x;
    const distances = corners.map((point) => nx * (point.x - centre.x) + ny * (point.y - centre.y));
    const radius =
      (Math.abs(nx) * (rect.maxX - rect.minX) + Math.abs(ny) * (rect.maxY - rect.minY)) / 2;
    if (Math.min(...distances) > radius || Math.max(...distances) < -radius) return false;
  }
  return true;
}

/**
 * Adoption rule for a drop (G-19): the topmost unlocked section whose bounds contain the point,
 * never a section inside the dragged subtree. [N6]
 */
export function adoptionTarget(
  scene: Scene,
  point: Point,
  excludeId: Id | null,
  boundsOf: (node: SceneNode) => Bounds,
): SceneNode | undefined {
  const excluded = new Set<Id>(excludeId === null ? [] : [excludeId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const node of scene.nodes)
      if (node.parentId !== null && excluded.has(node.parentId) && !excluded.has(node.id)) {
        excluded.add(node.id);
        grew = true;
      }
  }
  const candidates = scene.nodes.filter(
    (node) =>
      node.type === "core.section" &&
      node.v === 1 &&
      !lockedNode(scene, node) &&
      !excluded.has(node.id) &&
      (() => {
        const b = boundsOf(node);
        return b.minX <= point.x && point.x <= b.maxX && b.minY <= point.y && point.y <= b.maxY;
      })(),
  );
  return [...candidates].sort((a, b) => comparePaintOrder(a, b)).at(-1);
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
  const min = options.min ?? MIN_RESIZE_SIZE;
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

/** One dragged node of a multi-selection move: the pose it started with. */
interface MoveItem {
  readonly id: Id;
  readonly startPose: Pose;
}

type TransformGesture =
  | (GestureBase & { readonly kind: "rotate" })
  | (GestureBase & { readonly kind: "resize"; readonly handle: ResizableHandle });

type Gesture =
  | { readonly kind: "move"; readonly items: readonly MoveItem[]; readonly start: Point }
  | TransformGesture
  | {
      readonly kind: "marquee";
      readonly start: Point;
      readonly base: readonly Id[];
      readonly original: readonly Id[];
      dragged?: boolean;
    };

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
  let bypassGuides = false;
  let guides: readonly GuideLine[] = [];

  const parentLocal = (context: ToolContext, node: SceneNode, world: Point): Point => {
    const scene = context.session.snapshot().scene;
    const inverse = invertTransform(worldTransformOfNode(scene, node));
    return inverse.ok ? applyTransform(inverse.value, world) : world;
  };

  const poseFor = (context: ToolContext, current: TransformGesture, pointer: ToolPointer): Pose => {
    const local = parentLocal(context, current.node, pointer.world);
    if (current.kind === "resize") {
      const resize = (point: Point) =>
        resizePose(current.startPose, current.handle, point, { shift: pointer.modifiers.shift });
      const raw = resize(local),
        scene = context.session.snapshot().scene;
      const bounds = (pose: Pose) => box(context, scene, { ...current.node, pose });
      const base = bounds(raw);
      // Choose the moving side of the world AABB, including rotated shapes.
      const start = bounds(current.startPose);
      const anchors = (lo: number, hi: number): GuideAnchors =>
        Math.max(Math.abs(lo), Math.abs(hi)) < 1e-7
          ? []
          : Math.abs(lo) > Math.abs(hi)
            ? ["min"]
            : ["max"];
      const x = anchors(base.minX - start.minX, base.maxX - start.maxX);
      const y = anchors(base.minY - start.minY, base.maxY - start.maxY);
      const match = bypassGuides ? {} : nearbyGuides(context, base, [current.node], { x, y });
      const kx = x[0] === "min" ? "minX" : "maxX",
        ky = y[0] === "min" ? "minY" : "maxY";
      const at = { x: base[kx], y: base[ky] };
      const grid = context.view.grid?.snap ? snapGridPoint(at) : at;
      const dx = x.length ? (match.x?.delta ?? grid.x - at.x) : 0,
        dy = y.length ? (match.y?.delta ?? grid.y - at.y) : 0;
      const px = bounds(resize({ x: local.x + 1, y: local.y })),
        py = bounds(resize({ x: local.x, y: local.y + 1 }));
      const a = px[kx] - at.x,
        b = py[kx] - at.x,
        c = px[ky] - at.y,
        d = py[ky] - at.y;
      const det = a * d - b * c;
      let u = 0,
        v = 0;
      if (Math.abs(det) > 1e-7) {
        u = (dx * d - b * dy) / det;
        v = (a * dy - dx * c) / det;
      } else if (
        x.length &&
        a * a + b * b > 1e-7 &&
        (!y.length || !match.y || (match.x && Math.abs(dx) <= Math.abs(dy)))
      ) {
        u = (a * dx) / (a * a + b * b);
        v = (b * dx) / (a * a + b * b);
      } else if (c * c + d * d > 1e-7) {
        u = (c * dy) / (c * c + d * d);
        v = (d * dy) / (c * c + d * d);
      }
      const pose = resize({ x: local.x + u, y: local.y + v }),
        final = bounds(pose);
      guides = [
        ...(match.x && Math.abs(final[kx] - at.x - match.x.delta) < 1e-6 ? match.x.lines : []),
        ...(match.y && Math.abs(final[ky] - at.y - match.y.delta) < 1e-6 ? match.y.lines : []),
      ];
      return pose;
    }
    return rotatePose(current.startPose, current.start, local);
  };

  function transformedNodes(scene: Scene, current: TransformGesture, pose: Pose): SceneNode[] {
    const node = current.node;
    const result = [{ ...node, pose }];
    if (current.kind !== "resize" || node.type !== "core.section") return result;
    const before = poseToTransform(node.pose);
    const after = poseToTransform(pose);
    if (before[4] === after[4] && before[5] === after[5]) return result;
    // Inverse translation in the section's local axes. Direct children carry their subtrees.
    const inverse = invertTransform(after);
    if (!inverse.ok) return result;
    const delta = applyTransform(inverse.value, { x: before[4], y: before[5] });
    for (const child of scene.nodes) {
      if (child.parentId === node.id)
        result.push({
          ...child,
          pose: {
            ...child.pose,
            x: child.pose.x + delta.x,
            y: child.pose.y + delta.y,
          },
        });
    }
    return result;
  }

  const movingNodes = (
    context: ToolContext,
    current: Extract<Gesture, { kind: "move" }>,
    pointer: ToolPointer,
  ) => {
    const scene = context.session.snapshot().scene;
    const nodes = current.items.flatMap((item) => {
      const node = scene.nodes.find((n) => n.id === item.id);
      return node ? [{ ...node, pose: item.startPose }] : [];
    });
    const moved = movedPoses(
      context,
      nodes,
      { x: pointer.world.x - current.start.x, y: pointer.world.y - current.start.y },
      bypassGuides,
    );
    guides = moved.guides;
    return nodes.map((node, i) => ({ node, pose: moved.nodes[i]?.pose ?? node.pose }));
  };

  const worldCorners = (
    context: ToolContext,
    scene: Scene,
    node: SceneNode,
    byId?: Map<Id, SceneNode>,
  ): readonly Point[] => {
    const shape = context.shape(node.type);
    const local =
      shape?.v === node.v
        ? shape.geometry.bounds(node)
        : { x: 0, y: 0, w: node.pose.w, h: node.pose.h, r: 0 };
    const world = composeTransforms(
      worldTransformOfNode(scene, node, byId),
      poseToTransform(node.pose),
    );
    return poseCorners(local).map((point) => applyTransform(world, point));
  };
  const boundsLookup =
    (context: ToolContext, scene: Scene) =>
    (node: SceneNode): Bounds => {
      const corners = worldCorners(context, scene, node);
      return pointsBounds(corners) ?? poseBounds(node.pose);
    };

  const updateMarquee = (
    context: ToolContext,
    pointer: ToolPointer,
    current: Extract<Gesture, { kind: "marquee" }>,
    preview: boolean,
  ): void => {
    const { start } = current,
      end = pointer.world;
    const width = Math.abs(end.x - start.x),
      height = Math.abs(end.y - start.y);
    if (width * context.view.camera.zoom < 4 && height * context.view.camera.zoom < 4) {
      // Leave click-only edge selection to the hit handler. A drag that returns
      // to its start clears just the transient hits.
      if (current.dragged) {
        context.setView({ selection: current.base });
        context.setPreview(null);
      }
      return;
    }
    current.dragged = true;
    const rect = {
      minX: Math.min(start.x, end.x),
      minY: Math.min(start.y, end.y),
      maxX: Math.max(start.x, end.x),
      maxY: Math.max(start.y, end.y),
    };
    const scene = context.session.snapshot().scene;
    const byId = new Map(scene.nodes.map((node) => [node.id, node]));
    const hits = marqueeSelection(scene, rect, (node) => worldCorners(context, scene, node, byId));
    if (preview)
      context.setPreview({
        nodes: [],
        edges: [],
        marquee: { x: rect.minX, y: rect.minY, w: width, h: height },
      });
    context.setView({
      selection: pointer.modifiers.shift ? [...new Set([...current.base, ...hits])] : hits,
    });
  };

  return {
    id: options.id,
    transform: true,
    onPointerDown(context, pointer) {
      lastPointer = pointer;
      options.observe?.("down", pointer);
      gesture = null;
      bypassGuides = pointer.modifiers.alt;
      guides = [];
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
        const visible = visibleHandleIds(selected.type, selected.pose, context.view.camera.zoom);
        const handle = hitTransformHandle(
          selected.pose,
          worldTransformOfNode(scene, selected),
          context.view.camera.zoom,
          options.metrics,
          pointer.world,
          pointer.pointerType,
          (id) => visible.has(id),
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
      // Shift+click toggles the object in the selection without starting a gesture. [N2]
      if (pointer.modifiers.shift) {
        if (node) {
          const selection = context.view.selection;
          context.setView({
            selection: selection.includes(node.id)
              ? selection.filter((selected) => selected !== node.id)
              : [...selection, node.id],
          });
          return;
        }
        // Shift on empty canvas extends the current selection with the marquee.
        gesture = {
          kind: "marquee",
          start: pointer.world,
          base: [...context.view.selection],
          original: [...context.view.selection],
        };
        return;
      }
      if (!node) {
        gesture = {
          kind: "marquee",
          start: pointer.world,
          base: [],
          original: [...context.view.selection],
        };
        context.setView({ selection: [] });
        return;
      }
      // Clicking an object inside the multi-selection keeps it and moves the selection;
      // clicking a fresh object selects it alone.
      const moving =
        context.view.selection.includes(node.id) && context.view.selection.length > 1
          ? context.view.selection
              .map((selected) => scene.nodes.find((item) => item.id === selected))
              .filter((item): item is SceneNode => item !== undefined && !lockedNode(scene, item))
          : [node];
      context.setView({
        selection: moving.length > 0 ? moving.map((item) => item.id) : [node.id],
      });
      if (moving.length > 0)
        gesture = {
          kind: "move",
          items: moving.map((item) => ({ id: item.id, startPose: item.pose })),
          start: pointer.world,
        };
    },
    onPointerMove(context, pointer) {
      lastPointer = pointer;
      options.observe?.("move", pointer);
      if (!gesture) return;
      bypassGuides ||= pointer.modifiers.alt;
      if (gesture.kind === "move") {
        const previewNodes: SceneNode[] = [];
        const moved = movingNodes(context, gesture, pointer);
        for (const { node, pose } of moved) previewNodes.push({ ...node, pose });
        const single = moved.length === 1 ? moved[0] : undefined;
        let dropTarget: Id | undefined;
        if (single) {
          const scene = context.session.snapshot().scene;
          const nodeWorld = composeTransforms(
            worldTransformOfParent(scene, single.node.parentId),
            poseToTransform(single.pose),
          );
          const centre = applyTransform(nodeWorld, {
            x: single.pose.w / 2,
            y: single.pose.h / 2,
          });
          const target = adoptionTarget(
            scene,
            centre,
            single.node.id,
            boundsLookup(context, scene),
          );
          dropTarget =
            target !== undefined && target.id !== single.node.parentId ? target.id : undefined;
        }
        const scene = context.session.snapshot().scene;
        const byId = new Map<Id, SceneNode>();
        const showSelection = moved.length > 1 && context.view.grid?.dimensions !== false;
        if (showSelection) for (const node of scene.nodes) byId.set(node.id, node);
        context.setPreview({
          ...(showSelection
            ? {
                dimensions: {
                  anchor: pointer.world,
                  action: "selection",
                  boxes: previewNodes.flatMap(
                    (node) => pointsBounds(worldCorners(context, scene, node, byId)) ?? [],
                  ),
                },
              }
            : {}),
          nodes: previewNodes,
          guides,
          edges: [],
          ...(dropTarget === undefined ? {} : { dropTarget }),
        });
        return;
      }
      if (gesture.kind === "marquee") {
        updateMarquee(context, pointer, gesture, true);
        return;
      }
      const pose = poseFor(context, gesture, pointer);
      context.setPreview({
        ...(gesture.kind === "resize" && context.view.grid?.dimensions !== false
          ? {
              dimensions: {
                anchor: pointer.world,
                action: "resize",
                boxes: [{ minX: 0, minY: 0, maxX: pose.w, maxY: pose.h }],
              },
            }
          : {}),
        nodes: transformedNodes(context.session.snapshot().scene, gesture, pose),
        edges: [],
        guides,
      });
    },
    onPointerUp(context, pointer) {
      lastPointer = null;
      bypassGuides ||= pointer.modifiers.alt;
      options.observe?.("up", pointer);
      const current = gesture;
      gesture = null;
      context.setPreview(null);
      if (!current) return;
      const scene = context.session.snapshot().scene;
      const boundsOf = boundsLookup(context, scene);
      if (current.kind === "marquee") {
        updateMarquee(context, pointer, current, false);
        return;
      }
      if (current.kind === "move") {
        const ops: {
          readonly op: "node.place";
          readonly id: Id;
          readonly parentId: Id | null;
          readonly order: string;
          readonly pose: Pose;
          readonly between?: { readonly after: Id | null; readonly before: null };
        }[] = [];
        for (const { node, pose } of movingNodes(context, current, pointer)) {
          if (lockedNode(scene, node)) continue;
          if (
            pose.x === node.pose.x &&
            pose.y === node.pose.y &&
            pose.w === node.pose.w &&
            pose.h === node.pose.h
          )
            continue;
          // A single dragged object adopts or releases membership on drop (G-19). [N6]
          let parentId = node.parentId;
          let order = node.order;
          let between: { readonly after: Id | null; readonly before: null } | undefined;
          if (current.items.length === 1) {
            // The drop centre in the node's own local frame, mapped to world space.
            const nodeWorld = composeTransforms(
              worldTransformOfParent(scene, node.parentId),
              poseToTransform(pose),
            );
            const worldCentre = applyTransform(nodeWorld, {
              x: pose.w / 2,
              y: pose.h / 2,
            });
            const target = adoptionTarget(scene, worldCentre, node.id, boundsOf);
            if ((target?.id ?? null) !== node.parentId) {
              const nextParent = target?.id ?? null;
              const converted = reparentPose(
                nodeWorld,
                nextParent === null ? null : worldTransformOfParent(scene, nextParent),
                { w: pose.w, h: pose.h },
              );
              if (converted.ok) {
                const after = siblings(scene, nextParent).at(-1);
                parentId = nextParent;
                order = key(after?.order ?? null);
                between = { after: after?.id ?? null, before: null };
                ops.push({
                  op: "node.place",
                  id: node.id,
                  parentId,
                  order,
                  pose: converted.value,
                  between,
                });
                continue;
              }
            }
          }
          ops.push({ op: "node.place", id: node.id, parentId, order, pose });
        }
        if (ops.length === 0) return;
        context.commit(ops, current.items.length > 1 ? "Move objects" : "Move object");
        return;
      }
      const live = scene.nodes.find((item) => item.id === current.node.id);
      if (live === undefined || lockedNode(scene, live)) return;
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
        transformedNodes(scene, { ...current, node: live }, pose).map(
          ({ id, parentId, order, pose }) => ({
            op: "node.place",
            id,
            parentId,
            order,
            pose,
          }),
        ),
        current.kind === "resize" ? "Resize object" : "Rotate object",
      );
    },
    cancel(context) {
      if (lastPointer) options.observe?.("cancel", lastPointer);
      lastPointer = null;
      if (gesture?.kind === "marquee") context.setView({ selection: gesture.original });
      gesture = null;
      context.setPreview(null);
    },
  };
}
