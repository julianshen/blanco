import { expect, it } from "vitest";
import type { SceneNode } from "@blanco/model";
import { color } from "@blanco/theme";
import { nodePaint, edgePaint } from "./painters";
const node: SceneNode = {
  id: "n",
  type: "core.sticky",
  v: 1,
  parentId: null,
  order: "h",
  pose: { x: 0, y: 0, w: 200, h: 200, r: 0 },
  props: { color: "yellow" },
  texts: { body: "hello <world>" },
  assetIds: [],
};
it("arch p7: sticky painters use document text and theme colour; summaries omit text", () => {
  const full = nodePaint(node, "full");
  expect(full.find((p) => p.kind === "Rect")?.attrs["fill"]).toBe(color["sticky.yellow"]);
  expect(full.find((p) => p.kind === "Text")?.attrs["text"]).toBe("hello <world>");
  expect(nodePaint(node, "summary").some((p) => p.kind === "Text")).toBe(false);
});
it("arch p6: unknown shapes use a dashed named placeholder", () => {
  const paints = nodePaint({ ...node, type: "unknown.shape" }, "placeholder");
  expect(paints.find((p) => p.kind === "Rect")?.attrs["dash"]).toEqual([4, 4]);
  expect(paints.find((p) => p.kind === "Text")?.attrs["text"]).toBe("unknown.shape");
});
it("E-04: core connector arrows use their declared string values", () => {
  const paints = edgePaint(
    {
      id: "e",
      type: "core.connector",
      v: 1,
      order: "h",
      a: { kind: "point", x: 0, y: 0 },
      b: { kind: "point", x: 20, y: 30 },
      props: { startArrow: "arrow", endArrow: "arrow" },
      texts: { label: "edge" },
    },
    { x: 0, y: 0 },
    { x: 20, y: 30 },
    "full",
  );
  expect(paints[0]?.kind).toBe("Arrow");
  expect(paints[0]?.attrs).toMatchObject({ pointerAtBeginning: true, pointerAtEnding: true });
});
