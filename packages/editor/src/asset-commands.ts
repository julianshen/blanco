import { compareOrder, keyBetween } from "@blanco/model";
import type { Op, Pose, Result, SceneNode } from "@blanco/model";
import type { Availability, CommandDefinition, CommandOutcome } from "./contracts";
import { snapPlacement } from "./object-command-data";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isFinitePose(value: unknown): value is Pose {
  if (!isRecord(value)) return false;
  const { x, y, w, h, r } = value;
  return (
    typeof x === "number" &&
    Number.isFinite(x) &&
    typeof y === "number" &&
    Number.isFinite(y) &&
    typeof w === "number" &&
    Number.isFinite(w) &&
    w > 0 &&
    typeof h === "number" &&
    Number.isFinite(h) &&
    h > 0 &&
    typeof r === "number" &&
    Number.isFinite(r)
  );
}

function validationError(message: string): Result<never> {
  return {
    ok: false,
    problem: {
      code: "VALIDATION",
      message,
      requestId: "editor",
      retryable: false,
    },
  };
}

export function createAssetInsertCommand(): CommandDefinition {
  return {
    id: "core.asset.insert",
    describe: () => "Insert image",
    availability({ session }, input): Availability {
      if (
        !isRecord(input) ||
        typeof input["assetId"] !== "string" ||
        input["assetId"].length === 0
      ) {
        return { available: false, reason: "Select an image asset" };
      }
      if (input["pose"] !== undefined && !isFinitePose(input["pose"])) {
        return { available: false, reason: "Invalid image pose" };
      }
      if (session.assets.status(input["assetId"]) !== "ready") {
        return { available: false, reason: "Asset is not ready" };
      }
      return { available: true };
    },
    run(context, input): Result<CommandOutcome> {
      const { session, view } = context;
      if (
        !isRecord(input) ||
        typeof input["assetId"] !== "string" ||
        input["assetId"].length === 0
      ) {
        return validationError("core.asset.insert requires a non-empty assetId");
      }
      if (input["pose"] !== undefined && !isFinitePose(input["pose"])) {
        return validationError("core.asset.insert pose must have finite positive dimensions");
      }
      const assetId = input["assetId"];
      if (session.assets.status(assetId) !== "ready") {
        return {
          ok: false,
          problem: {
            code: "NOT_FOUND",
            message: `Asset ${assetId} is not ready`,
            requestId: "editor",
            retryable: false,
            affected: [assetId],
          },
        };
      }

      const parentId = view.groupPath.at(-1) ?? null;
      const siblings = session
        .snapshot()
        .scene.nodes.filter((n) => n.parentId === parentId)
        .sort(compareOrder);
      const lastOrder = siblings.at(-1)?.order ?? null;
      const orderResult = keyBetween(lastOrder, null);
      const order = orderResult.ok ? orderResult.value : "h";

      const defaultPose = context.shape("core.image")?.defaults().pose ?? {
        x: 0,
        y: 0,
        w: 320,
        h: 240,
        r: 0,
      };
      const pose = input["pose"] ?? defaultPose;
      const nodeId = context.newId();
      const node: SceneNode = {
        id: nodeId,
        type: "core.image",
        v: 1,
        parentId,
        order,
        pose: snapPlacement(context, session.snapshot().scene, "core.image", parentId, pose),
        props: { assetId },
        texts: { alt: "" },
        assetIds: [],
      };
      const ops: Op[] = [
        { op: "asset.attach", assetId },
        { op: "node.add", node },
        { op: "node.assets", id: nodeId, assetIds: [assetId] },
      ];
      const submitted = session.submit(ops, { description: "Insert image" });
      if (!submitted.ok) return submitted;
      return {
        ok: true,
        value: { affected: submitted.value.affected, receipt: submitted.value },
      };
    },
  };
}
