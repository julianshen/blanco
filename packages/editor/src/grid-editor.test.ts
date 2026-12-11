import { applyTransform, poseToTransform } from "@blanco/geometry";
import { expect, it } from "vitest";
import { createEditor } from "./create-editor";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";

it("R-28 G-07 hard rules 3, 6, 12: per-editor snapping applies to writes at different zooms", () => {
  const note = makeNode("note", {
    type: "core.sticky",
    pose: { x: 32, y: 48, w: 100, h: 80, r: 0 },
  });
  const scene = makeScene([note]);
  const { session, submitted } = createFakeSession({ scene });
  let count = 0;
  const options = { plugins: [], newId: () => `grid-${String(++count)}` };
  const left = createEditor(session, options);
  const right = createEditor(session, options);
  left.setGrid({ mode: "lines", snap: true });
  expect(right.view().grid).toBeUndefined();
  expect(session.snapshot().scene).toEqual(scene);
  expect(session.snapshot().scene).not.toHaveProperty("grid");
  expect(submitted).toHaveLength(0);

  for (const factor of [0.5, 2, 2]) {
    left.execute("core.view.zoom", { factor }, "keyboard");
    expect(
      left.execute("core.node.move", { ids: [note.id], delta: { x: 9, y: -11 } }, "keyboard"),
    ).toMatchObject({ ok: true });
    expect(submitted.at(-1)?.ops).toMatchObject([
      { op: "node.place", id: note.id, pose: { x: 48, y: 32 } },
    ]);
  }
  expect(submitted).toHaveLength(3);
});

it("R-28 G-07: bound ports win and drawing keeps the pen origin and points", () => {
  const { session, submitted } = createFakeSession();
  let count = 0;
  const editor = createEditor(session, { plugins: [], newId: () => `grid-${String(++count)}` });
  editor.setGrid({ mode: "none", snap: true });
  const bound = { kind: "bound", target: "n1", portId: "east", fallback: { x: 19, y: 39 } };
  expect(
    editor.execute("core.edge.connect", { a: bound, b: { kind: "point", x: 41, y: 22 } }, "host"),
  ).toMatchObject({ ok: true });
  expect(submitted.at(-1)?.ops).toMatchObject([
    { op: "edge.put", a: bound, b: { kind: "point", x: 48, y: 16 } },
  ]);
  const pose = { x: 13, y: 19 };
  const points = [0, 0, 21, 37, 43, 55];
  expect(
    editor.execute("core.node.create", { type: "core.freehand", pose, props: { points } }, "host"),
  ).toMatchObject({ ok: true });
  expect(submitted.at(-1)?.ops).toMatchObject([
    { op: "node.add", node: { pose, props: { points } } },
  ]);
});

it("R-28 G-07 hard rule 12: reparent snaps in board space even inside a rotated frame", () => {
  const frame = makeNode("frame", {
    type: "core.section",
    pose: { x: 300, y: 250, w: 160, h: 100, r: Math.PI / 2 },
  });
  const note = makeNode("note", {
    type: "core.sticky",
    pose: { x: 31, y: 49, w: 100, h: 80, r: 0 },
  });
  const { session, submitted } = createFakeSession({ scene: makeScene([frame, note]) });
  const editor = createEditor(session, { plugins: [], newId: () => "grid-id" });
  editor.setGrid({ mode: "dots", snap: true });
  expect(
    editor.execute("core.node.reparent", { id: "note", parent: "frame" }, "touch"),
  ).toMatchObject({ ok: true });
  expect(submitted).toHaveLength(1);
  const placement = submitted[0]?.ops[0];
  if (placement?.op !== "node.place" || !placement.pose) throw new Error("Missing placement");
  expect(placement.parentId).toBe("frame");
  const { x, y, w, h } = placement.pose;
  const center = applyTransform(poseToTransform(frame.pose), { x: x + w / 2, y: y + h / 2 });
  expect(center.x - w / 2).toBeCloseTo(32);
  expect(center.y - h / 2).toBeCloseTo(48);
});

it("X-01: a bounded sibling query overrides the crossed axis and leaves the other axis to grid", () => {
  const n = makeNode("moving", { pose: { x: 14, y: 20, w: 20, h: 20, r: 0 } });
  const { session, submitted } = createFakeSession({ scene: makeScene([n]) });
  const editor = createEditor(session, { plugins: [], newId: () => "unused" });
  editor.setViewport({ width: 1000, height: 800 });
  editor.setGrid({ mode: "dots", snap: true });
  const release = editor.registerGuideIndex((area) => {
    expect(area.maxX - area.minX).toBeLessThan(450);
    return [
      { id: "moving", parentId: null, minX: 29, maxX: 49, minY: 20, maxY: 40 },
      { id: "child", parentId: "moving", minX: 30, maxX: 50, minY: 20, maxY: 40 },
      { id: "sibling", parentId: null, minX: 28, maxX: 48, minY: 100, maxY: 120 },
    ];
  });
  expect(
    editor.execute(
      "core.node.move",
      { ids: ["moving"], delta: { x: 16, y: 0 }, nudge: true },
      "keyboard",
    ).ok,
  ).toBe(true);
  expect(submitted.at(-1)?.ops[0]).toMatchObject({ pose: { x: 18, y: 16 } });
  release();
  editor.dispose();
});

it("G-07: moving a mixed selection snaps each shape even when a freehand is first", () => {
  const pen = makeNode("pen", { type: "core.freehand", pose: { x: 3, y: 7, w: 30, h: 20, r: 0 } });
  const rect = makeNode("rect", { pose: { x: 22, y: 36, w: 80, h: 60, r: 0 } });
  const { session, submitted } = createFakeSession({ scene: makeScene([pen, rect]) });
  const editor = createEditor(session, { plugins: [], newId: () => "unused" });
  editor.setGrid({ mode: "dots", snap: true });
  for (const nudge of [false, true]) {
    expect(
      editor.execute(
        "core.node.move",
        { ids: ["pen", "rect"], delta: { x: 9, y: 9 }, nudge },
        "keyboard",
      ).ok,
    ).toBe(true);
    expect(submitted.at(-1)?.ops).toMatchObject([
      { id: "pen", pose: { x: 12, y: 16 } },
      { id: "rect", pose: { x: 32, y: 48 } },
    ]);
  }
  editor.dispose();
});

it("X-01: zooming out caps the sibling search in canvas units while zooming in keeps its screen radius", () => {
  const n = makeNode("moving", { pose: { x: 500, y: 500, w: 20, h: 20, r: 0 } });
  const { session } = createFakeSession({ scene: makeScene([n]) });
  const editor = createEditor(session, { plugins: [], newId: () => "unused" });
  const widths: number[] = [];
  editor.registerGuideIndex((area) => {
    widths.push(area.maxX - area.minX);
    return [];
  });
  for (const [zoom, width] of [
    [0.1, 404],
    [1, 404],
    [2, 212],
  ] as const) {
    widths.length = 0;
    editor.execute(
      "core.view.set",
      { camera: { zoom, offsetX: 0, offsetY: 0 }, selection: [n.id] },
      "host",
    );
    editor.execute(
      "core.node.move",
      { ids: [n.id], delta: { x: 1, y: 0 }, nudge: true },
      "keyboard",
    );
    expect(new Set(widths)).toEqual(new Set([width]));
  }
  editor.dispose();
});
