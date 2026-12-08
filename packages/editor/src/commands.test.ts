import { createTestId } from "./test-fake-session";
import { describe, expect, it } from "vitest";
import { screenToWorld } from "@blanco/geometry";
import { canvasMetrics } from "@blanco/model";
import { createEditor } from "./create-editor";
import type { Plugin } from "./contracts";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";

describe("built-in commands and read-only enforcement", () => {
  it("E-01: zoom at a screen point keeps the world point under it within 1e-9 for zoom in and out, and clamps at the range limits", () => {
    const fake = createFakeSession();
    const editor = createEditor(fake.session, { newId: createTestId(), plugins: [] });

    editor.execute("core.view.pan", { dx: 40, dy: -30 }, "toolbar");
    const at = { x: 250, y: 180 };
    const beforeWorld = screenToWorld(editor.view().camera, at);
    expect(beforeWorld.ok).toBe(true);
    if (!beforeWorld.ok) return;

    editor.execute("core.view.zoom", { factor: 2.5, at }, "toolbar");
    const zoomedInWorld = screenToWorld(editor.view().camera, at);
    expect(zoomedInWorld.ok).toBe(true);
    if (!zoomedInWorld.ok) return;
    expect(Math.abs(zoomedInWorld.value.x - beforeWorld.value.x)).toBeLessThan(1e-9);
    expect(Math.abs(zoomedInWorld.value.y - beforeWorld.value.y)).toBeLessThan(1e-9);

    editor.execute("core.view.zoom", { factor: 0.25, at }, "toolbar");
    const zoomedOutWorld = screenToWorld(editor.view().camera, at);
    expect(zoomedOutWorld.ok).toBe(true);
    if (!zoomedOutWorld.ok) return;
    expect(Math.abs(zoomedOutWorld.value.x - beforeWorld.value.x)).toBeLessThan(1e-9);
    expect(Math.abs(zoomedOutWorld.value.y - beforeWorld.value.y)).toBeLessThan(1e-9);

    // Clamp at max and min zoom bounds.
    editor.execute("core.view.zoom", { factor: 1e12, at }, "toolbar");
    expect(editor.view().camera.zoom).toBe(canvasMetrics.zoomMax);

    editor.execute("core.view.zoom", { factor: 1e-18, at }, "toolbar");
    expect(editor.view().camera.zoom).toBe(canvasMetrics.zoomMin);
  });

  it("E-01, E-02: fit, previous, select, tool, and group enter/exit commands behave accurately", () => {
    const fake = createFakeSession({
      scene: makeScene([
        makeNode("g1", { pose: { x: 100, y: 100, w: 200, h: 100, r: 0 } }),
        makeNode("child", { parentId: "g1", pose: { x: 20, y: 20, w: 50, h: 50, r: 0 } }),
      ]),
    });
    const editor = createEditor(fake.session, { newId: createTestId(), plugins: [] });

    // Fit unavailable before viewport is reported.
    expect(editor.availability("core.view.fit", { target: "board" }).available).toBe(false);
    expect(editor.execute("core.view.fit", { target: "board" }, "toolbar").ok).toBe(false);

    editor.setViewport({ width: 800, height: 600 });
    expect(editor.execute("core.view.fit", { target: "board" }, "toolbar").ok).toBe(true);
    expect(editor.view().camera.zoom).toBeGreaterThan(1);

    // Previous returns to initial camera and then becomes unavailable.
    expect(editor.execute("core.view.previous", {}, "keyboard").ok).toBe(true);
    expect(editor.view().camera).toEqual({ zoom: 1, offsetX: 0, offsetY: 0 });
    expect(editor.availability("core.view.previous", {}).available).toBe(false);

    // Selection drops unknown ids; clear empties selection.
    editor.execute("core.select.set", { ids: ["g1", "missing", "g1"] }, "toolbar");
    expect(editor.view().selection).toEqual(["g1"]);
    editor.execute("core.select.clear", {}, "keyboard");
    expect(editor.view().selection).toEqual([]);

    // Group enter only allows direct children of current group; exit pops one level.
    expect(editor.execute("core.group.enter", { id: "child" }, "toolbar").ok).toBe(false);
    expect(editor.execute("core.group.enter", { id: "g1" }, "toolbar").ok).toBe(true);
    expect(editor.execute("core.group.enter", { id: "child" }, "toolbar").ok).toBe(true);
    expect(editor.view().groupPath).toEqual(["g1", "child"]);
    expect(editor.execute("core.group.exit", {}, "keyboard").ok).toBe(true);
    expect(editor.view().groupPath).toEqual(["g1"]);

    // Unknown command and unknown tool return NOT_FOUND.
    const unknownCmd = editor.execute("core.nope", {}, "toolbar");
    expect(unknownCmd.ok).toBe(false);
    if (!unknownCmd.ok) expect(unknownCmd.problem.code).toBe("NOT_FOUND");

    const unknownTool = editor.execute("core.tool.set", { tool: "missing.tool" }, "toolbar");
    expect(unknownTool.ok).toBe(false);
    if (!unknownTool.ok) expect(unknownTool.problem.code).toBe("NOT_FOUND");
  });

  it("arch p9: view commands run for a viewer; write commands are unavailable with a reason", () => {
    let writeRan = 0;
    const writePlugin: Plugin = {
      manifest: {
        id: "acme",
        version: "1.0.0",
        sdkMajor: 1,
        shapeTypes: [],
        commands: ["acme.write"],
        requires: [],
        optional: [],
      },
      activate: (reg) =>
        reg.registerCommand({
          id: "acme.write",
          describe: () => "Write",
          availability: () => ({ available: true }),
          run() {
            writeRan += 1;
            return { ok: true, value: { affected: [] } };
          },
        }),
    };

    const viewerFake = createFakeSession({ role: "viewer" });
    const editor = createEditor(viewerFake.session, {
      newId: createTestId(),
      plugins: [writePlugin],
    });

    expect(editor.execute("core.view.pan", { dx: 10, dy: 5 }, "toolbar").ok).toBe(true);
    expect(editor.view().camera.offsetX).toBe(10);

    const avail = editor.availability("acme.write", {});
    expect(avail.available).toBe(false);
    const exec = editor.execute("acme.write", {}, "toolbar");
    expect(exec.ok).toBe(false);
    if (!exec.ok) expect(exec.problem.code).toBe("RULE_VIOLATION");
    expect(writeRan).toBe(0);
  });
});

