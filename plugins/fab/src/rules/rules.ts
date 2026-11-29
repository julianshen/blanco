import type { Id, JsonValue, Op, Point, Pose, Result, Scene, SceneNode } from "@blanco/model";
import type { DomainRules, FieldIssue, RuleContext, RulePlan } from "@blanco/rules";
import { fabShapes } from "./shapes";

export type FabUnit = "mm" | "m" | "in" | "ft";

export interface FabRulesOptions {
  readonly ruleVersion?: string;
  readonly defaultUnit?: FabUnit;
  readonly defaultClearanceMm?: number;
}

const UNIT_TO_MM: Record<FabUnit, number> = {
  mm: 1,
  m: 1000,
  in: 25.4,
  ft: 304.8,
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function isUnit(v: unknown): v is FabUnit {
  return v === "mm" || v === "m" || v === "in" || v === "ft";
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function failure(
  code: "VALIDATION" | "NOT_FOUND" | "RULE_VIOLATION" | "PERMISSION_DENIED",
  message: string,
  affected?: readonly Id[],
): Result<never> {
  return {
    ok: false,
    problem: {
      code,
      message,
      requestId: "fab",
      retryable: false,
      ...(affected ? { affected } : {}),
    },
  };
}

export function nodeUnit(node: SceneNode, fallback: FabUnit = "mm"): FabUnit {
  const u = node.props["unit"];
  return isUnit(u) ? u : fallback;
}

export function nodeClearance(node: SceneNode, options: FabRulesOptions = {}): number {
  const clearance = node.props["clearance"];
  return isFiniteNum(clearance)
    ? clearance
    : (options.defaultClearanceMm ?? 0) / UNIT_TO_MM[nodeUnit(node, options.defaultUnit)];
}

function toMmPose(pose: Pose, unit: FabUnit, padUnits = 0): Pose {
  const factor = UNIT_TO_MM[unit];
  return {
    x: (pose.x - padUnits) * factor,
    y: (pose.y - padUnits) * factor,
    w: (pose.w + padUnits * 2) * factor,
    h: (pose.h + padUnits * 2) * factor,
    r: pose.r,
  };
}

function obbCorners(pose: Pose): readonly Point[] {
  const cx = pose.x + pose.w / 2;
  const cy = pose.y + pose.h / 2;
  const hw = pose.w / 2;
  const hh = pose.h / 2;
  const cos = Math.cos(pose.r);
  const sin = Math.sin(pose.r);
  const rot = (dx: number, dy: number): Point => ({
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos,
  });
  return [rot(-hw, -hh), rot(hw, -hh), rot(hw, hh), rot(-hw, hh)];
}

function obbAxes(pose: Pose): readonly Point[] {
  const cos = Math.cos(pose.r);
  const sin = Math.sin(pose.r);
  return [
    { x: cos, y: sin },
    { x: -sin, y: cos },
  ];
}

function project(corners: readonly Point[], axis: Point): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const c of corners) {
    const p = c.x * axis.x + c.y * axis.y;
    if (p < min) min = p;
    if (p > max) max = p;
  }
  return { min, max };
}

function obbIntersects(a: Pose, b: Pose): boolean {
  const ca = obbCorners(a);
  const cb = obbCorners(b);
  const axes = [...obbAxes(a), ...obbAxes(b)];
  const eps = 1e-6;
  for (const axis of axes) {
    const pa = project(ca, axis);
    const pb = project(cb, axis);
    if (pa.max <= pb.min + eps || pb.max <= pa.min + eps) return false;
  }
  return true;
}

function isSpatialFabNode(node: SceneNode): boolean {
  return (
    node.type === "blanco.fab.equipment" ||
    node.type === "blanco.fab.obstacle" ||
    node.type === "blanco.fab.path"
  );
}

const PLUGIN_ID = "blanco.fab";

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
      const supported = collection === "nodes" && fabShapes.some((shape) => shape.type === type);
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

interface FabLayoutIssue extends FieldIssue {
  readonly pairIds?: readonly [Id, Id];
}

