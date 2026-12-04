import { expect, it } from "vitest";
import { createEditor } from "./create-editor";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";

function setup(x: number, y: number) {
  const control = createFakeSession({
    scene: makeScene([
      makeNode("frame", { type: "core.section", pose: { x: 400, y: 200, w: 350, h: 250, r: 0 } }),
      makeNode("occupied", {
        type: "core.rect",
        parentId: "frame",
        pose: { x: 0, y: 32, w: 100, h: 60, r: 0 },
        props: { fill: null, stroke: "border.strong" },
      }),
      makeNode("move", {
        type: "core.rect",
        pose: { x, y, w: 90, h: 60, r: 0 },
        props: { fill: null, stroke: "border.strong" },
      }),
    ]),
  });
  const editor = createEditor(control.session, { plugins: [], newId: () => "unused" });
  return { editor, submitted: control.submitted };
}

it("G-19: reparenting preserves a position already inside the frame", () => {
  const { editor, submitted } = setup(550, 250);
  expect(editor.execute("core.node.moveToFrame", { id: "move", parent: "frame" }, "menu").ok).toBe(
    true,
  );
  expect(submitted[0]?.ops).toMatchObject([
    { op: "node.place", id: "move", parentId: "frame", pose: { x: 150, y: 50 } },
  ]);
  editor.dispose();
});

it("G-19: the first available row skips occupied children and puts pose and parent in one operation", () => {
  const { editor, submitted } = setup(20, 20);
  expect(editor.execute("core.node.moveToFrame", { id: "move", parent: "frame" }, "menu").ok).toBe(
    true,
  );
  expect(submitted).toHaveLength(1);
  expect(submitted[0]?.ops).toMatchObject([
    { op: "node.place", id: "move", parentId: "frame", pose: { x: 100, y: 32 } },
  ]);
  editor.dispose();
});
