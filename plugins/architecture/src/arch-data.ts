import type { Editor } from "@blanco/editor";
import {
  compareOrder,
  type Id,
  type JsonValue,
  type Scene,
  type SceneEdge,
  type SceneNode,
} from "@blanco/model";
import { ARCHITECTURE_EDGE_TYPE } from "./rules";

export const SERVICE = "blanco.architecture.service";
export const DATABASE = "blanco.architecture.database";
export const QUEUE = "blanco.architecture.queue";
export const WORKER = "blanco.architecture.worker";
export const BOUNDARY = "blanco.architecture.boundary";
export const CONNECT = "blanco.architecture.connect";
export const LINK = ARCHITECTURE_EDGE_TYPE;

export const COMPONENT_TYPES: readonly string[] = [SERVICE, DATABASE, QUEUE, WORKER];
export const ALL_ARCH_TYPES: readonly string[] = [...COMPONENT_TYPES, BOUNDARY];

export function isComponent(node: SceneNode | undefined): node is SceneNode {
  return node !== undefined && COMPONENT_TYPES.includes(node.type);
}

export function isBoundary(node: SceneNode | undefined): node is SceneNode {
  return node?.type === BOUNDARY;
}

export function nodeName(node: SceneNode): string {
  return node.texts["name"] ?? node.type.replace("blanco.architecture.", "");
}

export function iconKind(node: SceneNode): string {
  const icon = node.props["icon"];
  return typeof icon === "string" && icon ? icon : node.type.replace("blanco.architecture.", "");
}

export function boundariesOf(scene: Scene): readonly SceneNode[] {
  return scene.nodes.filter((n) => n.type === BOUNDARY).sort(compareOrder);
}

export function componentsOf(scene: Scene, parentId?: Id | null): readonly SceneNode[] {
  return scene.nodes
    .filter((n) => {
      if (!COMPONENT_TYPES.includes(n.type)) return false;
      if (parentId === undefined) return true;
      return n.parentId === parentId;
    })
    .sort(compareOrder);
}

export function boundaryName(scene: Scene, parentId: Id | null): string {
  if (!parentId) return "Top level";
  const b = scene.nodes.find((n) => n.id === parentId && n.type === BOUNDARY);
  return b ? nodeName(b) : parentId;
}

export function linksOf(scene: Scene): readonly SceneEdge[] {
  return scene.edges.filter((e) => e.type === LINK);
}

export function incomingLinks(scene: Scene, nodeId: Id): readonly SceneEdge[] {
  return linksOf(scene).filter((e) => e.b.kind === "bound" && e.b.target === nodeId);
}

export function outgoingLinks(scene: Scene, nodeId: Id): readonly SceneEdge[] {
  return linksOf(scene).filter((e) => e.a.kind === "bound" && e.a.target === nodeId);
}

export function linkLabel(edge: SceneEdge): string {
  const event = typeof edge.props["event"] === "string" ? edge.props["event"] : "";
  const protocol = typeof edge.props["protocol"] === "string" ? edge.props["protocol"] : "";
  const desc = typeof edge.props["description"] === "string" ? edge.props["description"] : "";
  return event || protocol || desc || "link";
}

export function endpointLabel(scene: Scene, end: SceneEdge["a"]): string {
  if (end.kind !== "bound") return "Unbound";
  const node = scene.nodes.find((n) => n.id === end.target);
  return node ? nodeName(node) : end.target;
}

export function fieldInput(
  target: "node" | "edge",
  id: Id,
  path: readonly string[],
  value: JsonValue,
): JsonValue {
  return { target, id, path: [...path], value };
}

export function connectInput(
  from: { readonly nodeId: Id; readonly portId: string },
  to: { readonly nodeId: Id; readonly portId: string },
  meta: { readonly protocol?: string; readonly event?: string; readonly description?: string } = {},
): JsonValue {
  return {
    from: { nodeId: from.nodeId, portId: from.portId },
    to: { nodeId: to.nodeId, portId: to.portId },
    ...(meta.protocol ? { protocol: meta.protocol } : {}),
    ...(meta.event ? { event: meta.event } : {}),
    ...(meta.description ? { description: meta.description } : {}),
  };
}

export function canEdit(editor: Editor, id: Id): boolean {
  const kind = editor.session.status().kind;
  return (
    kind !== "opening" &&
    kind !== "closed" &&
    editor.availability("core.field.set", fieldInput("node", id, ["icon"], "service")).available
  );
}
