import type { Editor, ToolContext } from "@blanco/editor";
import {
  applyTransform,
  invertTransform,
  worldTransformOf,
  type Transform,
} from "@blanco/geometry";
import type { Endpoint, Id, JsonValue, Point, Pose, SceneNode } from "@blanco/model";
import { size } from "@blanco/theme";
import { editableNode } from "./canvas-editing";

export interface PhonePort {
  readonly id: Id;
  readonly title: string;
  readonly endpoint: Endpoint;
}

export function nodeTransform(nodes: readonly SceneNode[], id: Id | null): Transform {
  const chain: Pose[] = [];
  const visited = new Set<Id>();
  while (id !== null && !visited.has(id)) {
    visited.add(id);
    const node = nodes.find((n) => n.id === id);
    if (!node) break;
    chain.push(node.pose);
    id = node.parentId;
  }
  return worldTransformOf(chain.reverse());
}

export function localVector(nodes: readonly SceneNode[], parentId: Id | null, delta: Point): Point {
  const result = invertTransform(nodeTransform(nodes, parentId));
  if (!result.ok) return delta;
  const origin = applyTransform(result.value, { x: 0, y: 0 });
  const end = applyTransform(result.value, delta);
  return { x: end.x - origin.x, y: end.y - origin.y };
}

export function movableNodes(context: ToolContext, ids = context.view.selection): SceneNode[] {
  const { nodes } = context.session.snapshot().scene;
  const allowed = nodes.filter((node) => ids.includes(node.id) && editableNode(nodes, node.id));
  const selected = new Set(allowed.map((node) => node.id));
  return allowed.filter((node) => {
    let parent = node.parentId;
    while (parent !== null) {
      if (selected.has(parent)) return false;
      parent = nodes.find((ancestor) => ancestor.id === parent)?.parentId ?? null;
    }
    return true;
  });
}

interface RankedPort extends PhonePort {
  readonly distance: number;
}

export const phonePortTolerance = Math.max(size["hitTolerance.touch"], size["target.min"] / 2);

function rankedPorts(editor: Editor, id: Id, point: Point, side: "in" | "out"): RankedPort[] {
  const { nodes } = editor.session.snapshot().scene;
  const node = nodes.find((candidate) => candidate.id === id);
  if (!node) return [];
  const shape = editor.shape(node.type);
  if (shape?.v !== node.v) return [];
  const transform = nodeTransform(nodes, id);
  return shape.geometry
    .ports(node)
    .filter(
      (port) => port.accepts === undefined || port.accepts === "both" || port.accepts === side,
    )
    .map((port) => {
      const fallback = applyTransform(transform, port.at);
      const endpoint: Endpoint = { kind: "bound", target: id, portId: port.id, fallback };
      return {
        id: port.id,
        title: port.id,
        endpoint,
        distance:
          Math.hypot(fallback.x - point.x, fallback.y - point.y) * editor.view().camera.zoom,
      };
    })
    .sort((a, b) => a.distance - b.distance);
}

/** Prefer the tapped port and offer a list when touch targets overlap. */
export function phonePorts(editor: Editor, id: Id, point: Point, side: "in" | "out"): PhonePort[] {
  const ports = rankedPorts(editor, id, point, side);
  return ports.filter((port) => port.distance <= phonePortTolerance);
}

export interface ConnectorPick {
  readonly point: Point;
  readonly node?: Id;
  readonly fixed?: Endpoint;
  readonly named?: boolean;
}

export function connectorNodePick(editor: Editor, node: SceneNode): ConnectorPick {
  const nodes = editor.session.snapshot().scene.nodes;
  const bounds = editor.shape(node.type)?.geometry.bounds(node) ?? { ...node.pose, x: 0, y: 0 };
  const point = applyTransform(nodeTransform(nodes, node.id), {
    x: bounds.x + bounds.w / 2,
    y: bounds.y + bounds.h / 2,
  });
  return { node: node.id, point, named: true };
}

/** An explicit port wins. A body hit waits to choose a side facing the opposite end. */
export function connectorPick(
  editor: Editor,
  targets: readonly Id[],
  point: Point,
  side: "in" | "out",
  tolerance: number = size["hitTolerance.mouse"],
): ConnectorPick {
  for (const target of targets) {
    const port = rankedPorts(editor, target, point, side)[0];
    if (port)
      return {
        point,
        node: target,
        ...(port.distance <= tolerance ? { fixed: port.endpoint } : {}),
      };
  }
  return { point };
}

export function resolveConnectorPick(
  editor: Editor,
  pick: ConnectorPick,
  toward: Point,
  direction: "out" | "in",
): Endpoint {
  if (pick.fixed) return pick.fixed;
  const port = pick.node && rankedPorts(editor, pick.node, toward, direction)[0];
  return port ? port.endpoint : { kind: "point", ...pick.point };
}

export function connectorSourcePorts(editor: Editor, node: Id, point: Point): readonly Point[] {
  return rankedPorts(editor, node, point, "out").flatMap(({ endpoint }) =>
    endpoint.kind === "bound" ? [endpoint.fallback] : [],
  );
}

export function jsonEndpoint(end: Endpoint): JsonValue {
  return end.kind === "point" ? { ...end } : { ...end, fallback: { ...end.fallback } };
}
