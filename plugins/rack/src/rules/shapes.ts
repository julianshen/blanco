import type { SceneNode } from "@blanco/model";
import type { FieldIssue, ShapeDefinition } from "@blanco/rules";
import { positiveUnit, record } from "./data";
function keyed(value: unknown, field: string): boolean {
  return (
    record(value) &&
    Object.entries(value).every(
      ([id, item]) => id.length > 0 && record(item) && typeof item[field] === "string",
    )
  );
}
function validate(node: SceneNode): readonly FieldIssue[] {
  const issues: FieldIssue[] = [];
  const bad = (key: string, message: string): void => {
    issues.push({ path: ["props", key], message });
  };
  if (typeof node.texts["title"] !== "string")
    issues.push({ path: ["texts", "title"], message: "title must be a string" });
  if (!keyed(node.props["photos"], "assetId"))
    bad("photos", "Photos must be keyed by stable id with an assetId");
  if (!keyed(node.props["annotations"], "text"))
    bad("annotations", "Annotations must be keyed by stable id with text");
  if (node.type === "blanco.rack.rack" && !positiveUnit(node.props["capacityU"]))
    bad("capacityU", "Capacity must be a positive safe integer");
  if (node.type === "blanco.rack.equipment") {
    const p = node.props;
    if (!(p["equipmentAssetId"] === null || typeof p["equipmentAssetId"] === "string"))
      bad("equipmentAssetId", "Equipment asset id must be a string or null");
    if (!(p["rackId"] === null || (typeof p["rackId"] === "string" && p["rackId"].length > 0)))
      bad("rackId", "Rack id must be a nonempty string or null");
    if (p["rackId"] === null ? p["startU"] !== null : !positiveUnit(p["startU"]))
      bad("startU", "Mounted equipment needs a positive integer startU; Unassigned needs null");
    if (!positiveUnit(p["heightU"])) bad("heightU", "Height must be a positive safe integer");
    if (!(p["face"] === "front" || p["face"] === "rear" || p["face"] === "both"))
      bad("face", "Face must be front, rear or both");
    if (typeof p["depthGroup"] !== "string") bad("depthGroup", "Depth group must be a string");
  }
  return issues;
}
/** [draft] Rectangular room/rack/equipment views; photos and annotations are stable-id maps. */
function shape(kind: "room" | "rack" | "equipment"): ShapeDefinition {
  return {
    type: `blanco.rack.${kind}`,
    v: 1,
    defaults: () => ({
      pose: {
        x: 0,
        y: 0,
        w: kind === "room" ? 600 : 120,
        h: kind === "room" ? 400 : kind === "rack" ? 300 : 40,
        r: 0,
      },
      props: {
        photos: {},
        annotations: {},
        ...(kind === "rack" ? { capacityU: 42 } : {}),
        ...(kind === "equipment"
          ? {
              equipmentAssetId: null,
              rackId: null,
              startU: null,
              heightU: 1,
              face: "front",
              depthGroup: "default",
            }
          : {}),
      },
      texts: { title: kind },
    }),
    validate,
    migrateOne(node, from) {
      return { ok: true, value: { ...node, v: from + 1 } };
    },
    geometry: {
      bounds: (node) => ({ ...node.pose, x: 0, y: 0, r: 0 }),
      hitTest: (node, p, t) =>
        p.x >= -t && p.x <= node.pose.w + t && p.y >= -t && p.y <= node.pose.h + t,
      ports: (node) => [
        { id: "center", at: { x: node.pose.w / 2, y: node.pose.h / 2 }, accepts: "both" },
      ],
    },
    accessibleName: (node) => `Rack ${kind}: ${node.texts["title"] ?? node.id}`,
    fieldAccess: (path) =>
      kind === "equipment" &&
      (path.length === 0 ||
        ["rackId", "startU", "heightU", "face", "depthGroup"].includes(path[0] ?? ""))
        ? "command-only"
        : "writable",
  };
}
/** [draft] Room node, with stable-id photo and annotation maps. */
export const roomShape: ShapeDefinition = shape("room");
/** [draft] Rack capacity and plan pose; capacity defaults to 42U. */
export const rackShape: ShapeDefinition = shape("rack");
/** [draft] Equipment identity and command-owned mounting metadata. */
export const equipmentShape: ShapeDefinition = shape("equipment");
/** U-07 object registrations. [draft] */
export const rackShapes: readonly ShapeDefinition[] = [roomShape, rackShape, equipmentShape];
