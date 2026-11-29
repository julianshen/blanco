import type { Editor } from "@blanco/editor";
import {
  compareOrder,
  type Id,
  type JsonValue,
  type DomainRunOp,
  type Pose,
  type Scene,
  type SceneNode,
} from "@blanco/model";
import type { FabRulesOptions, FabUnit } from "./rules";
import { nodeUnit, validateFabLayout } from "./rules/rules";
export { nodeClearance, nodeUnit } from "./rules/rules";

export const PLAN = "blanco.fab.plan";
export const AREA = "blanco.fab.area";
export const EQUIPMENT = "blanco.fab.equipment";
export const OBSTACLE = "blanco.fab.obstacle";
export const PATH = "blanco.fab.path";
export const PLACE_EQUIPMENT = "blanco.fab.placeEquipment";
export const INSPECTABLE_TYPES: readonly string[] = [PLAN, AREA, EQUIPMENT, OBSTACLE, PATH];

export function plansOf(scene: Scene): readonly SceneNode[] {
  return scene.nodes.filter((n) => n.type === PLAN).sort(compareOrder);
}

export function equipmentInPlan(scene: Scene, planId: Id): readonly SceneNode[] {
  return scene.nodes
    .filter((n) => n.type === EQUIPMENT && n.props["planId"] === planId)
    .sort(compareOrder);
}

export function nodeName(node: SceneNode): string {
  return node.texts["name"] ?? node.id;
}

export function degreesOf(radians: number): number {
  const deg = Math.round((radians * 180) / Math.PI);
  return ((deg % 360) + 360) % 360;
}

export function placeEquipmentInput(
  planId: Id,
  equipmentId: Id,
  x: number,
  y: number,
  rotation: number,
  unit: FabUnit,
): JsonValue {
  return { planId, equipmentId, x, y, rotation, unit };
}

export function radToDegrees(radians: number): number {
  return radians / (Math.PI / 180);
}

export function snapValue(value: number, enabled: boolean): number {
  return enabled ? Math.round(value / 10) * 10 : value;
}

export function placementOps(
  equipment: SceneNode,
  pose: Pose,
  options: FabRulesOptions,
): readonly [DomainRunOp] {
  const id = equipment.props["planId"];
  const planId = typeof id === "string" ? id : "";
  return [
    {
      op: "domain.run",
      command: PLACE_EQUIPMENT,
      input: placeEquipmentInput(
        planId,
        equipment.id,
        pose.x,
        pose.y,
        radToDegrees(pose.r),
        nodeUnit(equipment, options.defaultUnit),
      ),
    },
  ] as const;
}

export function inspectPlacement(
  scene: Scene,
  equipment: SceneNode,
  pose: Pose,
  options: FabRulesOptions,
): { readonly problem: string | undefined; readonly findings: readonly SceneNode[] } {
  const planId = equipment.props["planId"];
  const nodes = scene.nodes.filter((node) => node.id === planId || node.props["planId"] === planId);
  const before = { ...scene, nodes, edges: [] };
  const next = {
    ...before,
    nodes: nodes.map((node) => (node.id === equipment.id ? { ...node, pose } : node)),
  };
  const issues = validateFabLayout(before, next, options).filter((issue) =>
    issue.pairIds ? issue.pairIds.includes(equipment.id) : issue.path[1] === equipment.id,
  );
  const findings = issues
    .filter((issue) => issue.severity === "warning")
    .flatMap((issue) => {
      const other = nodes.find(
        (node) => node.id !== equipment.id && issue.pairIds?.includes(node.id),
      );
      return other ? [other] : [];
    });
  return { problem: issues.find((issue) => issue.severity !== "warning")?.message, findings };
}

export function findSourceCounterpart(
  scene: Scene,
  node: SceneNode,
  comparePlanId: Id,
): SceneNode | undefined {
  const sourceId = typeof node.props["sourceId"] === "string" ? node.props["sourceId"] : null;
  if (sourceId) {
    const direct = scene.nodes.find(
      (n) => n.id === sourceId && n.type === node.type && n.props["planId"] === comparePlanId,
    );
    if (direct) return direct;
  }
  return scene.nodes.find(
    (n) =>
      n.id !== node.id &&
      n.type === node.type &&
      n.props["planId"] === comparePlanId &&
      (n.props["sourceId"] === node.id || (sourceId !== null && n.props["sourceId"] === sourceId)),
  );
}

export function canEditFab(editor: Editor, id: Id): boolean {
  const kind = editor.session.status().kind;
  return (
    kind !== "opening" &&
    kind !== "closed" &&
    editor.availability("core.field.set", { target: "node", id, path: ["clearance"], value: 0 })
      .available
  );
}

export function canPlaceFab(editor: Editor): boolean {
  const kind = editor.session.status().kind;
  return (
    kind !== "opening" && kind !== "closed" && editor.availability(PLACE_EQUIPMENT, {}).available
  );
}
