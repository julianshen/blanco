import type { Editor } from "@blanco/editor";
import { compareOrder, type Id, type JsonValue, type Scene, type SceneNode } from "@blanco/model";

export const DEPARTMENT = "blanco.org.department";
export const PERSON = "blanco.org.person";
export const POSITION = "blanco.org.position";
export const REPARENT = "blanco.org.reparent";

export function stringProp(node: SceneNode, key: string): string {
  const value = node.props[key];
  return typeof value === "string" ? value : "";
}

export function managerIdOf(node: SceneNode): Id | null {
  const value = node.props["managerId"];
  return typeof value === "string" ? value : null;
}

export function personIdOf(node: SceneNode): Id | null {
  const value = node.props["personId"];
  return typeof value === "string" ? value : null;
}

export function departmentIdOf(node: SceneNode): Id | null {
  const value = node.props["departmentId"];
  return typeof value === "string" ? value : null;
}

export function positionTitle(node: SceneNode): string {
  return node.texts["title"] ?? "Position";
}

export function positionsOf(scene: Scene): readonly SceneNode[] {
  return scene.nodes.filter((node) => node.type === POSITION).sort(compareOrder);
}

export function departmentsOf(scene: Scene): readonly SceneNode[] {
  return scene.nodes.filter((node) => node.type === DEPARTMENT).sort(compareOrder);
}

export function peopleOf(scene: Scene): readonly SceneNode[] {
  return scene.nodes.filter((node) => node.type === PERSON).sort(compareOrder);
}

export function directReports(scene: Scene, managerId: Id | null): readonly SceneNode[] {
  return positionsOf(scene).filter((node) => managerIdOf(node) === managerId);
}

export function subtreeIds(scene: Scene, rootId: Id): ReadonlySet<Id> {
  const result = new Set<Id>([rootId]);
  const queue: Id[] = [rootId];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) continue;
    for (const report of directReports(scene, current)) {
      if (!result.has(report.id)) {
        result.add(report.id);
        queue.push(report.id);
      }
    }
  }
  return result;
}

export function wouldCreateCycle(scene: Scene, positionId: Id, nextManagerId: Id | null): boolean {
  let cur = nextManagerId;
  const seen = new Set<Id>();
  while (cur) {
    if (cur === positionId) return true;
    if (seen.has(cur)) return true;
    seen.add(cur);
    const node = scene.nodes.find((n) => n.id === cur && n.type === POSITION);
    if (!node) return true;
    cur = managerIdOf(node);
  }
  return false;
}

export function departmentName(scene: Scene, departmentId: Id | null): string {
  if (!departmentId) return "Unassigned";
  const dept = scene.nodes.find((n) => n.id === departmentId && n.type === DEPARTMENT);
  return dept?.texts["name"] ?? departmentId;
}

export function personName(scene: Scene, personId: Id | null): string {
  if (!personId) return "Vacant";
  const person = scene.nodes.find((n) => n.id === personId && n.type === PERSON);
  return person?.texts["name"] ?? personId;
}

export function managerName(scene: Scene, managerId: Id | null): string {
  if (!managerId) return "Top level (no manager)";
  const manager = scene.nodes.find((n) => n.id === managerId && n.type === POSITION);
  return manager ? positionTitle(manager) : managerId;
}

export function fieldInput(id: Id, path: readonly string[], value: JsonValue): JsonValue {
  return { target: "node", id, path: [...path], value };
}

export function reparentInput(positionId: Id, managerId: Id | null, successorId?: Id): JsonValue {
  return successorId === undefined
    ? { positionId, managerId }
    : { positionId, managerId, successorId };
}

export function canEdit(editor: Editor, id: Id): boolean {
  const kind = editor.session.status().kind;
  return (
    kind !== "opening" &&
    kind !== "closed" &&
    editor.availability("core.field.set", fieldInput(id, ["personId"], null)).available
  );
}
