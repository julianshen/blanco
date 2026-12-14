// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import Konva from "konva";
import { color } from "@blanco/theme";
import type { Scene, SceneNode } from "@blanco/model";
import type { Editor, Plugin, Registry, ShapeDefinition } from "@blanco/editor";
import { createEditor } from "@blanco/editor";
import { createStage } from "./stage";
import type { StagePresenceMember } from "./presence-overlay";

type SessionLike = Parameters<typeof createEditor>[0];
type ChangeLike = Parameters<Parameters<SessionLike["subscribe"]>[0]>[0];
type StatusLike = ReturnType<SessionLike["status"]>;
type TextBindingLike = ReturnType<SessionLike["text"]>;

function boxShape(type: string): ShapeDefinition {
  return {
    type,
    v: 1,
    defaults: () => ({ pose: { x: 0, y: 0, w: 1, h: 1, r: 0 }, props: {}, texts: {} }),
    validate: () => [],
    migrateOne: (n) => ({ ok: true, value: n }),
    geometry: {
      bounds: (n) => ({ x: 0, y: 0, w: n.pose.w, h: n.pose.h, r: 0 }),
      hitTest: () => true,
      ports: () => [],
    },
    accessibleName: (n) => n.id,
    fieldAccess: () => "writable",
  };
}

function node(id: string, patch: Partial<SceneNode> = {}): SceneNode {
  return {
    id,
    type: "test.box",
    v: 1,
    parentId: null,
    order: id,
    pose: { x: 0, y: 0, w: 10, h: 10, r: 0 },
    props: {},
    texts: {},
    assetIds: [],
    ...patch,
  };
}

function scene(nodes: readonly SceneNode[]): Scene {
  return { format: "blanco", version: 1, id: "s", title: "", nodes, edges: [], assets: [] };
}

function fakeSession(initial: Scene): {
  readonly session: SessionLike;
  emit(next: Scene): void;
} {
  let current = initial;
  let seq = 1;
  const listeners = new Set<(change: ChangeLike) => void>();
  const statusListeners = new Set<(status: StatusLike) => void>();
  const session: SessionLike = {
    boardId: initial.id,
    role: "owner",
    capabilities: [],
    snapshot: () => ({ scene: current, epoch: 0, seq, pendingIds: [] }),
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    status: () => ({ kind: "local", durable: true }),
    subscribeStatus(listener) {
      statusListeners.add(listener);
      return () => {
        statusListeners.delete(listener);
      };
    },
    submit: () => ({
      ok: false,
      problem: {
        code: "UNAVAILABLE",
        message: "unused",
        requestId: "test",
        retryable: false,
      },
    }),
    text: (): TextBindingLike => {
      throw new Error("unused");
    },
    assets: {
      stage: () => Promise.reject(new Error("unused")),
      status: () => "unavailable",
      retry: () => Promise.reject(new Error("unused")),
      read: () => Promise.reject(new Error("unused")),
    },
    close: () => Promise.resolve(),
  };
  return {
    session,
    emit(next) {
      current = next;
      seq += 1;
      const change: ChangeLike = { source: "remote", affected: [], snapshot: session.snapshot() };
      for (const listener of [...listeners]) listener(change);
      for (const listener of [...statusListeners]) listener(session.status());
    },
  };
}

function container(width = 400, height = 300): HTMLElement {
  const element = document.createElement("div");
  Object.defineProperty(element, "clientWidth", { value: width });
  Object.defineProperty(element, "clientHeight", { value: height });
  document.body.append(element);
  return element;
}

function installCanvas(): void {
  const noop = new Proxy(
    {
      canvas: null as unknown as HTMLCanvasElement,
      measureText: () => ({ width: 0 }),
      createImageData: () => ({ data: new Uint8ClampedArray(4) }),
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    } as unknown as CanvasRenderingContext2D,
    {
      get(target, property) {
        if (property in target) return Reflect.get(target, property) as unknown;
        return () => undefined;
      },
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(noop);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = (): void => undefined;
      unobserve = (): void => undefined;
      disconnect = (): void => undefined;
    },
  );
}

function settle(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 80);
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  for (const stage of [...Konva.stages]) stage.destroy();
});

