import { expect, it } from "vitest";
import type { SceneNode } from "@blanco/model";
import { nodePaint } from "./painters";
import { wrapText } from "./text-wrap";

function sticky(body: string, w = 100): SceneNode {
  return {
    id: "sticky",
    type: "core.sticky",
    v: 1,
    parentId: null,
    order: "h",
    pose: { x: 0, y: 0, w, h: 160, r: 0 },
    props: { color: "yellow" },
    texts: { body },
    assetIds: [],
  };
}

const textOf = (body: string, w = 100): string => {
  const paint = nodePaint(sticky(body, w), "full").find((item) => item.kind === "Text");
  return String(paint?.attrs["text"]);
};

const labelOf = (label: string, w = 100): string => {
  const paint = nodePaint(
    { ...sticky(label, w), type: "core.rect", texts: { label } },
    "full",
  ).find((item) => item.kind === "Text");
  return String(paint?.attrs["text"]);
};

it("R-28 G-09: a two-word label wraps between words on the canvas", () => {
  expect(textOf("Alpha beta")).toBe("Alpha\nbeta");
});

it("R-28 G-09: a two-word label wraps between words on a core shape", () => {
  expect(labelOf("Alpha beta")).toBe("Alpha\nbeta");
});

it("R-28 G-09: a single word wider than the line still breaks", () => {
  const lines = wrapText("Extraordinary", 50, 14);
  expect(lines.length).toBeGreaterThan(1);
  expect(lines.join("")).toBe("Extraordinary");
});

it("R-28 G-09: Chinese text wraps per character", () => {
  expect(wrapText("中文文字", 20, 14)).toEqual(["中", "文", "文", "字"]);
});
