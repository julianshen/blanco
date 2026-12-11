import { createTestId } from "./test-fake-session";
import { describe, expect, it } from "vitest";
import type { Preview, ToolDefinition } from "./contracts";
import { createEditor } from "./create-editor";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";

describe("createEditor lifecycle, isolation, and tool host", () => {
  it("hard rule 3, D-05: two editors on one session have independent view, preview, tools and registrations; disposing one leaves the other working", () => {
    const fake = createFakeSession();
    const a = createEditor(fake.session, { newId: createTestId(), plugins: [] });
    const b = createEditor(fake.session, { newId: createTestId(), plugins: [] });

    expect(a.view()).toEqual({
      camera: { zoom: 1, offsetX: 0, offsetY: 0 },
      selection: [],
      focus: null,
      tool: "core.select",
      groupPath: [],
      following: null,
      presentation: null,
    });

    a.execute("core.view.pan", { dx: 50, dy: -20 }, "toolbar");
    a.execute("core.select.set", { ids: ["n1"] }, "toolbar");

    expect(a.view().camera.offsetX).toBe(50);
    expect(a.view().selection).toEqual(["n1"]);
    expect(b.view().camera.offsetX).toBe(0);
    expect(b.view().selection).toEqual([]);

    a.dispose();
    expect(fake.closeCalls()).toBe(0);

    b.execute("core.select.set", { ids: ["n2"] }, "keyboard");
    expect(b.view().selection).toEqual(["n2"]);
    b.dispose();
    expect(fake.closeCalls()).toBe(0);
  });

  it("hard rule 4: double cleanup and double dispose are safe; after dispose no listener fires", () => {
    const fake = createFakeSession();
    let activeToolCancelled = 0;
    const editor = createEditor(fake.session, {
      newId: createTestId(),
      plugins: [
        {
          manifest: {
            id: "demo",
            version: "1.0.0",
            sdkMajor: 1,
            shapeTypes: [],
            commands: [],
            requires: [],
            optional: [],
          },
          activate(reg) {
            return reg.registerTool({
              id: "demo.drag",
              onPointerDown: (ctx) => {
                ctx.setPreview({ nodes: [makeNode("p")], edges: [] });
              },
              onPointerMove: () => undefined,
              onPointerUp: () => undefined,
              cancel: () => {
                activeToolCancelled += 1;
              },
            });
          },
        },
      ],
    });

    let viewEvents = 0;
    let previewEvents = 0;
    const unsubView = editor.subscribeView(() => {
      viewEvents += 1;
    });
    const unsubPreview = editor.subscribePreview(() => {
      previewEvents += 1;
    });

    editor.execute("core.tool.set", { tool: "demo.drag" }, "toolbar");
    editor.pointer("down", {
      world: { x: 0, y: 0 },
      targets: [],
      pointerType: "mouse",
      buttons: 1,
      modifiers: { shift: false, alt: false, meta: false },
    });
    expect(editor.preview()).not.toBeNull();

    unsubView();
    unsubView();
    unsubPreview();
    unsubPreview();

    const vBefore = viewEvents;
    const pBefore = previewEvents;
    editor.dispose();
    editor.dispose();

    expect(activeToolCancelled).toBe(1);
    expect(editor.preview()).toBeNull();
    expect(viewEvents).toBe(vBefore);
    expect(previewEvents).toBe(pBefore);

    fake.emitScene(makeScene([makeNode("n1")]));
    expect(viewEvents).toBe(vBefore);
  });

  it("hard rule 6: a tool that previews for 50 moves and then commits causes exactly one submit; cancelled after 50 moves causes none and leaves preview() null", () => {
    const fake = createFakeSession();
    const dragTool: ToolDefinition = {
      id: "drag.box",
      onPointerDown(ctx, ptr) {
        ctx.setPreview({
          nodes: [
            makeNode("preview", { pose: { x: ptr.world.x, y: ptr.world.y, w: 10, h: 10, r: 0 } }),
          ],
          edges: [],
        });
      },
      onPointerMove(ctx, ptr) {
        ctx.setPreview({
          nodes: [
            makeNode("preview", { pose: { x: ptr.world.x, y: ptr.world.y, w: 10, h: 10, r: 0 } }),
          ],
          edges: [],
        });
      },
      onPointerUp(ctx) {
        ctx.commit([{ op: "node.place", id: "n1", parentId: null, order: "h" }], "Move box");
      },
      cancel() {
        // Intentionally does NOT call setPreview(null) to verify host clears it anyway.
      },
    };

    const editor = createEditor(fake.session, {
      newId: createTestId(),
      plugins: [
        {
          manifest: {
            id: "drag",
            version: "1.0.0",
            sdkMajor: 1,
            shapeTypes: [],
            commands: [],
            requires: [],
            optional: [],
          },
          activate: (reg) => reg.registerTool(dragTool),
        },
      ],
    });

    const previews: (Preview | null)[] = [];
    editor.subscribePreview((p) => {
      previews.push(p);
    });
    editor.execute("core.tool.set", { tool: "drag.box" }, "toolbar");

    const ptr = (x: number) => ({
      world: { x, y: 0 },
      targets: [],
      pointerType: "mouse" as const,
      buttons: 1,
      modifiers: { shift: false, alt: false, meta: false },
    });

    editor.pointer("down", ptr(0));
    for (let i = 1; i <= 50; i++) {
      editor.pointer("move", ptr(i));
    }
    expect(fake.submitted).toHaveLength(0);
    expect(previews).toHaveLength(51);

    editor.pointer("up", ptr(50));
    expect(fake.submitted).toHaveLength(1);
    expect(fake.submitted[0]?.options?.description).toBe("Move box");
    expect(editor.preview()).toBeNull();

    // Now 50 moves followed by cancel: zero submits and preview is null.
    editor.pointer("down", ptr(0));
    for (let i = 1; i <= 50; i++) {
      editor.pointer("move", ptr(i));
    }
    editor.pointer("cancel", ptr(50));
    expect(fake.submitted).toHaveLength(1);
    expect(editor.preview()).toBeNull();
  });

  it("drops removed node ids from selection when session emits a scene update", () => {
    const fake = createFakeSession();
    const editor = createEditor(fake.session, { newId: createTestId(), plugins: [] });
    editor.execute("core.select.set", { ids: ["n1", "n2"] }, "toolbar");
    expect(editor.view().selection).toEqual(["n1", "n2"]);

    fake.emitScene(makeScene([makeNode("n2")]));
    expect(editor.view().selection).toEqual(["n2"]);
  });

  it("read-only tool commit returns PERMISSION_DENIED without submitting", () => {
    const fake = createFakeSession({ role: "viewer" });
    const editor = createEditor(fake.session, {
      newId: createTestId(),
      plugins: [
        {
          manifest: {
            id: "ro",
            version: "1.0.0",
            sdkMajor: 1,
            shapeTypes: [],
            commands: [],
            requires: [],
            optional: [],
          },
          activate: (reg) =>
            reg.registerTool({
              id: "ro.tool",
              onPointerDown: () => undefined,
              onPointerMove: () => undefined,
              onPointerUp(ctx) {
                const res = ctx.commit(
                  [{ op: "node.place", id: "n1", parentId: null, order: "h" }],
                  "Blocked",
                );
                expect(res.ok).toBe(false);
                if (!res.ok) expect(res.problem.code).toBe("PERMISSION_DENIED");
              },
              cancel: () => undefined,
            }),
        },
      ],
    });
    editor.execute("core.tool.set", { tool: "ro.tool" }, "toolbar");
    editor.pointer("up", {
      world: { x: 0, y: 0 },
      targets: [],
      pointerType: "mouse",
      buttons: 1,
      modifiers: { shift: false, alt: false, meta: false },
    });
    expect(fake.submitted).toHaveLength(0);
  });
});

it("X-03: viewport subscribers observe changed dimensions without a camera or availability change", () => {
  const editor = createEditor(createFakeSession().session, { newId: createTestId(), plugins: [] });
  const widths: number[] = [];
  const off = editor.subscribeViewport(() => {
    widths.push(editor.viewport()!.width);
  });
  const camera = editor.view().camera;
  editor.setViewport({ width: 1440, height: 900 });
  editor.setViewport({ width: 1440, height: 900 });
  editor.setViewport({ width: 1200, height: 900 });
  off();
  editor.setViewport({ width: 1000, height: 900 });
  expect(widths).toEqual([1440, 1200]);
  expect(editor.view().camera).toEqual(camera);
  editor.dispose();
});