it("arch p11: role option narrows editor session and never raises it", () => {
  let writeRan = 0;
  const writePlugin: Plugin = {
    manifest: {
      id: "acme.role",
      version: "1.0.0",
      sdkMajor: 1,
      shapeTypes: [],
      commands: ["acme.role.write"],
      requires: [],
      optional: [],
    },
    activate: (reg) =>
      reg.registerCommand({
        id: "acme.role.write",
        describe: () => "Write",
        availability: () => ({ available: true }),
        run() {
          writeRan += 1;
          return { ok: true, value: { affected: [] } };
        },
      }),
  };

  const editorSession = createFakeSession({ role: "editor" });
  const narrowed = createEditor(editorSession.session, {
    newId: createTestId(),
    plugins: [writePlugin],
    role: "viewer",
  });
  expect(narrowed.execute("core.view.pan", { dx: 1, dy: 0 }, "toolbar").ok).toBe(true);
  const blocked = narrowed.execute("acme.role.write", {}, "toolbar");
  expect(blocked.ok).toBe(false);
  if (!blocked.ok) expect(blocked.problem.code).toBe("RULE_VIOLATION");
  expect(writeRan).toBe(0);

  const viewerSession = createFakeSession({ role: "viewer" });
  const raised = createEditor(viewerSession.session, {
    newId: createTestId(),
    plugins: [writePlugin],
    role: "owner",
  });
  expect(raised.execute("acme.role.write", {}, "toolbar").ok).toBe(false);
  expect(writeRan).toBe(0);
});
