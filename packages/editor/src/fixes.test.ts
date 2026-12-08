import { createTestId } from "./test-fake-session";
import { GEOMETRY_MAX_MAGNITUDE } from "@blanco/geometry";
import { canvasMetrics } from "@blanco/model";
import { expect, it } from "vitest";
import { createEditor } from "./create-editor";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";
import type { Plugin, ToolContext } from "./contracts";
const pointer = {
  world: { x: 0, y: 0 },
  targets: [],
  pointerType: "mouse" as const,
  buttons: 1,
  modifiers: { shift: false, alt: false, meta: false },
};
function manifest(id: string) {
  return {
    id,
    version: "1",
    sdkMajor: 1,
    shapeTypes: [],
    commands: [],
    requires: [],
    optional: [],
  };
}
it("TASK-07 EV7: unload must cancel active tool", () => {
  let unload: () => void = () => undefined,
    cancelled = 0;
  const plugin: Plugin = {
    manifest: manifest("p"),
    activate: (r) => {
      const result = r.registerTool({
        id: "p.drag",
        onPointerDown: (c) => {
          c.setPreview({ nodes: [], edges: [] });
        },
        onPointerMove: () => undefined,
        onPointerUp: () => undefined,
        cancel: () => {
          cancelled++;
        },
      });
      if (result.ok) unload = result.value;
      return { ok: true, value: () => undefined };
    },
  };
  const e = createEditor(createFakeSession().session, { newId: createTestId(), plugins: [plugin] });
  e.execute("core.tool.set", { tool: "p.drag" }, "host");
  e.pointer("down", pointer);
  unload();
  expect(e.view().tool).toBe("core.select");
  expect(e.preview()).toBeNull();
  expect(cancelled).toBe(1);
});
it("TASK-07 EV7: denied commit clears preview", () => {
  const f = createFakeSession({ role: "viewer" });
  const p: Plugin = {
    manifest: manifest("p"),
    activate: (r) =>
      r.registerTool({
        id: "p.drag",
        onPointerDown: (c) => {
          c.setPreview({ nodes: [], edges: [] });
        },
        onPointerMove: () => undefined,
        onPointerUp: (c) => {
          expect(c.commit([], "denied").ok).toBe(false);
        },
        cancel: () => undefined,
      }),
  };
  const e = createEditor(f.session, { newId: createTestId(), plugins: [p] });
  e.execute("core.tool.set", { tool: "p.drag" }, "host");
  e.pointer("down", pointer);
  e.pointer("up", pointer);
  expect(f.submitted).toHaveLength(0);
  expect(e.preview()).toBeNull();
});
it("TASK-07 EV7: throwing activation is isolated and later plugin activates", () => {
  let later = false;
  const bad: Plugin = {
    manifest: manifest("bad"),
    activate: () => {
      throw new Error("bad activation");
    },
  };
  const good: Plugin = {
    manifest: manifest("good"),
    activate: () => {
      later = true;
      return { ok: true, value: () => undefined };
    },
  };
  const editor = createEditor(createFakeSession().session, {
    newId: createTestId(),
    plugins: [bad, good],
  });
  expect(later).toBe(true);
  expect(editor.pluginStatus()[0]?.state).toBe("failed");
  expect(editor.pluginStatus()[0]?.problem?.code).toBe("VALIDATION");
  expect(editor.pluginStatus()[0]?.problem?.message).toContain("bad");
});
it("TASK-07 EV7: throwing cleanup does not strand other plugins and session subscription", () => {
  const order: string[] = [];
  const fake = createFakeSession();
  let attached = 0;
  const session = {
    ...fake.session,
    subscribe: (listener: Parameters<typeof fake.session.subscribe>[0]) => {
      attached++;
      const off = fake.session.subscribe(listener);
      return () => {
        attached--;
        off();
      };
    },
  };
  const a: Plugin = {
    manifest: manifest("a"),
    activate: () => ({
      ok: true,
      value: () => {
        order.push("a");
      },
    }),
  };
  const b: Plugin = {
    manifest: manifest("b"),
    activate: () => ({
      ok: true,
      value: () => {
        order.push("b");
        throw new Error("bad cleanup");
      },
    }),
  };
  const e = createEditor(session, { newId: createTestId(), plugins: [a, b] });
  expect(() => {
    e.dispose();
  }).toThrow(AggregateError);
  expect(() => {
    e.dispose();
  }).not.toThrow();
  expect(order).toEqual(["b", "a"]);
  expect(attached).toBe(0);
});
it("TASK-07 EV7: stale tool context cannot submit after disposal", () => {
  let context: ToolContext | undefined;
  const fake = createFakeSession();
  const p: Plugin = {
    manifest: manifest("p"),
    activate: (r) =>
      r.registerTool({
        id: "p.drag",
        onPointerDown: (c) => {
          context = c;
        },
        onPointerMove: () => undefined,
        onPointerUp: () => undefined,
        cancel: () => undefined,
      }),
  };
  const e = createEditor(fake.session, { newId: createTestId(), plugins: [p] });
  e.execute("core.tool.set", { tool: "p.drag" }, "host");
  e.pointer("down", pointer);
  e.dispose();
  context?.commit([], "late");
  context?.setPreview({ nodes: [], edges: [] });
  expect(fake.submitted).toHaveLength(0);
  expect(e.preview()).toBeNull();
});
it("TASK-07 EV7: known edges can be selected and remain selected across unrelated update", () => {
  const base = makeScene();
  const scene = {
    ...base,
    edges: [
      {
        id: "e",
        type: "core.connector",
        v: 1,
        order: "h",
        props: {},
        texts: {},
        a: { kind: "point" as const, x: 0, y: 0 },
        b: { kind: "point" as const, x: 1, y: 1 },
      },
    ],
  };
  const f = createFakeSession({ scene });
  const e = createEditor(f.session, { newId: createTestId(), plugins: [] });
  e.execute("core.select.set", { ids: ["e"] }, "host");
  expect(e.view().selection).toEqual(["e"]);
  f.emitScene(scene);
  expect(e.view().selection).toEqual(["e"]);
});
it("TASK-07 EV7: invalid built-in inputs return VALIDATION rather than availability failure", () => {
  const e = createEditor(createFakeSession().session, { newId: createTestId(), plugins: [] });
  for (const id of ["core.view.fit", "core.group.enter"]) {
    const r = e.execute(id, {}, "host");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problem.code).toBe("VALIDATION");
  }
});
it("TASK-07 EV7: finite pan overflow must not corrupt camera", () => {
  const e = createEditor(createFakeSession().session, { newId: createTestId(), plugins: [] });
  e.execute("core.view.pan", { dx: Number.MAX_VALUE, dy: 0 }, "host");
  const r = e.execute("core.view.pan", { dx: Number.MAX_VALUE, dy: 0 }, "host");
  expect(r.ok).toBe(false);
  expect(Number.isFinite(e.view().camera.offsetX)).toBe(true);
});
it("TASK-07 EV7: nonfinite viewport must not produce successful NaN fit", () => {
  const e = createEditor(createFakeSession().session, { newId: createTestId(), plugins: [] });
  e.setViewport({ width: NaN, height: 600 });
  const r = e.execute("core.view.fit", { target: "board" }, "host");
  expect(r.ok).toBe(false);
  expect(Number.isFinite(e.view().camera.zoom)).toBe(true);
});
it("TASK-07 EV7: normal reverse plugin cleanup and exact fit margin", () => {
  const order: string[] = [];
  const e = createEditor(
    createFakeSession({
      scene: makeScene([makeNode("n", { pose: { x: 100, y: 200, w: 200, h: 100, r: 0 } })]),
    }).session,
    {
      newId: createTestId(),
      plugins: ["a", "b"].map((id) => ({
        manifest: manifest(id),
        activate: () => ({
          ok: true as const,
          value: () => {
            order.push(id);
          },
        }),
      })),
    },
  );
  e.setViewport({ width: 800, height: 600 });
  expect(e.execute("core.view.fit", { target: "board" }, "host").ok).toBe(true);
  expect(e.view().camera).toEqual({ zoom: 3.68, offsetX: -336, offsetY: -620 });
  e.dispose();
  expect(order).toEqual(["b", "a"]);
});
it("TASK-07 EV7: commenter and lease read-only prevent plugin write commands", () => {
  let ran = 0;
  const p: Plugin = {
    manifest: { ...manifest("p"), commands: ["p.write"] },
    activate: (r) =>
      r.registerCommand({
        id: "p.write",
        describe: () => "",
        availability: () => ({ available: true }),
        run: () => {
          ran++;
          return { ok: true, value: { affected: [] } };
        },
      }),
  };
  for (const opts of [
    { role: "commenter" as const },
    { status: { kind: "read-only" as const, reason: "lease" as const } },
  ]) {
    const e = createEditor(createFakeSession(opts).session, {
      newId: createTestId(),
      plugins: [p],
    });
    expect(e.execute("p.write", {}, "host").ok).toBe(false);
    expect(e.execute("core.view.pan", { dx: 1, dy: 1 }, "host").ok).toBe(true);
    e.dispose();
  }
  expect(ran).toBe(0);
});

