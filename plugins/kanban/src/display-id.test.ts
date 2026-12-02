import { expect, it } from "vitest";
import type { SceneNode } from "@blanco/model";
import { kanbanShapes } from "./rules";

const found = kanbanShapes.find(({ type }) => type === "blanco.kanban.card");
if (!found) throw new Error("Missing kanban card shape");
const card: (typeof kanbanShapes)[number] = found;

function cardNode(taskId: string): SceneNode {
  const defaults = card.defaults();
  return {
    id: "card",
    type: card.type,
    v: card.v,
    parentId: "todo",
    order: "a1",
    assetIds: [],
    ...defaults,
    props: { ...defaults.props, taskId },
  };
}

it("R-27: a kanban card display id is its taskId, and a blank taskId has none", () => {
  expect(card.displayId?.(cardNode("TR-46"))).toBe("TR-46");
  expect(card.displayId?.(cardNode(""))).toBeUndefined();
  expect(card.displayId?.(cardNode("   "))).toBeUndefined();
});
