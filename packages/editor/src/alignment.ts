import {
  alignmentGuides,
  unionBounds,
  type Bounds,
  type GuideAxes,
  type GuideLine,
  type GuideAnchors,
} from "@blanco/geometry";
import { canvasMetrics, type Point, type SceneNode } from "@blanco/model";
import type { CommandContext } from "./contracts";
import { box, translated, snapPlacement, world } from "./object-command-data";

export function nearbyGuides(
  context: CommandContext,
  bounds: Bounds,
  nodes: readonly SceneNode[],
  options: { x?: GuideAnchors; y?: GuideAnchors; travel?: Point } = {},
): GuideAxes {
  if (!context.guideCandidates || context.view.grid?.guides === false) return {};
  const { zoom, offsetX, offsetY } = context.view.camera;
  const r = canvasMetrics.guideSearch / Math.max(1, zoom);
  const view = context.viewport;
  const query = {
    minX: Math.max(bounds.minX - r, -offsetX / zoom),
    minY: Math.max(bounds.minY - r, -offsetY / zoom),
    maxX: Math.min(bounds.maxX + r, ((view?.width ?? Infinity) - offsetX) / zoom),
    maxY: Math.min(bounds.maxY + r, ((view?.height ?? Infinity) - offsetY) / zoom),
  };
  if (query.minX > query.maxX || query.minY > query.maxY) return {};
  const ids = new Set(nodes.map((n) => n.id)),
    parents = new Set(nodes.map((n) => n.parentId));
  const nearby = context
    .guideCandidates(query)
    .filter((n) => !ids.has(n.id) && parents.has(n.parentId) && !ids.has(n.parentId ?? ""));
  return alignmentGuides(bounds, nearby, zoom, options);
}

function moveGuides(
  context: CommandContext,
  nodes: readonly SceneNode[],
  delta: Point,
  nudge = false,
) {
  const scene = context.session.snapshot().scene;
  const b = unionBounds(nodes.map((n) => box(context, scene, n)));
  if (!b || (!delta.x && !delta.y)) return {};
  return nearbyGuides(
    context,
    {
      minX: b.minX + delta.x,
      maxX: b.maxX + delta.x,
      minY: b.minY + delta.y,
      maxY: b.maxY + delta.y,
    },
    nodes,
    nudge ? { travel: delta } : {},
  );
}

/** Keep the grid displacement only on axes without a guide; translate in world space. */
export function movedPoses(
  context: CommandContext,
  nodes: readonly SceneNode[],
  delta: Point,
  disabled: boolean,
  nudge = false,
): { nodes: SceneNode[]; guides: GuideLine[] } {
  const scene = context.session.snapshot().scene;
  const guide = disabled ? {} : moveGuides(context, nodes, delta, nudge);
  return {
    nodes: nodes.map((node) => {
      const raw = translated(scene, node, delta);
      const grid = snapPlacement(context, scene, node.type, node.parentId, raw);
      if (!guide.x && !guide.y) return { ...node, pose: grid };
      const dx = grid.x - raw.x,
        dy = grid.y - raw.y;
      const [a, b, c, d] = world(scene, node.parentId);
      const shift = {
        x: delta.x + (guide.x?.delta ?? a * dx + c * dy),
        y: delta.y + (guide.y?.delta ?? b * dx + d * dy),
      };
      return { ...node, pose: translated(scene, node, shift) };
    }),
    guides: [...(guide.x?.lines ?? []), ...(guide.y?.lines ?? [])],
  };
}