describe("TASK-41 stage cache", () => {
  it("TASK-41: a camera-only pan draws but does not rebuild the index", async () => {
    installCanvas();
    const fake = fakeSession(
      scene([node("a"), node("b", { pose: { x: 40, y: 0, w: 10, h: 10, r: 0 } })]),
    );
    const editor = createEditor(fake.session, { plugins: [], newId: () => "id" });
    const element = container();
    let builds = 0;
    let frames = 0;
    const stage = createStage(element, editor, {
      onFrame: () => {
        frames += 1;
      },
      onIndexBuild: () => {
        builds += 1;
      },
    });
    try {
      await settle();
      expect(builds).toBe(1);
      const shapes = Konva.stages.at(-1)?.getLayers()[0];
      const children = shapes?.getChildren().slice() ?? [];
      expect(children).toHaveLength(2);
      const before = frames;
      editor.execute("core.view.pan", { dx: 10, dy: 0 }, "host");
      await settle();
      expect(frames).toBeGreaterThan(before);
      for (const [i, child] of children.entries()) expect(shapes?.getChildren()[i]).toBe(child);
      expect(
        editor.execute("core.view.zoom", { factor: 1.1, at: { x: 50, y: 40 } }, "host").ok,
      ).toBe(true);
      await settle();
      for (const [i, child] of children.entries()) expect(shapes?.getChildren()[i]).toBe(child);
      expect(builds).toBe(1);
    } finally {
      stage.dispose();
      editor.dispose();
    }
  });

  it("TASK-41: subscribeAvailability alone schedules a frame for registration and cleanup", async () => {
    installCanvas();
    let registry: Registry | undefined;
    const plugin: Plugin = {
      manifest: {
        id: "test",
        version: "1.0.0",
        sdkMajor: 1,
        shapeTypes: ["test.box"],
        commands: [],
        requires: [],
        optional: [],
      },
      activate(value) {
        registry = value;
        return { ok: true, value: () => undefined };
      },
    };
    const fake = fakeSession(scene([node("n")]));
    const editor = createEditor(fake.session, { plugins: [plugin], newId: () => "id" });
    let notifyAvailability: (() => void) | undefined;
    const controllable: Editor = {
      ...editor,
      subscribeAvailability(listener) {
        notifyAvailability = listener;
        return () => {
          if (notifyAvailability === listener) notifyAvailability = undefined;
        };
      },
    };
    const element = container();
    let builds = 0;
    let frames = 0;
    const stage = createStage(element, controllable, {
      onFrame: () => {
        frames += 1;
      },
      onIndexBuild: () => {
        builds += 1;
      },
    });
    try {
      await settle();
      expect(builds).toBe(1);
      const registered = registry?.registerShape(boxShape("test.box"));
      expect(registered?.ok).toBe(true);
      expect(builds).toBe(1);
      expect(notifyAvailability).toBeDefined();
      const beforeRegister = frames;
      notifyAvailability?.();
      await settle();
      expect(builds).toBe(2);
      expect(frames).toBeGreaterThan(beforeRegister);

      if (registered?.ok) registered.value();
      const beforeCleanup = frames;
      notifyAvailability?.();
      await settle();
      expect(builds).toBe(3);
      expect(frames).toBeGreaterThan(beforeCleanup);
    } finally {
      stage.dispose();
      editor.dispose();
    }
  });

  it("D-05: two stages on one page keep separate caches after one is disposed", async () => {
    installCanvas();
    const first = fakeSession(scene([node("a")]));
    const second = fakeSession(scene([node("b")]));
    const firstEditor = createEditor(first.session, { plugins: [], newId: () => "first" });
    const secondEditor = createEditor(second.session, { plugins: [], newId: () => "second" });
    const firstElement = container();
    const secondElement = container();
    let firstBuilds = 0;
    let secondBuilds = 0;
    let secondFrames = 0;
    const firstStage = createStage(firstElement, firstEditor, {
      onIndexBuild: () => {
        firstBuilds += 1;
      },
    });
    const secondStage = createStage(secondElement, secondEditor, {
      onFrame: () => {
        secondFrames += 1;
      },
      onIndexBuild: () => {
        secondBuilds += 1;
      },
    });
    try {
      await settle();
      expect([firstBuilds, secondBuilds]).toEqual([1, 1]);
      firstEditor.execute("core.view.pan", { dx: 10, dy: 0 }, "host");
      await settle();
      expect([firstBuilds, secondBuilds]).toEqual([1, 1]);
      first.emit(scene([node("a2")]));
      await settle();
      expect([firstBuilds, secondBuilds]).toEqual([2, 1]);

      firstStage.dispose();
      firstEditor.dispose();
      firstElement.remove();
      const before = secondFrames;
      secondEditor.execute("core.view.pan", { dx: 10, dy: 0 }, "host");
      await settle();
      expect(secondFrames).toBeGreaterThan(before);
      expect(secondBuilds).toBe(1);
    } finally {
      secondStage.dispose();
      secondEditor.dispose();
    }
  });
});

