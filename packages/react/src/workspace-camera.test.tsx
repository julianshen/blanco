// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { createEditor } from "@blanco/editor";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";
import { fitWorkspace, revealAxis, revealWorkspace } from "./workspace-camera";

describe("P7: revealWorkspace pans just enough to clear dock and bars", () => {
  it.each([120, 1200])("reveals a %i-unit tall object at the existing zoom", (height) => {
    const moved = makeNode("moved", {
      type: "core.sticky",
      pose: { x: 200, y: 760, w: 160, h: height, r: 0 },
    });
    const fake = createFakeSession({ scene: makeScene([moved]) });
    const editor = createEditor(fake.session, { plugins: [], newId: () => "n" });
    editor.setViewport({ width: 1200, height: 900 });
    editor.execute(
      "core.view.set",
      { camera: { zoom: 1, offsetX: 0, offsetY: 0 }, selection: ["moved"] },
      "host",
    );

    const board = document.createElement("div");
    board.setAttribute("data-blanco-board", "");
    const stage = document.createElement("div");
    stage.setAttribute("data-blanco-stage", "");
    Object.defineProperty(stage, "clientWidth", { value: 1200 });
    Object.defineProperty(stage, "clientHeight", { value: 900 });
    vi.spyOn(stage, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 1200,
      bottom: 900,
      width: 1200,
      height: 900,
      toJSON: () => ({}),
    });
    const dock = document.createElement("div");
    dock.className = "blanco-dock";
    vi.spyOn(dock, "getClientRects").mockReturnValue([
      { x: 400, y: 820, left: 400, top: 820, right: 800, bottom: 884, width: 400, height: 64 },
    ] as unknown as DOMRectList);
    vi.spyOn(dock, "getBoundingClientRect").mockReturnValue({
      x: 400,
      y: 820,
      left: 400,
      top: 820,
      right: 800,
      bottom: 884,
      width: 400,
      height: 64,
      toJSON: () => ({}),
    });
    board.append(stage, dock);
    document.body.append(board);

    revealWorkspace(editor, board, "moved");
    const cam = editor.view().camera;
    expect(cam.zoom).toBe(1);
    expect(cam.offsetX).toBe(0);
    if (height > 820) expect(760 + cam.offsetY).toBe(0);
    else expect(760 + height + cam.offsetY).toBeLessThanOrEqual(820);
    const reports: unknown[] = [];
    const off = editor.subscribeViewport(() => {
      reports.push(editor.viewport());
    });
    expect(fitWorkspace(editor, board, "board").ok).toBe(true);
    expect(reports).toEqual([{ width: 1200, height: 900 }]);
    off();
    board.remove();
    editor.dispose();
  });
});

it("R1: a tall object aligns its top with the clear strip, while a fitting object pans minimally", () => {
  expect(revealAxis(300, 420, 56, 75)).toBe(-244);
  expect(revealAxis(58, 68, 56, 75)).toBe(2.5);
  expect(revealAxis(90, 210, 56, 400)).toBe(0);
});