/** Classify Fab layout with the same units, envelopes and severity for UI review and authority. */
export function validateFabLayout(
  beforeScene: Scene,
  next: Scene,
  options: FabRulesOptions,
): readonly FabLayoutIssue[] {
  const issues: FabLayoutIssue[] = namespaceIssues(beforeScene, next);
  const plans = new Set(next.nodes.filter((n) => n.type === "blanco.fab.plan").map((n) => n.id));
  const originalPlans = new Set(
    beforeScene.nodes.filter((n) => n.type === "blanco.fab.plan").map((n) => n.id),
  );
  interface Layout {
    node: SceneNode;
    footprint: Pose;
    envelope: Pose;
  }
  const byPlan = new Map<Id, Layout[]>();
  const previous = new Map(beforeScene.nodes.map((n) => [n.id, n]));
  for (const node of next.nodes) {
    const spatial = isSpatialFabNode(node);
    if (!spatial && node.type !== "blanco.fab.area") continue;
    const planId = node.props["planId"];
    if (typeof planId !== "string" || !plans.has(planId)) {
      issues.push({
        path: ["nodes", node.id, "props", "planId"],
        message: "Fab object must belong to an existing plan",
      });
      continue;
    }
    const before = previous.get(node.id);
    // [draft] A valid existing membership is immutable; creation chooses a plan.
    const previousPlan = before?.props["planId"];
    if (
      typeof previousPlan === "string" &&
      originalPlans.has(previousPlan) &&
      previousPlan !== planId
    ) {
      issues.push({
        path: ["nodes", node.id, "props", "planId"],
        message: "Fab object cannot change plans",
      });
    }
    if (!spatial) continue;
    // [draft] Footprints are top-level in plan coordinates. A generic parent could move
    // the footprint without invoking Fab validation.
    if (node.parentId !== null) {
      issues.push({
        path: ["nodes", node.id, "parentId"],
        message: "Fab footprints must use top-level plan coordinates",
      });
      continue;
    }
    const unit = nodeUnit(node, options.defaultUnit);
    const clearance = node.type === "blanco.fab.equipment" ? nodeClearance(node, options) : 0;
    const footprint = toMmPose(node.pose, unit);
    const envelope = toMmPose(node.pose, unit, clearance);
    // Leave headroom for corner construction and two-term axis projection.
    if (
      clearance < 0 ||
      [footprint, envelope].some((pose) =>
        Object.values(pose).some(
          (n: number) => !Number.isFinite(n) || Math.abs(n) > Number.MAX_VALUE / 16,
        ),
      )
    ) {
      issues.push({
        path: ["nodes", node.id, "pose"],
        message: "Fab footprint or clearance exceeds the supported numeric range",
      });
      continue;
    }
    const items = byPlan.get(planId) ?? [];
    items.push({ node, footprint, envelope });
    byPlan.set(planId, items);
  }

  for (const items of byPlan.values()) {
    for (const [i, a] of items.entries()) {
      for (const b of items.slice(i + 1)) {
        // [draft] Routes may intersect one another. Existing hard footprint checks
        // still apply to pairs involving equipment or obstacles.
        if (a.node.type === "blanco.fab.path" && b.node.type === "blanco.fab.path") continue;
        const path = ["nodes", a.node.id, "pose"];
        const pair = `${a.node.id} and ${b.node.id}`;
        if (obbIntersects(a.footprint, b.footprint)) {
          issues.push({
            path,
            pairIds: [a.node.id, b.node.id],
            message: `Hard overlap between ${pair}`,
          });
        } else if (obbIntersects(a.envelope, b.envelope)) {
          issues.push({
            path,
            pairIds: [a.node.id, b.node.id],
            message: `Clearance intrusion between ${pair}`,
            severity: "warning",
          });
        }
      }
    }
  }

  return issues;
}

/** U-08 product p21 / arch p21. [draft] Pure semiconductor fab layout rules. */
export function createFabRules(options: FabRulesOptions = {}): DomainRules {
  const ruleVersion = options.ruleVersion ?? "1.0.0";
  const defaultUnit = options.defaultUnit ?? "mm";

  return {
    pluginId: PLUGIN_ID,
    version: ruleVersion,

    authorizeAndExpand(context: RuleContext, command: string, input: JsonValue): Result<RulePlan> {
      if (context.role === "viewer" || context.role === "commenter") {
        return failure("PERMISSION_DENIED", "Role cannot place fab equipment");
      }
      if (command !== "blanco.fab.placeEquipment") {
        return failure("NOT_FOUND", `Unknown fab command ${command}`);
      }
      if (!isRecord(input) || Object.keys(input).length !== 6) {
        return failure("VALIDATION", "Invalid placeEquipment input");
      }

      const planId = input["planId"];
      const equipmentId = input["equipmentId"];
      const x = input["x"];
      const y = input["y"];
      const rotation = input["rotation"];
      const unit = input["unit"];

      if (
        typeof planId !== "string" ||
        planId.length === 0 ||
        typeof equipmentId !== "string" ||
        equipmentId.length === 0 ||
        !isFiniteNum(x) ||
        !isFiniteNum(y) ||
        !isFiniteNum(rotation) ||
        !isUnit(unit)
      ) {
        return failure("VALIDATION", "Invalid placeEquipment input");
      }

      const plan = context.scene.nodes.find((n) => n.id === planId);
      if (plan?.type !== "blanco.fab.plan") {
        return failure("NOT_FOUND", `Unknown fab plan ${planId}`, [planId]);
      }
      const equipment = context.scene.nodes.find((n) => n.id === equipmentId);
      if (equipment?.type !== "blanco.fab.equipment") {
        return failure("NOT_FOUND", `Unknown fab equipment ${equipmentId}`, [equipmentId]);
      }
      if (equipment.props["planId"] !== planId) {
        return failure("RULE_VIOLATION", "Equipment does not belong to target plan", [
          equipmentId,
          planId,
        ]);
      }

      const radians = rotation * (Math.PI / 180);
      // The unit labels the input coordinates. The stored unit also labels the footprint and envelope.
      const factor = UNIT_TO_MM[unit] / UNIT_TO_MM[nodeUnit(equipment, defaultUnit)];
      const ops: Op[] = [
        {
          op: "node.place",
          id: equipment.id,
          parentId: equipment.parentId,
          order: equipment.order,
          pose: { ...equipment.pose, x: x * factor, y: y * factor, r: radians },
        },
      ];

      return { ok: true, value: { ops, privateWrites: [], warnings: [] } };
    },

    validateFinal(context, next) {
      return validateFabLayout(context.scene, next, options).map((issue) => ({
        path: issue.path,
        message: issue.message,
        ...(issue.severity ? { severity: issue.severity } : {}),
      }));
    },

    onTargetRemoved() {
      return "free-endpoint";
    },
  };
}