it("EV7-05 hard rule 4: cancellation and tool switch invalidate retained contexts", () => {
  for (const action of ["cancel", "switch", "unload"] as const) {
    const fake = createFakeSession();
    let retained: ToolContext | undefined;
    let unload: () => void = () => undefined;
    const plugin: Plugin = {
      manifest: manifest("p"),
      activate: (registry) => {
        const registered = registry.registerTool({
          id: "p.drag",
          onPointerDown: (context) => {
            retained = context;
            context.setPreview({ nodes: [], edges: [] });
          },
          onPointerMove: () => undefined,
          onPointerUp: () => undefined,
          cancel: () => undefined,
        });
        if (registered.ok) unload = registered.value;
        return registered;
      },
    };
    const editor = createEditor(fake.session, { newId: createTestId(), plugins: [plugin] });
    editor.execute("core.tool.set", { tool: "p.drag" }, "host");
    editor.pointer("down", pointer);
    expect(retained).toBeDefined();
    if (action === "cancel") editor.pointer("cancel", pointer);
    else if (action === "switch") editor.execute("core.tool.set", { tool: "core.select" }, "host");
    else unload();
    const result = retained?.commit([], "stale");
    expect(result?.ok).toBe(false);
    if (result && !result.ok) expect(result.problem.code).toBe("UNAVAILABLE");
    retained?.setPreview({ nodes: [], edges: [] });
    expect(editor.preview()).toBeNull();
    expect(fake.submitted).toHaveLength(0);
    editor.dispose();
  }
});
it("EV7-03 P-05: thrown activation rolls back its partial command before the next plugin runs", () => {
  const bad: Plugin = {
    manifest: { ...manifest("bad"), commands: ["bad.partial"] },
    activate: (registry) => {
      registry.registerCommand({
        id: "bad.partial",
        describe: () => "",
        availability: () => ({ available: true }),
        run: () => ({ ok: true, value: { affected: [] } }),
      });
      throw new Error("broken");
    },
  };
  const editor = createEditor(createFakeSession().session, {
    newId: createTestId(),
    plugins: [
      bad,
      { manifest: manifest("good"), activate: () => ({ ok: true, value: () => undefined }) },
    ],
  });
  expect(editor.pluginStatus().map((status) => status.state)).toEqual(["failed", "active"]);
  const result = editor.execute("bad.partial", {}, "host");
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.problem.code).toBe("NOT_FOUND");
  expect(editor.execute("core.view.pan", { dx: 1, dy: 1 }, "host").ok).toBe(true);
  editor.dispose();
});
it("EV7-04 hard rule 4: cancel and multiple cleanup errors aggregate after releasing all resources", () => {
  const fake = createFakeSession(),
    errors = [new Error("cancel"), new Error("b"), new Error("a")];
  const order: string[] = [];
  const plugins: Plugin[] = ["a", "b"].map((id, i) => ({
    manifest: manifest(id),
    activate: (registry) => {
      if (id === "b")
        registry.registerTool({
          id: "b.drag",
          onPointerDown: (ctx) => {
            ctx.setPreview({ nodes: [], edges: [] });
          },
          onPointerMove: () => undefined,
          onPointerUp: () => undefined,
          cancel: () => {
            throw errors[0]!;
          },
        });
      return {
        ok: true,
        value: () => {
          order.push(id);
          throw errors[2 - i]!;
        },
      };
    },
  }));
  const editor = createEditor(fake.session, { newId: createTestId(), plugins });
  let calls = 0;
  editor.subscribeView(() => {
    calls++;
  });
  editor.subscribePreview(() => {
    calls++;
  });
  editor.execute("core.tool.set", { tool: "b.drag" }, "host");
  editor.pointer("down", pointer);
  let caught: unknown;
  try {
    editor.dispose();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(AggregateError);
  if (caught instanceof AggregateError) expect(caught.errors).toEqual(errors);
  expect(order).toEqual(["b", "a"]);
  expect(editor.preview()).toBeNull();
  const before = calls;
  fake.emitScene(makeScene([]));
  editor.pointer("down", pointer);
  editor.dispose();
  expect(calls).toBe(before);
  expect(fake.closeCalls()).toBe(0);
});
it("EV7-07: all built-ins validate malformed payloads before contextual availability", () => {
  const editor = createEditor(createFakeSession().session, { newId: createTestId(), plugins: [] });
  for (const id of [
    "core.view.pan",
    "core.view.zoom",
    "core.view.fit",
    "core.view.previous",
    "core.select.set",
    "core.select.clear",
    "core.tool.set",
    "core.group.enter",
    "core.group.exit",
  ]) {
    for (const input of [null, [], "invalid"]) {
      const result = editor.execute(id, input, "host");
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.problem.code).toBe("VALIDATION");
    }
  }
  editor.dispose();
});

