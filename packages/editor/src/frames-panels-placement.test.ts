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

it("N7: a converted position that covers a member is re-placed in free space", () => {
  // The move node's converted frame position overlaps the occupied member, so the placement
  // must scan instead of keeping it.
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
        pose: { x: 410, y: 232, w: 90, h: 60, r: 0 },
        props: { fill: null, stroke: "border.strong" },
      }),
    ]),
  });
  const editor = createEditor(control.session, { plugins: [], newId: () => "unused" });
  const { submitted } = control;
  const result = editor.execute("core.node.moveToFrame", { id: "move", parent: "frame" }, "menu");
  expect(result.ok).toBe(true);
  const op = submitted[0]?.ops.find((candidate) => candidate.op === "node.place");
  expect(op).toMatchObject({ op: "node.place", id: "move", parentId: "frame" });
  const pose = (op as { pose: { x: number; y: number; w: number; h: number } }).pose;
  expect(pose.x).toBeGreaterThanOrEqual(0);
  expect(pose.y).toBeGreaterThanOrEqual(16);
  expect(pose.x + pose.w).toBeLessThanOrEqual(350);
  expect(pose.y + pose.h).toBeLessThanOrEqual(250);
  const overlaps = pose.x < 100 && 0 < pose.x + pose.w && pose.y < 92 && 32 < pose.y + pose.h;
  expect(overlaps).toBe(false);
  editor.dispose();
});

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

it("G-19, M4, P19: the first available row sits at the frame top-left inner padding without an empty top band", () => {
  const { editor, submitted } = setup(20, 20);
  expect(editor.execute("core.node.moveToFrame", { id: "move", parent: "frame" }, "menu").ok).toBe(
    true,
  );
  expect(submitted).toHaveLength(1);
  // Content area starts at inset 16 (section title is outside), with a 24-unit gap past the member.
  expect(submitted[0]?.ops).toMatchObject([
    { op: "node.place", id: "move", parentId: "frame", pose: { x: 124, y: 16 } },
  ]);
  editor.dispose();
});
