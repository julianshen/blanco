import type { Editor } from "@blanco/editor";
import { compareOrder, type Id, type JsonValue, type Scene, type SceneNode } from "@blanco/model";
import { facesConflict, mounting, positiveUnit, type RackMount } from "./rules/data";

export const ROOM = "blanco.rack.room";
export const RACK = "blanco.rack.rack";
export const EQUIPMENT = "blanco.rack.equipment";
export const MOUNT = "blanco.rack.mount";
export const MOVE = "blanco.rack.move";
export const INSPECTABLE_TYPES: readonly string[] = [ROOM, RACK, EQUIPMENT];

export type Face = "front" | "rear" | "both";

export interface SlotRange {
  readonly startU: number;
  readonly endU: number;
  readonly heightU: number;
}

export function roomsOf(scene: Scene): readonly SceneNode[] {
  return scene.nodes.filter((n) => n.type === ROOM).sort(compareOrder);
}

export function racksOf(scene: Scene): readonly SceneNode[] {
  return scene.nodes.filter((n) => n.type === RACK).sort(compareOrder);
}

export function equipmentOf(scene: Scene): readonly SceneNode[] {
  return scene.nodes.filter((n) => n.type === EQUIPMENT).sort(compareOrder);
}

export function nodeTitle(node: SceneNode): string {
  return node.texts["title"] ?? node.id;
}

export function rackCapacity(node: SceneNode): number {
  const cap = node.props["capacityU"];
  return positiveUnit(cap) ? cap : 42;
}

export function equipmentMount(node: SceneNode): RackMount | null {
  return mounting(node);
}

export function mountedInRack(scene: Scene, rackId: Id): readonly SceneNode[] {
  return equipmentOf(scene)
    .filter((n) => equipmentMount(n)?.rackId === rackId)
    .sort((a, b) => {
      const ma = equipmentMount(a)?.startU ?? 0;
      const mb = equipmentMount(b)?.startU ?? 0;
      return mb - ma || compareOrder(a, b);
    });
}

export function unassignedEquipment(scene: Scene): readonly SceneNode[] {
  return equipmentOf(scene).filter((n) => equipmentMount(n) === null);
}

export function hasDualFaceOccupancy(scene: Scene, rackId: Id): boolean {
  const items = mountedInRack(scene, rackId)
    .map((n) => equipmentMount(n))
    .filter((m): m is RackMount => m !== null);
  if (items.some((m) => m.face === "both")) return true;
  const front = items.filter((item) => item.face === "front");
  return items.some(
    (rear) =>
      rear.face === "rear" &&
      front.some(
        (item) =>
          item.startU - rear.startU < rear.heightU && rear.startU - item.startU < item.heightU,
      ),
  );
}

export function availableContiguousSlots(
  scene: Scene,
  rackId: Id,
  face: Face,
  depthGroup = "default",
): readonly SlotRange[] {
  const rack = scene.nodes.find((n) => n.id === rackId && n.type === RACK);
  if (!rack) return [];
  const cap = rackCapacity(rack);
  const probe: RackMount = { rackId, startU: 1, heightU: 1, face, depthGroup };
  const occupied = mountedInRack(scene, rackId)
    .map(equipmentMount)
    .filter((mount): mount is RackMount => mount !== null && facesConflict(mount, probe))
    .sort((a, b) => a.startU - b.startU);
  const ranges: SlotRange[] = [];
  let start = 1;
  for (const mount of occupied) {
    if (mount.startU > start) {
      ranges.push({ startU: start, endU: mount.startU - 1, heightU: mount.startU - start });
    }
    start = Math.max(start, mount.startU + mount.heightU);
  }
  if (start <= cap) ranges.push({ startU: start, endU: cap, heightU: cap - start + 1 });
  return ranges.reverse();
}

export function mountInput(
  equipmentId: Id,
  rackId: Id,
  startU: number,
  heightU: number,
  face: Face,
  depthGroup: string,
): JsonValue {
  return { equipmentId, rackId, startU, heightU, face, depthGroup };
}

export function unmountInput(equipmentId: Id): JsonValue {
  return { equipmentId, rackId: null };
}

export function canEditRack(editor: Editor, id: Id): boolean {
  const kind = editor.session.status().kind;
  return (
    kind !== "opening" &&
    kind !== "closed" &&
    editor.availability("core.field.set", { target: "node", id, path: ["capacityU"], value: 42 })
      .available
  );
}

export function canMountEquipment(editor: Editor): boolean {
  const kind = editor.session.status().kind;
  return kind !== "opening" && kind !== "closed" && editor.availability(MOUNT, {}).available;
}
