import type { SceneNode } from "@blanco/model";
/** [draft] Rack membership is independent of visual parenting and plan pose. */
export interface RackMount {
  readonly rackId: string;
  readonly startU: number;
  readonly heightU: number;
  readonly face: "front" | "rear" | "both";
  readonly depthGroup: string;
}
export function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
export function positiveUnit(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
export function mounting(node: SceneNode): RackMount | null {
  const { rackId, startU, heightU, face, depthGroup } = node.props;
  return typeof rackId === "string" &&
    rackId.length > 0 &&
    positiveUnit(startU) &&
    positiveUnit(heightU) &&
    (face === "front" || face === "rear" || face === "both") &&
    typeof depthGroup === "string"
    ? { rackId, startU, heightU, face, depthGroup }
    : null;
}
/** [draft] Equal depth groups conflict on intersecting faces; omitted command depth is "default". */
export function facesConflict(a: RackMount, b: RackMount): boolean {
  return (
    a.depthGroup === b.depthGroup && (a.face === "both" || b.face === "both" || a.face === b.face)
  );
}
