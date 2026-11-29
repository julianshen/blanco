import type { JsonValue, Op, Result, Scene } from "@blanco/model";
import type { DomainRules, FieldIssue, RulePlan } from "@blanco/rules";
import { facesConflict, mounting, positiveUnit, record } from "./data";
import { rackShapes } from "./shapes";
function failure(
  code: "VALIDATION" | "NOT_FOUND" | "PERMISSION_DENIED",
  message: string,
): Result<never> {
  return { ok: false, problem: { code, message, requestId: "rack", retryable: false } };
}
function validateScene(scene: Scene): readonly FieldIssue[] {
  const issues: FieldIssue[] = [];
  const byId = new Map(scene.nodes.map((n) => [n.id, n]));
  const mounted: { id: string; mount: NonNullable<ReturnType<typeof mounting>> }[] = [];
  for (const node of scene.nodes) {
    const shape = rackShapes.find((s) => s.type === node.type);
    if (!shape) continue;
    for (const issue of shape.validate(node))
      issues.push({ ...issue, path: ["nodes", node.id, ...issue.path] });
    if (node.type !== "blanco.rack.equipment") continue;
    const mount = mounting(node);
    if (!mount) continue;
    const rack = byId.get(mount.rackId),
      capacity = rack?.props["capacityU"];
    if (rack?.type !== "blanco.rack.rack" || !positiveUnit(capacity)) {
      issues.push({
        path: ["nodes", node.id, "props", "rackId"],
        message: "Mount must reference a rack with valid capacity",
      });
      continue;
    }
    if (mount.startU > capacity || mount.heightU > capacity - mount.startU + 1) {
      issues.push({
        path: ["nodes", node.id, "props", "startU"],
        message: "Equipment extends outside rack capacity",
      });
      continue;
    }
    for (const prior of mounted) {
      const m = prior.mount;
      if (
        m.rackId === mount.rackId &&
        facesConflict(m, mount) &&
        m.startU <= mount.startU + mount.heightU - 1 &&
        mount.startU <= m.startU + m.heightU - 1
      )
        issues.push({
          path: ["nodes", node.id, "props", "startU"],
          message: `Rack units conflict with equipment ${prior.id}`,
        });
    }
    mounted.push({ id: node.id, mount });
  }
  return issues;
}
const PLUGIN_ID = "blanco.rack";

function namespaceIssues(before: Scene, next: Scene): FieldIssue[] {
  const owned = (type: string): boolean => type.startsWith(`${PLUGIN_ID}.`);
  const originalTypes = new Map(
    [...before.nodes, ...before.edges].map(({ id, type }) => [id, type]),
  );
  const issues: FieldIssue[] = [];
  for (const collection of ["nodes", "edges"] as const) {
    for (const { id, type } of next[collection]) {
      const previous = originalTypes.get(id);
      // [draft] No type conversion is defined for this plugin. Keep the existing representation.
      if (previous !== undefined && previous !== type && (owned(previous) || owned(type))) {
        issues.push({
          path: [collection, id, "type"],
          message: "Cannot change a plugin object's type in place",
        });
      }
      if (!owned(type)) continue;
      const supported = collection === "nodes" && rackShapes.some((shape) => shape.type === type);
      if (!supported) {
        issues.push({
          path: [collection, id, "type"],
          message: `Unsupported ${PLUGIN_ID} type ${type}`,
        });
      }
    }
  }
  return issues;
}

/** U-07 product p20 / arch p21. [draft] Mount fields are command-only flat props;
 * null rackId/startU denotes Unassigned. Depth groups conflict by equality.
 * Rejected claims leave the input scene unchanged, including an unassigned contender.
 */
