import type { CommandDefinition } from "@blanco/editor";
import type { JsonValue, Op } from "@blanco/model";
import { INSPECTABLE_TYPES } from "./fab-data";

const attachPhoto = "blanco.fab.attachPhoto";
const addNote = "blanco.fab.addComment";

export const recordCommands: readonly CommandDefinition[] = [attachPhoto, addNote].map((id) => ({
  id,
  describe: () => (id === attachPhoto ? "Attach photo" : "Add comment"),
  availability({ session }, input) {
    const node = target(input);
    const live = session.snapshot().scene.nodes.find((candidate) => candidate.id === node?.id);
    return live && INSPECTABLE_TYPES.includes(live.type)
      ? { available: true }
      : { available: false, reason: "The selected object no longer exists" };
  },
  run(context, input) {
    const { session } = context;
    const args = target(input);
    const live = session.snapshot().scene.nodes.find((candidate) => candidate.id === args?.id);
    if (
      !args ||
      !live ||
      !INSPECTABLE_TYPES.includes(live.type) ||
      typeof args.value !== "string" ||
      !args.value.trim()
    ) {
      return {
        ok: false,
        problem: {
          code: "VALIDATION",
          message: "Invalid comment or photo target",
          requestId: "fab",
          retryable: false,
        },
      };
    }
    const value = args.value;
    let ops: readonly Op[];
    if (id === attachPhoto) {
      ops = [
        { op: "asset.attach", assetId: value },
        { op: "node.assets", id: live.id, assetIds: [...new Set([...live.assetIds, value])] },
        {
          op: "field.set",
          target: "node",
          id: live.id,
          path: ["photos", value],
          value: { assetId: value },
        },
      ];
    } else {
      ops = [
        {
          op: "field.set",
          target: "node",
          id: live.id,
          path: ["comments", context.newId()],
          value: { text: value, x: live.pose.x, y: live.pose.y },
        },
      ];
    }
    const result = session.submit(ops, {
      description: id === attachPhoto ? "Attach photo" : "Add comment",
    });
    return result.ok
      ? { ok: true, value: { affected: result.value.affected, receipt: result.value } }
      : result;
  },
}));

function target(
  input: JsonValue,
): { readonly id: JsonValue | undefined; readonly value: JsonValue | undefined } | undefined {
  if (input && typeof input === "object" && !Array.isArray(input)) {
    return { id: input["id"], value: input["value"] };
  }
}
