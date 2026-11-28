import type { Editor } from "@blanco/editor";
import {
  compareOrder,
  type Id,
  type JsonValue,
  type Scene,
  type SceneEdge,
  type SceneNode,
} from "@blanco/model";

export const LANE = "blanco.flow.lane";
export const ACTIVITY = "blanco.flow.activity";
export const DECISION = "blanco.flow.decision";
export const END = "blanco.flow.end";
export const EDGE = "blanco.flow.edge";
export const INSERT_STEP = "blanco.flow.insertStep";
export const SET_LANE = "blanco.flow.setLane";
export const STEP_TYPES: readonly string[] = [ACTIVITY, DECISION, END];

export function isStep(node: SceneNode | undefined): node is SceneNode {
  return node !== undefined && STEP_TYPES.includes(node.type);
}

export function isLane(node: SceneNode | undefined): node is SceneNode {
  return node?.type === LANE;
}

export function stepLabel(node: SceneNode): string {
  return node.texts["label"] ?? node.type.replace("blanco.flow.", "");
}

export function laneTitle(node: SceneNode): string {
  return node.texts["title"] ?? "Lane";
}

export function laneIdOf(node: SceneNode): Id | null {
  const v = node.props["laneId"];
  return typeof v === "string" ? v : null;
}

export function responsibleRoleOf(node: SceneNode): string {
  const v = node.props["responsibleRole"];
  return typeof v === "string" ? v : "";
}

export function lanesOf(scene: Scene): readonly SceneNode[] {
  return scene.nodes.filter((n) => n.type === LANE).sort(compareOrder);
}

export function stepsOf(scene: Scene, laneId?: Id | null): readonly SceneNode[] {
  return scene.nodes
    .filter((n) => {
      if (!STEP_TYPES.includes(n.type)) return false;
      if (laneId === undefined) return true;
      return laneIdOf(n) === laneId;
    })
    .sort(compareOrder);
}

export function flowEdgesOf(scene: Scene): readonly SceneEdge[] {
  return scene.edges.filter((e) => e.type === EDGE);
}

export function outgoingEdges(scene: Scene, nodeId: Id): readonly SceneEdge[] {
  return flowEdgesOf(scene).filter((e) => e.a.kind === "bound" && e.a.target === nodeId);
}

export function incomingEdges(scene: Scene, nodeId: Id): readonly SceneEdge[] {
  return flowEdgesOf(scene).filter((e) => e.b.kind === "bound" && e.b.target === nodeId);
}

export function edgeCondition(edge: SceneEdge): string {
  const v = edge.texts["condition"] ?? edge.props["condition"];
  return typeof v === "string" ? v : "";
}

export function targetLabel(scene: Scene, edge: SceneEdge): string {
  const endpoint = edge.b;
  if (endpoint.kind !== "bound") return "Unconnected";
  const node = scene.nodes.find((n) => n.id === endpoint.target);
  return node ? stepLabel(node) : endpoint.target;
}

export function decisionWarnings(scene: Scene, decision: SceneNode): readonly string[] {
  if (decision.type !== DECISION) return [];
  const warnings: string[] = [];
  const outgoing = outgoingEdges(scene, decision.id);
  const incoming = incomingEdges(scene, decision.id);
  if (incoming.length === 0 || outgoing.length === 0) {
    warnings.push("Decision has unconnected branch");
  }
  for (const edge of outgoing) {
    if (edge.b.kind !== "bound") {
      warnings.push("Decision has unconnected branch");
    }
    if (edgeCondition(edge).trim() === "") {
      warnings.push("Decision branch label is missing");
    }
  }
  return [...new Set(warnings)];
}

export function fieldInput(
  target: "node" | "edge",
  id: Id,
  path: readonly string[],
  value: JsonValue,
): JsonValue {
  return { target, id, path: [...path], value };
}

export function setLaneInput(nodeId: Id, laneId: Id | null): JsonValue {
  return { nodeId, laneId };
}

export function insertStepInput(
  edgeId: Id,
  stepId: Id,
  newEdgeId: Id,
  laneId: Id | null = null,
  kind: "activity" | "decision" | "end" = "activity",
): JsonValue {
  return { edgeId, stepId, newEdgeId, laneId, kind };
}

export function canEdit(editor: Editor, id: Id): boolean {
  const kind = editor.session.status().kind;
  return (
    kind !== "opening" &&
    kind !== "closed" &&
    editor.availability("core.field.set", fieldInput("node", id, ["laneId"], null)).available
  );
}