export function createRackRules(): DomainRules {
  return {
    pluginId: PLUGIN_ID,
    version: "1.0.0",
    authorizeAndExpand(context, command, input: JsonValue): Result<RulePlan> {
      if (context.role === "viewer" || context.role === "commenter") {
        return failure("PERMISSION_DENIED", "Role cannot edit rack layout");
      }
      if (command === "blanco.rack.move") {
        // [draft] Plan placement edits only the rack's position in its parent's coordinates.
        if (!record(input) || Object.keys(input).length !== 3) {
          return failure("VALIDATION", "Invalid rack position");
        }
        const { rackId, x, y } = input;
        if (
          typeof rackId !== "string" ||
          typeof x !== "number" ||
          typeof y !== "number" ||
          !Number.isFinite(x) ||
          !Number.isFinite(y)
        ) {
          return failure("VALIDATION", "Invalid rack position");
        }
        const rack = context.scene.nodes.find((node) => node.id === rackId);
        if (rack?.type !== "blanco.rack.rack") return failure("NOT_FOUND", "Unknown rack");
        return {
          ok: true,
          value: {
            ops: [
              {
                op: "node.place",
                id: rack.id,
                parentId: rack.parentId,
                order: rack.order,
                pose: { ...rack.pose, x, y },
              },
            ],
            privateWrites: [],
            warnings: [],
          },
        };
      }
      if (command !== "blanco.rack.mount") return failure("NOT_FOUND", "Unknown rack command");
      if (
        !record(input) ||
        typeof input["equipmentId"] !== "string" ||
        !input["equipmentId"].length
      )
        return failure("VALIDATION", "Invalid equipment id");
      const rackId = input["rackId"];
      const allowed =
        rackId === null
          ? ["equipmentId", "rackId"]
          : ["equipmentId", "rackId", "startU", "heightU", "face", "depthGroup"];
      if (Object.keys(input).some((k) => !allowed.includes(k)))
        return failure("VALIDATION", "Unknown mount input property");
      if (
        rackId !== null &&
        (typeof rackId !== "string" ||
          !rackId.length ||
          !positiveUnit(input["startU"]) ||
          !positiveUnit(input["heightU"]) ||
          !(input["face"] === "front" || input["face"] === "rear" || input["face"] === "both") ||
          (input["depthGroup"] !== undefined && typeof input["depthGroup"] !== "string"))
      )
        return failure("VALIDATION", "Invalid rack slot");
      const equipment = context.scene.nodes.find((n) => n.id === input["equipmentId"]);
      if (equipment?.type !== "blanco.rack.equipment")
        return failure("NOT_FOUND", "Unknown equipment");
      if (
        rackId !== null &&
        context.scene.nodes.find((n) => n.id === rackId)?.type !== "blanco.rack.rack"
      )
        return failure("NOT_FOUND", "Unknown rack");
      const fields: Record<string, JsonValue> =
        rackId === null
          ? { rackId: null, startU: null }
          : {
              rackId,
              startU: input["startU"] as number,
              heightU: input["heightU"] as number,
              face: input["face"] as string,
              depthGroup: (input["depthGroup"] as string | undefined) ?? "default",
            };
      const ops: Op[] = Object.entries(fields).map(([key, value]) => ({
        op: "field.set",
        target: "node",
        id: equipment.id,
        path: [key],
        value,
      }));
      return { ok: true, value: { ops, privateWrites: [], warnings: [] } };
    },
    validateFinal: (context, next) => [
      ...namespaceIssues(context.scene, next),
      ...validateScene(next),
    ],
    onTargetRemoved: () => "free-endpoint",
  };
}
/** Unique U across faces/depth groups, not summed equipment heights. [U-07 product p20]
 * [draft] Returns null for a missing rack or an invalid rack placement scene.
 */
export function rackUtilization(
  scene: Scene,
  rackId: string,
): { readonly usedU: number; readonly capacityU: number; readonly percent: number } | null {
  const rack = scene.nodes.find((n) => n.id === rackId),
    capacity = rack?.props["capacityU"];
  if (rack?.type !== "blanco.rack.rack" || !positiveUnit(capacity) || validateScene(scene).length)
    return null;
  const intervals = scene.nodes
    .filter((n) => n.type === "blanco.rack.equipment")
    .flatMap((n) => {
      const m = mounting(n);
      return m?.rackId === rackId ? [[m.startU, m.startU + m.heightU - 1] as const] : [];
    })
    .sort((a, b) => a[0] - b[0]);
  let usedU = 0,
    end = 0;
  for (const [start, last] of intervals) {
    if (last > end) {
      usedU += last - Math.max(end, start - 1);
      end = last;
    }
  }
  return { usedU, capacityU: capacity, percent: Math.round((usedU / capacity) * 100) };
}
