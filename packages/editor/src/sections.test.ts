import { expect, it } from "vitest";
import { createEditor } from "./create-editor";
import { sectionGroups } from "./sections";
import { createFakeSession, createTestId, makeNode, makeScene } from "./test-fake-session";

const section = (id: string, x: number, y: number) =>
  makeNode(id, { type: "core.section", pose: { x, y, w: 180, h: 100, r: 0 } });

it("E-06 Q-03: groups by nearest section and sorts sections by position then ID", () => {
  const outside = makeNode("outside");
  const parent = makeNode("parent", { parentId: "a" });
  const nested = makeNode("nested", { parentId: parent.id });
  const input = [
    section("b", 0, 0),
    section("bottom", -100, 30),
    outside,
    section("a", 0, 0),
    section("right", 80, 0),
    nested,
    parent,
  ];
  const groups = sectionGroups(makeScene(input));
  expect(
    groups.map(({ section: item, objects }) => [item?.id ?? null, objects.map(({ id }) => id)]),
  ).toEqual([
    ["a", ["nested", "parent"]],
    ["b", []],
    ["right", []],
    ["bottom", []],
    [null, ["outside"]],
  ]);
});

it("E-06: presentation keeps a per-editor ID cursor through deletion and restores the saved view without writes", () => {
  const first = section("first", 20, 0);
  const second = section("second", 20, 200);
  const third = section("third", 20, 400);
  const fake = createFakeSession({
    scene: makeScene([third, first, second]),
    role: "viewer",
    status: { kind: "read-only", reason: "role" },
  });
  const create = () => createEditor(fake.session, { newId: createTestId(), plugins: [] });
  const left = create();
  const right = create();
  try {
    left.setViewport({ width: 600, height: 400 });
    left.execute(
      "core.view.set",
      { camera: { zoom: 1, offsetX: 112, offsetY: 32 }, selection: [first.id] },
      "host",
    );
    const before = left.view();
    expect(left.execute("core.sections.present", { action: "start" }, "menu").ok).toBe(true);
    expect(left.view().presentation?.id).toBe(first.id);
    expect(left.view().camera).not.toEqual(before.camera);
    expect(right.view().presentation).toBeNull();
    expect(left.execute("core.sections.present", { action: "next" }, "keyboard").ok).toBe(true);
    expect(left.view().presentation?.id).toBe(second.id);
    fake.emitScene(makeScene([first, third]));
    expect(left.view().presentation?.id).toBe(third.id);
    left.execute("core.sections.present", { action: "previous" }, "keyboard");
    expect(left.view().presentation?.id).toBe(first.id);
    left.execute("core.sections.present", { action: "exit" }, "menu");
    expect(left.view()).toEqual(before);
    expect(left.availability("core.view.previous", {}).available).toBe(false);
    expect(fake.submitted).toEqual([]);
  } finally {
    left.dispose();
    right.dispose();
  }
});

it("E-06: the cursor keeps its section when other sections move or are removed and exits when none remain", () => {
  const first = section("first", 20, 0);
  const second = section("second", 20, 200);
  const third = section("third", 20, 400);
  const fake = createFakeSession({ scene: makeScene([third, first, second]) });
  const editor = createEditor(fake.session, { newId: createTestId(), plugins: [] });
  try {
    editor.setViewport({ width: 600, height: 400 });
    const before = editor.view();
    editor.execute("core.sections.present", { action: "start" }, "menu");
    editor.execute("core.sections.present", { action: "next" }, "menu");
    fake.emitScene(makeScene([section("third", 20, -100), second]));
    expect(editor.view().presentation).toMatchObject({
      id: second.id,
      order: [third.id, second.id],
    });
    fake.emitScene(makeScene([third]));
    expect(editor.view().presentation?.id).toBe(third.id);
    fake.emitScene(makeScene([]));
    expect(editor.view()).toEqual(before);
    expect(fake.submitted).toEqual([]);
  } finally {
    editor.dispose();
  }
});

it("Q-03: a link within a section belongs to it and a cross-section link appears outside sections", () => {
  const a = section("a", 0, 0);
  const b = section("b", 200, 0);
  const from = makeNode("from", { parentId: a.id });
  const via = makeNode("via", { parentId: a.id });
  const to = makeNode("to", { parentId: b.id });
  const endpoint = (id: string) =>
    ({
      kind: "bound",
      target: id,
      portId: "east",
      fallback: { x: 20, y: 20 },
    }) as const;
  const edge = (id: string, target: string) => ({
    id,
    type: "core.connector",
    order: "h",
    props: {},
    texts: {},
    v: 1,
    a: endpoint(from.id),
    b: endpoint(target),
  });
  const scene = {
    ...makeScene([a, b, from, via, to]),
    edges: [edge("inside", via.id), edge("across", to.id)],
  };
  expect(sectionGroups(scene).map(({ objects }) => objects.map(({ id }) => id))).toEqual([
    ["from", "inside", "via"],
    ["to"],
    ["across"],
  ]);
});