it("EV7-08 E-01: camera domain boundaries are enforced without changing history on refusal", () => {
  const editor = createEditor(createFakeSession().session, { newId: createTestId(), plugins: [] });
  const limit = GEOMETRY_MAX_MAGNITUDE;
  expect(editor.execute("core.view.pan", { dx: limit, dy: -limit }, "host").ok).toBe(true);
  const camera = editor.view().camera;
  const rejected = editor.execute("core.view.pan", { dx: 1, dy: 0 }, "host");
  expect(rejected.ok).toBe(false);
  if (!rejected.ok) expect(rejected.problem.code).toBe("VALIDATION");
  expect(editor.view().camera).toEqual(camera);
  expect(editor.execute("core.view.previous", {}, "host").ok).toBe(true);
  expect(editor.view().camera).toEqual({ zoom: 1, offsetX: 0, offsetY: 0 });
  for (const input of [
    { factor: Infinity, at: { x: 0, y: 0 } },
    { factor: 2, at: { x: NaN, y: 0 } },
    { factor: 2, at: { x: Number.MAX_VALUE, y: 0 } },
  ]) {
    const result = editor.execute("core.view.zoom", input, "host");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problem.code).toBe("VALIDATION");
  }
  for (const [factor, expected] of [
    [1e100, canvasMetrics.zoomMax],
    [1e-100, canvasMetrics.zoomMin],
  ]) {
    expect(
      editor.execute("core.view.zoom", { factor: factor!, at: { x: 1, y: 1 } }, "host").ok,
    ).toBe(true);
    expect(editor.view().camera.zoom).toBe(expected);
    expect(
      Math.abs((1 - editor.view().camera.offsetX) / editor.view().camera.zoom - 1),
    ).toBeLessThan(1e-9);
    expect(
      Math.abs((1 - editor.view().camera.offsetY) / editor.view().camera.zoom - 1),
    ).toBeLessThan(1e-9);
  }
  const before = editor.view().camera;
  editor.setViewport({ width: Number.MAX_VALUE, height: Number.MAX_VALUE });
  expect(editor.execute("core.view.fit", { target: "board" }, "host").ok).toBe(false);
  expect(editor.view().camera).toEqual(before);
  editor.dispose();
});
