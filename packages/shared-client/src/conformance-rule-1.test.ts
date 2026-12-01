import { expect, it } from "vitest";
import type { Result, Scene, SceneNode } from "@blanco/model";
import { coreRules, coreShapes, createRuleSet } from "@blanco/rules";
import type { TextBinding } from "@blanco/session";
import { createSharedAdapter } from "./index";
import { createAuthority } from "./testing/authority";

function must<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.problem.message);
  return result.value;
}

function append(binding: TextBinding, suffix: string) {
  const end = binding.anchorAt(binding.read().length);
  return must(binding.replace(end, end, suffix));
}

it("hard rule 1, R-12: checkpoint and ordered text edits keep two fields on one node separate", async () => {
  const rect = coreShapes.find(({ type }) => type === "core.rect");
  if (!rect) throw new Error("Missing core rectangle");
  const node: SceneNode = {
    ...rect.defaults(),
    id: "card",
    type: "core.rect",
    v: 1,
    order: "h",
    parentId: null,
    assetIds: [],
    texts: { label: "Label", detail: "Detail" },
  };
  const scene: Scene = {
    format: "blanco",
    version: 1,
    id: "room",
    title: "Room",
    nodes: [node],
    edges: [],
    assets: [],
  };
  const rules = must(createRuleSet({ shapes: coreShapes, rules: [coreRules] }));
  const authority = createAuthority(scene, rules);
  const writer = must(
    await createSharedAdapter(authority.options("writer")).open({ boardId: "room" }),
  );
  await authority.flush();
  const labelAt = { nodeId: node.id, field: "label" };
  const detailAt = { nodeId: node.id, field: "detail" };
  const label = writer.text(labelAt);
  const detail = writer.text(detailAt);

  try {
    const first = append(label, "!");
    await authority.flush();
    expect(must(await first.settled).outcome).toBe("applied");

    const reader = must(
      await createSharedAdapter(authority.options("reader")).open({ boardId: "room" }),
    );
    try {
      await authority.flush();
      expect(reader.snapshot()).toMatchObject({
        seq: 1,
        scene: { nodes: [{ texts: { label: "Label!", detail: "Detail" } }] },
      });

      // This edit refers to the character inserted before the reader joined.
      const second = append(label, "?");
      await authority.flush();
      expect(must(await second.settled).outcome).toBe("applied");
      expect(reader.snapshot()).toMatchObject({
        seq: 2,
        scene: { nodes: [{ texts: { label: "Label!?", detail: "Detail" } }] },
      });

      const third = append(detail, ".");
      await authority.flush();
      expect(must(await third.settled).outcome).toBe("applied");
      expect(reader.snapshot().seq).toBe(3);
      expect(reader.snapshot().scene).toEqual({
        ...scene,
        nodes: [{ ...node, texts: { label: "Label!?", detail: "Detail." } }],
      });
      expect(authority.accepted.map(({ ops }) => ops.map(({ op }) => op))).toEqual([
        ["text.edit"],
        ["text.edit"],
        ["text.edit"],
      ]);
    } finally {
      await reader.close();
    }
  } finally {
    label.release();
    detail.release();
    await writer.close();
  }
});
