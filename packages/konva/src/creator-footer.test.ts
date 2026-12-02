import { expect, it } from "vitest";
import { STICKY_GEOMETRY, type SceneNode } from "@blanco/model";
import { size, type as typography } from "@blanco/theme";
import { nodePaint } from "./painters";

const note: SceneNode = {
  id: "note",
  type: "core.sticky",
  v: 1,
  parentId: null,
  order: "h",
  pose: { x: 36, y: 42, w: 160, h: 160, r: 0 },
  props: { color: "green" },
  texts: { body: "Board text" },
  assetIds: [],
};

it("R-28 G-14: portable sticky geometry agrees with the rendered theme tokens", () => {
  expect(STICKY_GEOMETRY).toEqual({
    edge: size["sticky.size"],
    padding: size["sticky.padding"],
    textSize: typography.note.size,
    lineHeight: typography.note.size * typography.note.lineHeight,
    footerHeight: typography.metadata.size * typography.metadata.lineHeight,
  });
});

it("R-28 G-15: canvas paints a metadata footer only when a creator name is resolved", () => {
  const attributed = { ...note, createdBy: "member" };
  const footer = nodePaint(attributed, "full", "Ian & Yuki").find(
    (paint) => paint.kind === "Text" && paint.attrs["text"] === "Ian & Yuki",
  );
  expect(footer?.attrs).toMatchObject({
    x: size["sticky.padding"],
    fontSize: typography.metadata.size,
  });
  expect(nodePaint(note, "full").filter(({ kind }) => kind === "Text")).toHaveLength(1);
  expect(nodePaint(attributed, "summary", "Ian & Yuki").map(({ kind }) => kind)).toEqual(["Rect"]);
});
