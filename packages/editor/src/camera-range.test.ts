import { describe, expect, it, vi } from "vitest";
import { canvasMetrics } from "@blanco/model";
import { clampCamera } from "./camera-fit";
import { createEditor } from "./create-editor";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";

function setup(w: number, h: number) {
  const fake = createFakeSession({
    scene: makeScene([makeNode("target", { pose: { x: 100, y: 100, w, h, r: 0 } })]),
  });
  const editor = createEditor(fake.session, { plugins: [], newId: () => "new" });
  editor.setViewport({ width: 800, height: 600 });
  editor.execute("core.select.set", { ids: ["target"] }, "host");
  return editor;
}

describe("P1: camera zoom range", () => {
  it("P1: the tokens expose a 1% to 400% range", () => {
    expect(canvasMetrics.zoomMin).toBe(0.01);
    expect(canvasMetrics.zoomMax).toBe(4);
  });

  it("P1: wheel, pinch, Zoom in, Zoom out and the % menu share the zoom command and stop at both ends", () => {
    const editor = setup(100, 100);
    for (let i = 0; i < 40; i += 1)
      editor.execute("core.view.zoom", { factor: 1.25, at: { x: 400, y: 300 } }, "host");
    expect(editor.view().camera.zoom).toBe(canvasMetrics.zoomMax);
    for (let i = 0; i < 80; i += 1)
      editor.execute("core.view.zoom", { factor: 1 / 1.25, at: { x: 400, y: 300 } }, "host");
    expect(editor.view().camera.zoom).toBe(canvasMetrics.zoomMin);
  });

  it("X-03: fitting the full viewport leaves viewport listeners quiet", () => {
    const editor = setup(200, 100);
    const listener = vi.fn();
    const stop = editor.subscribeViewport(listener);
    try {
      expect(
        editor.execute(
          "core.view.fit",
          { target: "board", area: { width: 800, height: 600 } },
          "host",
        ).ok,
      ).toBe(true);
      expect(listener).not.toHaveBeenCalled();
    } finally {
      stop();
      editor.dispose();
    }
  });

  it("P1: Fit caps a tiny board at 400% and a huge board at 1%", () => {
    const tiny = setup(1, 1);
    expect(tiny.execute("core.view.fit", { target: "board" }, "host").ok).toBe(true);
    expect(tiny.view().camera.zoom).toBe(canvasMetrics.zoomMax);

    const huge = setup(1e9, 1e9);
    expect(huge.execute("core.view.fit", { target: "board" }, "host").ok).toBe(true);
    expect(huge.view().camera.zoom).toBe(canvasMetrics.zoomMin);
  });

  it("P1: search and outline jumps keep the 100% cap and the 1% floor", () => {
    const tiny = setup(1, 1);
    expect(tiny.execute("core.view.frame", { id: "target" }, "host").ok).toBe(true);
    expect(tiny.view().camera.zoom).toBe(1);

    const huge = setup(1e9, 1e9);
    expect(huge.execute("core.view.frame", { id: "target" }, "host").ok).toBe(true);
    expect(huge.view().camera.zoom).toBe(canvasMetrics.zoomMin);
  });

  it("P1: a restored camera is clamped around its view centre", () => {
    const viewport = { width: 800, height: 600 };
    const high = clampCamera({ zoom: 1122500, offsetX: -40, offsetY: 20 }, viewport);
    expect(high.zoom).toBe(canvasMetrics.zoomMax);
    const before = { x: (400 - -40) / 1122500, y: (300 - 20) / 1122500 };
    expect((400 - high.offsetX) / high.zoom).toBeCloseTo(before.x, 9);
    expect((300 - high.offsetY) / high.zoom).toBeCloseTo(before.y, 9);

    const low = clampCamera({ zoom: 1e-9, offsetX: 10, offsetY: -10 }, viewport);
    expect(low.zoom).toBe(canvasMetrics.zoomMin);
    expect((400 - low.offsetX) / low.zoom).toBeCloseTo((400 - 10) / 1e-9, 6);
    expect((300 - low.offsetY) / low.zoom).toBeCloseTo((300 - -10) / 1e-9, 6);
  });
});