it("C-07: the separate non-listening presence layer updates without repainting the scene or rebuilding its index", async () => {
  installCanvas();
  const fake = fakeSession(scene([node("a")]));
  const editor = createEditor(fake.session, { plugins: [], newId: () => "id" });
  const element = container();
  let builds = 0;
  let sceneFrames = 0;
  let members: readonly StagePresenceMember[] = [];
  const listeners = new Set<() => void>();
  const view = createStage(element, editor, {
    onIndexBuild: () => {
      builds++;
    },
    onFrame: () => {
      sceneFrames++;
    },
    presence: {
      read: () => members,
      subscribe(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    },
  });
  try {
    await settle();
    const initialFrames = sceneFrames;
    const layer = Konva.stages.at(-1)?.getLayers().at(-1);
    expect(layer?.name()).toBe("presence");
    expect(layer?.listening()).toBe(false);
    members = [
      {
        actorId: "y",
        name: "Yuki",
        color: "presence.1",
        value: {
          device: "phone",
          selection: ["a"],
          cursor: { x: 85, y: 20 },
        },
      },
    ];
    for (const listener of listeners) listener();
    await settle();
    expect(layer?.find("Line")).toHaveLength(1);
    expect(layer?.find("Rect")).toHaveLength(2);
    expect(layer?.find<Konva.Text>("Text").map((item) => item.text())).toEqual(["Yuki", "Yuki"]);
    expect(builds).toBe(1);
    expect(sceneFrames).toBe(initialFrames);
    expect(fake.session.snapshot().scene.nodes.map(({ id }) => id)).toEqual(["a"]);
    members = [];
    for (const listener of listeners) listener();
    await settle();
    expect(layer?.getChildren()).toHaveLength(0);
  } finally {
    view.dispose();
    editor.dispose();
  }
});

it("TASK-137 fix3 (a): stage draws preview-only freehand node on the overlay layer without an index record", async () => {
  installCanvas();
  const fake = fakeSession(scene([]));
  const plugin: Plugin = {
    manifest: {
      id: "test.freehand",
      version: "1.0.0",
      sdkMajor: 1,
      shapeTypes: ["test.freehand.stroke"],
      commands: [],
      requires: [],
      optional: [],
    },
    activate(reg: Registry) {
      const s = reg.registerShape(boxShape("test.freehand.stroke"));
      const p = reg.registerPainter("test.freehand.stroke", () => [
        { kind: "path", points: [10, 10, 50, 50], stroke: "text.primary", strokeWidth: 2 },
      ]);
      const t = reg.registerTool({
        id: "test.freehand.pen",
        cancel: () => undefined,
        onPointerMove: () => undefined,
        onPointerUp: () => undefined,
        onPointerDown(ctx) {
          ctx.setPreview({
            nodes: [
              node("__pen_preview__", {
                type: "test.freehand.stroke",
                pose: { x: 0, y: 0, w: 1, h: 1, r: 0 },
              }),
            ],
            edges: [],
          });
        },
      });
      return {
        ok: true,
        value: () => {
          if (s.ok) s.value();
          if (p.ok) p.value();
          if (t.ok) t.value();
        },
      };
    },
  };
  const editor = createEditor(fake.session, {
    plugins: [plugin],
    newId: () => "id",
  });
  const element = container();
  const view = createStage(element, editor);
  try {
    await settle();
    const toolRes = editor.execute("core.tool.set", { tool: "test.freehand.pen" }, "host");
    expect(toolRes).toMatchObject({ ok: true });
    editor.pointer("down", {
      world: { x: 10, y: 10 },
      pointerType: "mouse",
      buttons: 1,
      modifiers: { shift: false, alt: false, meta: false },
      targets: [],
    });
    await settle();
    expect(editor.preview()?.nodes.map((n) => n.id)).toEqual(["__pen_preview__"]);
    const overlayLayer = Konva.stages.at(-1)?.getLayers()[1];
    expect(overlayLayer?.find("Line")).toHaveLength(1);
  } finally {
    view.dispose();
    editor.dispose();
  }
});

it("TASK-140: stage draws preview-only edge on the overlay layer without an index record", async () => {
  installCanvas();
  const fake = fakeSession(scene([]));
  const plugin: Plugin = {
    manifest: {
      id: "test.edge",
      version: "1.0.0",
      sdkMajor: 1,
      shapeTypes: [],
      commands: [],
      requires: [],
      optional: [],
    },
    activate(reg: Registry) {
      const t = reg.registerTool({
        id: "test.edge.draw",
        cancel: () => undefined,
        onPointerMove: () => undefined,
        onPointerUp: () => undefined,
        onPointerDown(ctx) {
          ctx.setPreview({
            nodes: [],
            edges: [
              {
                id: "__edge_preview__",
                type: "core.connector",
                v: 1,
                order: "z",
                a: { kind: "point", x: 10, y: 20 },
                b: { kind: "point", x: 110, y: 80 },
                props: {},
                texts: {},
              },
            ],
          });
        },
      });
      return {
        ok: true,
        value: () => {
          if (t.ok) t.value();
        },
      };
    },
  };
  const editor = createEditor(fake.session, {
    plugins: [plugin],
    newId: () => "id",
  });
  const element = container();
  const view = createStage(element, editor);
  try {
    await settle();
    expect(editor.execute("core.tool.set", { tool: "test.edge.draw" }, "host")).toMatchObject({
      ok: true,
    });
    editor.pointer("down", {
      world: { x: 10, y: 20 },
      pointerType: "mouse",
      buttons: 1,
      modifiers: { shift: false, alt: false, meta: false },
      targets: [],
    });
    await settle();
    expect(editor.preview()?.edges.map((e) => e.id)).toEqual(["__edge_preview__"]);
    const overlayLayer = Konva.stages.at(-1)?.getLayers()[1];
    expect(overlayLayer?.find("Line")).toHaveLength(1);
  } finally {
    view.dispose();
    editor.dispose();
  }
});

it("TASK-140: shapes layer redraws when creatorName resolves without scene change", async () => {
  installCanvas();
  let author: string | undefined;
  const fake = fakeSession(
    scene([
      node("s1", {
        type: "core.sticky",
        createdBy: "member-1",
        pose: { x: 20, y: 20, w: 160, h: 160, r: 0 },
        texts: { body: "Note" },
      }),
    ]),
  );
  const editor = createEditor(fake.session, { plugins: [], newId: () => "id" });
  const element = container();
  const stage = createStage(element, editor, {
    creatorName: (id) => (id === "member-1" ? author : undefined),
  });
  try {
    await settle();
    const shapesLayer = Konva.stages.at(-1)?.getLayers()[0];
    if (!shapesLayer) throw new Error("Missing shapes layer");
    const drawSpy = vi.spyOn(shapesLayer, "draw");
    author = "Yuki";
    editor.execute("core.select.set", { ids: ["s1"] }, "host");
    await settle();
    expect(drawSpy).toHaveBeenCalled();
    const texts = shapesLayer.find("Text").map((t) => (t instanceof Konva.Text ? t.text() : ""));
    expect(texts).toContain("Yuki");
  } finally {
    stage.dispose();
    editor.dispose();
  }
});

it("TASK-140: shapes layer redraws when stickyBodyForLayout text changes", async () => {
  installCanvas();
  let draft = "Short";
  const fake = fakeSession(
    scene([
      node("s1", {
        type: "core.sticky",
        pose: { x: 20, y: 20, w: 160, h: 160, r: 0 },
        texts: { body: "Short" },
      }),
    ]),
  );
  const focusPlugin: Plugin = {
    manifest: {
      id: "test-focus",
      version: "1.0.0",
      sdkMajor: 1,
      shapeTypes: [],
      commands: ["test-focus.set"],
      requires: [],
      optional: [],
    },
    activate(registry) {
      const c = registry.registerCommand({
        id: "test-focus.set",
        describe: () => "Focus sticky body",
        availability: () => ({ available: true }),
        run(context, input) {
          const select = Array.isArray((input as { select?: unknown }).select)
            ? (input as { select: string[] }).select
            : [];
          context.setView({ selection: select, focus: { nodeId: "s1", field: "body" } });
          return { ok: true, value: { affected: [] } };
        },
      });
      return {
        ok: true,
        value: () => {
          if (c.ok) c.value();
        },
      };
    },
  };
  const editor = createEditor(fake.session, { plugins: [focusPlugin], newId: () => "id" });
  expect(editor.execute("test-focus.set", {}, "host")).toMatchObject({ ok: true });
  expect(editor.view().focus).toEqual({ nodeId: "s1", field: "body" });
  const element = container();
  const stage = createStage(element, editor, {
    stickyBodyForLayout: (id) => (id === "s1" ? draft : undefined),
  });
  try {
    await settle();
    const shapesLayer = Konva.stages.at(-1)?.getLayers()[0];
    if (!shapesLayer) throw new Error("Missing shapes layer");
    const drawSpy = vi.spyOn(shapesLayer, "draw");
    draft = "Line 1\nLine 2\nLine 3\nLine 4\nLine 5\nLine 6\nLine 7\nLine 8";
    editor.execute("test-focus.set", { select: ["s1"] }, "host");
    await settle();
    expect(drawSpy).toHaveBeenCalled();
  } finally {
    stage.dispose();
    editor.dispose();
  }
});

it("P6: the stage paints a frame title before an overlapping sticky at the same scene depth", async () => {
  installCanvas();
  const fake = fakeSession(
    scene([
      node("frame", {
        type: "core.section",
        pose: { x: 10, y: 40, w: 180, h: 120, r: 0 },
        texts: { title: "Below" },
      }),
      node("note", {
        type: "core.sticky",
        pose: { x: 10, y: 10, w: 160, h: 160, r: 0 },
        texts: { body: "Above" },
      }),
    ]),
  );
  const editor = createEditor(fake.session, { plugins: [], newId: () => "id" });
  const binding = createStage(container(), editor);
  try {
    await settle();
    const labels = Konva.stages
      .at(-1)
      ?.find<Konva.Text>("Text")
      .map((t) => t.text());
    expect(labels).toEqual(["Below", "Above"]);
  } finally {
    binding.dispose();
    editor.dispose();
  }
});

it("TASK-140: shapes layer redraws when hoveredFrameId changes", async () => {
  installCanvas();
  const fake = fakeSession(
    scene([
      node("frame", {
        type: "core.section",
        pose: { x: 20, y: 40, w: 200, h: 140, r: 0 },
        texts: { title: "Hover me" },
      }),
    ]),
  );
  const editor = createEditor(fake.session, { plugins: [], newId: () => "id" });
  const element = container();
  const binding = createStage(element, editor);
  try {
    await settle();
    const shapesLayer = Konva.stages.at(-1)?.getLayers()[0];
    if (!shapesLayer) throw new Error("Missing shapes layer");
    const initialTitle = shapesLayer.find<Konva.Text>("Text").find((t) => t.text() === "Hover me");
    expect(initialTitle?.fill()).toBe(color["text.secondary"]);

    const drawSpy = vi.spyOn(shapesLayer, "draw");
    const moveEvent = Object.assign(
      new MouseEvent("pointermove", { bubbles: true, clientX: 80, clientY: 90 }),
      { pointerType: "mouse" },
    );
    element.dispatchEvent(moveEvent);
    await settle();
    expect(drawSpy).toHaveBeenCalled();
    const hoveredTitle = shapesLayer.find<Konva.Text>("Text").find((t) => t.text() === "Hover me");
    expect(hoveredTitle?.fill()).toBe(color["text.primary"]);
  } finally {
    binding.dispose();
    editor.dispose();
  }
});

it("TASK-140: shapes layer redraws when selectedFrameIds changes", async () => {
  installCanvas();
  const fake = fakeSession(
    scene([
      node("frame", {
        type: "core.section",
        pose: { x: 20, y: 40, w: 200, h: 140, r: 0 },
        texts: { title: "Select me" },
      }),
    ]),
  );
  const editor = createEditor(fake.session, { plugins: [], newId: () => "id" });
  const element = container();
  const binding = createStage(element, editor);
  try {
    await settle();
    const shapesLayer = Konva.stages.at(-1)?.getLayers()[0];
    if (!shapesLayer) throw new Error("Missing shapes layer");
    const drawSpy = vi.spyOn(shapesLayer, "draw");
    editor.execute("core.select.set", { ids: ["frame"] }, "host");
    await settle();
    expect(drawSpy).toHaveBeenCalled();
    const selectedTitle = shapesLayer
      .find<Konva.Text>("Text")
      .find((t) => t.text() === "Select me");
    expect(selectedTitle?.fill()).toBe(color["action.primary"]);
  } finally {
    binding.dispose();
    editor.dispose();
  }
});

it("TASK-140 R2 (1): dragging a node with a bound connector repaints the connector on overlay every move", async () => {
  installCanvas();
  const initialScene: Scene = {
    format: "blanco",
    version: 1,
    id: "s",
    title: "",
    nodes: [
      node("a", {
        type: "test-drag.box",
        pose: { x: 20, y: 20, w: 160, h: 160, r: 0 },
      }),
      node("b", {
        type: "test-drag.box",
        pose: { x: 260, y: 20, w: 160, h: 160, r: 0 },
      }),
    ],
    edges: [
      {
        id: "e1",
        type: "core.connector",
        v: 1,
        order: "c",
        a: { kind: "bound", target: "a", portId: "right", fallback: { x: 180, y: 100 } },
        b: { kind: "bound", target: "b", portId: "left", fallback: { x: 260, y: 100 } },
        props: {},
        texts: {},
      },
    ],
    assets: [],
  };
  let dragY = 120;
  const dragPlugin: Plugin = {
    manifest: {
      id: "test-drag",
      version: "1.0.0",
      sdkMajor: 1,
      shapeTypes: ["test-drag.box"],
      commands: [],
      requires: [],
      optional: [],
    },
    activate(registry) {
      const s = registry.registerShape({
        ...boxShape("test-drag.box"),
        geometry: {
          bounds: (n) => ({ x: 0, y: 0, w: n.pose.w, h: n.pose.h, r: 0 }),
          hitTest: () => true,
          ports: () => [
            { id: "right", at: { x: 160, y: 80 }, accepts: "both" },
            { id: "left", at: { x: 0, y: 80 }, accepts: "both" },
          ],
        },
      });
      const t = registry.registerTool({
        id: "test-drag.move",
        cancel: () => undefined,
        onPointerDown: () => undefined,
        onPointerUp: () => undefined,
        onPointerMove(context, pointer) {
          dragY = pointer.world.y;
          context.setPreview({
            nodes: [
              node("a", {
                type: "test-drag.box",
                pose: { x: 20, y: dragY, w: 160, h: 160, r: 0 },
              }),
            ],
            edges: [],
          });
        },
      });
      return {
        ok: true,
        value: () => {
          if (s.ok) s.value();
          if (t.ok) t.value();
        },
      };
    },
  };
  const fake = fakeSession(initialScene);
  const editor = createEditor(fake.session, { plugins: [dragPlugin], newId: () => "id" });
  const binding = createStage(container(), editor);
  try {
    await settle();
    expect(editor.execute("core.tool.set", { tool: "test-drag.move" }, "host")).toMatchObject({
      ok: true,
    });
    editor.pointer("move", {
      world: { x: 20, y: 120 },
      pointerType: "mouse",
      buttons: 1,
      modifiers: { shift: false, alt: false, meta: false },
      targets: [],
    });
    await settle();
    const overlayLayer = Konva.stages.at(-1)?.getLayers()[1];
    const line1 = overlayLayer?.find<Konva.Line>("Line")[0];
    expect(line1).toBeDefined();
    const y1 = line1!.points()[1]!;

    editor.pointer("move", {
      world: { x: 20, y: 240 },
      pointerType: "mouse",
      buttons: 1,
      modifiers: { shift: false, alt: false, meta: false },
      targets: [],
    });
    await settle();
    const line2 = overlayLayer?.find<Konva.Line>("Line")[0];
    expect(line2).toBeDefined();
    const y2 = line2!.points()[1]!;
    expect(y2).toBeGreaterThan(y1 + 80);
  } finally {
    binding.dispose();
    editor.dispose();
  }
});

it("TASK-140 R2 (3): asset becoming ready after seq change redraws shapes layer", async () => {
  installCanvas();
  let assetStatus: "unavailable" | "ready" = "unavailable";
  const current = scene([
    node("img1", {
      type: "core.image",
      pose: { x: 20, y: 20, w: 100, h: 80, r: 0 },
      props: { assetId: "asset-1" },
    }),
  ]);
  let seq = 1;
  const listeners = new Set<(change: ChangeLike) => void>();
  const statusListeners = new Set<(status: StatusLike) => void>();
  const session: SessionLike = {
    boardId: "s",
    role: "owner",
    capabilities: ["assets"],
    snapshot: () => ({ scene: current, epoch: 0, seq, pendingIds: [] }),
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    status: () => ({ kind: "local", durable: true }),
    subscribeStatus(listener) {
      statusListeners.add(listener);
      return () => {
        statusListeners.delete(listener);
      };
    },
    submit: () => ({
      ok: false,
      problem: { code: "UNAVAILABLE", message: "unused", requestId: "test", retryable: false },
    }),
    text: (): TextBindingLike => {
      throw new Error("unused");
    },
    assets: {
      stage: () => Promise.reject(new Error("unused")),
      status: () => assetStatus,
      retry: () => Promise.reject(new Error("unused")),
      read: () =>
        assetStatus === "ready"
          ? Promise.resolve({ ok: true, value: new Blob(["png"], { type: "image/png" }) })
          : Promise.resolve({
              ok: false,
              problem: {
                code: "NOT_FOUND",
                message: "missing",
                requestId: "test",
                retryable: true,
              },
            }),
    },
    close: () => Promise.resolve(),
  };
  const fakeImg = { width: 10, height: 10, close: () => undefined } as unknown as ImageBitmap;
  vi.stubGlobal("createImageBitmap", () => Promise.resolve(fakeImg));
  const editor = createEditor(session, { plugins: [], newId: () => "id" });
  const binding = createStage(container(), editor);
  try {
    await settle();
    const shapesLayer = Konva.stages.at(-1)?.getLayers()[0];
    expect(shapesLayer?.find("Image")).toHaveLength(0);

    // Bump seq while still unavailable, then mark asset ready and emit status without seq change
    seq = 2;
    for (const l of [...listeners])
      l({ source: "remote", affected: [], snapshot: session.snapshot() });
    await settle();
    expect(shapesLayer?.find("Image")).toHaveLength(0);

    assetStatus = "ready";
    for (const l of [...statusListeners]) l(session.status());
    await settle();
    expect(shapesLayer?.find("Image")).toHaveLength(1);
  } finally {
    binding.dispose();
    editor.dispose();
  }
});

it("TASK-140 R2 (4): document.fonts loadingdone redraws shapes layer", async () => {
  installCanvas();
  const fontsTarget = new EventTarget();
  Object.defineProperty(document, "fonts", { configurable: true, value: fontsTarget });
  const fake = fakeSession(
    scene([
      node("s1", {
        type: "core.sticky",
        pose: { x: 20, y: 20, w: 160, h: 160, r: 0 },
        texts: { body: "Font test" },
      }),
    ]),
  );
  const editor = createEditor(fake.session, { plugins: [], newId: () => "id" });
  const binding = createStage(container(), editor);
  try {
    await settle();
    const shapesLayer = Konva.stages.at(-1)?.getLayers()[0];
    if (!shapesLayer) throw new Error("Missing shapes layer");
    const drawSpy = vi.spyOn(shapesLayer, "draw");
    fontsTarget.dispatchEvent(new Event("loadingdone"));
    await settle();
    expect(drawSpy).toHaveBeenCalled();
  } finally {
    binding.dispose();
    editor.dispose();
    Reflect.deleteProperty(document, "fonts");
  }
});

it("B01: a retained hatch fill is painted when its tile finishes loading", async () => {
  installCanvas();
  const source = vi.spyOn(HTMLImageElement.prototype, "src", "set");
  const rect = node("hatched", {
    type: "core.rect",
    props: { fill: "#112233", fillPattern: "hatch" },
  });
  const fake = fakeSession(scene([rect]));
  const editor = createEditor(fake.session, { plugins: [], newId: () => "id" });
  const box = boxShape("core.rect");
  const stage = createStage(container(), {
    ...editor,
    shape: (type) => (type === "core.rect" ? box : editor.shape(type)),
  });
  function pattern(): boolean {
    return (
      Konva.stages
        .at(-1)
        ?.getLayers()[0]
        ?.find("Rect")
        .some((item) => item.getAttr("fillPriority") === "pattern") ?? false
    );
  }
  try {
    await settle();
    const tile: unknown = source.mock.contexts[0];
    if (!(tile instanceof HTMLImageElement)) throw new Error("Expected hatch tile request");
    expect(pattern()).toBe(false);
    Object.defineProperty(tile, "naturalWidth", { value: 8 });
    tile.dispatchEvent(new Event("load"));
    await settle();
    expect(pattern()).toBe(true);
  } finally {
    stage.dispose();
    editor.dispose();
  }
});
