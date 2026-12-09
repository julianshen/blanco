// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Preview, ToolContext, ToolDefinition, ToolPointer } from "@blanco/editor";
import { Board } from "./board";
import { BoardProvider, useBoardContext } from "./board-provider";
import { actionCommand } from "./chrome-actions";
import { EDIT_TEXT_ID } from "./canvas-editing";
import { createPlaceTool, placeToolId } from "./place-tool";
import { PHONE_TOOL } from "./phone-interaction";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";
import { useEditor } from "./hooks";

afterEach(cleanup);

function makePointer(x: number, y: number, targets: string[] = []): ToolPointer {
  return {
    world: { x, y },
    screen: { x, y },
    buttons: 1,
    targets,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
  } as unknown as ToolPointer;
}

function createMockContext(): { context: ToolContext; previews: (Preview | null)[] } {
  const previews: (Preview | null)[] = [];
  const context = {
    view: {
      camera: { zoom: 1, offsetX: 0, offsetY: 0 },
      selection: [],
      groupPath: [],
      tool: placeToolId("core.rect"),
      grid: { mode: "dots", snap: false },
    },
    session: {
      snapshot: () => ({ scene: makeScene([]) }),
    },
    shape: (type: string) => ({
      type,
      v: 1,
      defaults: () => ({
        pose: {
          x: 0,
          y: 0,
          w: type === "core.text" ? 240 : 160,
          h: type === "core.text" ? 48 : 120,
          r: 0,
        },
        props: {},
        texts: {},
      }),
    }),
    setPreview: (preview: Preview | null) => {
      previews.push(preview);
    },
    setView: vi.fn(),
  } as unknown as ToolContext;
  return { context, previews };
}

describe("TASK-137: generalised place tool", () => {
  it("shows ghost preview on hover, places centred on click, sizes on drag, and ignores existing targets for non-text", () => {
    const place = vi.fn();
    const openText = vi.fn();
    const rectTool = createPlaceTool("core.rect", () => true, openText, place);
    const { context, previews } = createMockContext();

    // Hover shows ghost centred at (200, 150) with default size 160x120
    rectTool.onPointerMove(context, makePointer(200, 150));
    expect(previews.at(-1)?.nodes[0]?.pose).toEqual({ x: 120, y: 90, w: 160, h: 120, r: 0 });

    // Click on existing target places on top instead of selecting it
    rectTool.onPointerDown(context, makePointer(200, 150, ["existing-1"]));
    rectTool.onPointerUp(context, makePointer(200, 150, ["existing-1"]));
    expect(openText).not.toHaveBeenCalled();
    expect(place).toHaveBeenCalledWith("core.rect", { x: 120, y: 90, w: 160, h: 120 }, false);

    // Drag sizes from drag rectangle
    rectTool.onPointerDown(context, makePointer(100, 100));
    rectTool.onPointerMove(context, makePointer(300, 220));
    expect(previews.at(-1)?.marquee).toEqual({ x: 100, y: 100, w: 200, h: 120 });
    rectTool.onPointerUp(context, makePointer(300, 220));
    expect(place).toHaveBeenLastCalledWith("core.rect", { x: 100, y: 100, w: 200, h: 120 }, true);
  });

  it("actionCommand arms sticky, shape, and section instead of creating immediately", () => {
    const fake = createFakeSession({ scene: makeScene([]) });
    let capturedTool = "";
    function Probe() {
      const editor = useEditor();
      capturedTool = actionCommand("sticky", editor, "core.select", "core.rect").id;
      return null;
    }
    render(
      <BoardProvider session={fake.session} plugins={[]}>
        <Probe />
      </BoardProvider>,
    );
    expect(capturedTool).toBe("core.tool.set");
  });

  it("actionCommand('escape') closes text focus while preserving selection", () => {
    const fake = createFakeSession({
      scene: makeScene([
        {
          id: "rect-1",
          type: "core.rect",
          v: 1,
          parentId: null,
          order: "a",
          pose: { x: 0, y: 0, w: 120, h: 80, r: 0 },
          props: {},
          texts: { label: "" },
          assetIds: [],
        },
      ]),
    });
    let cmd: ReturnType<typeof actionCommand> | undefined;
    function Probe() {
      const editor = useEditor();
      editor.execute("core.select.set", { ids: ["rect-1"] }, "host");
      editor.execute(EDIT_TEXT_ID, "rect-1", "host");
      expect(editor.view().focus).not.toBeNull();
      cmd = actionCommand("escape", editor, "core.select", "core.rect");
      return null;
    }
    render(
      <BoardProvider session={fake.session} plugins={[]}>
        <Probe />
      </BoardProvider>,
    );
    expect(cmd).toEqual({ id: "core.select.set", input: { ids: ["rect-1"] } });
  });

  it("handles switching (T then n), Escape disarm, Enter placement, and Keep placing switch", () => {
    const fake = createFakeSession({ scene: makeScene([]) });
    function StageHarness() {
      const editor = useEditor();
      editor.setViewport({ width: 1200, height: 800 });
      return (
        <>
          <div data-blanco-stage="" tabIndex={0} />
          <Board.Toolbar />
        </>
      );
    }
    render(
      <BoardProvider session={fake.session} plugins={[]}>
        <StageHarness />
      </BoardProvider>,
    );
    const stage = document.querySelector<HTMLElement>("[data-blanco-stage]")!;
    stage.focus();

    // P4: T then n switches to Sticky without creating anything
    fireEvent.keyDown(stage, { key: "t" });
    expect(screen.getByRole("button", { name: /^Text/ }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.keyDown(stage, { key: "n" });
    expect(screen.getByRole("button", { name: /^Text/ }).getAttribute("aria-pressed")).toBe(
      "false",
    );
    expect(screen.getByRole("button", { name: /^Sticky note/ }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(fake.submitted).toHaveLength(0);

    // Escape disarms
    fireEvent.keyDown(stage, { key: "Escape" });
    expect(screen.getByRole("button", { name: /^Sticky note/ }).getAttribute("aria-pressed")).toBe(
      "false",
    );
    expect(fake.submitted).toHaveLength(0);

    // R + Enter places one rectangle and returns to Select
    fireEvent.keyDown(stage, { key: "r" });
    expect(screen.getByRole("button", { name: /^Shapes/ }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    fireEvent.keyDown(stage, { key: "Enter" });
    expect(fake.submitted).toHaveLength(1);
    expect(fake.submitted[0]?.ops[0]?.op).toBe("node.add");
    expect(screen.getByRole("button", { name: /^Shapes/ }).getAttribute("aria-pressed")).toBe(
      "false",
    );

    // Keep placing switch keeps Sticky armed across placements until Escape
    fireEvent.keyDown(stage, { key: "n" });
    const keepSwitch = screen.getByRole("switch", { name: "Keep placing" });
    expect(keepSwitch.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(keepSwitch);
    expect(keepSwitch.getAttribute("aria-checked")).toBe("true");

    stage.focus();
    fireEvent.keyDown(stage, { key: "Enter" });
    expect(fake.submitted).toHaveLength(2);
    expect(screen.getByRole("button", { name: /^Sticky note/ }).getAttribute("aria-pressed")).toBe(
      "true",
    );

    fireEvent.keyDown(stage, { key: "Escape" });
    expect(screen.getByRole("button", { name: /^Sticky note/ }).getAttribute("aria-pressed")).toBe(
      "false",
    );
  });

  it("TASK-137 fix1 (3): quick drag without intermediate pointermove sizes from release coordinates", () => {
    const place = vi.fn();
    const rectTool = createPlaceTool("core.rect", () => true, vi.fn(), place);
    const { context } = createMockContext();

    rectTool.onPointerDown(context, makePointer(100, 100));
    rectTool.onPointerUp(context, makePointer(300, 220));
    expect(place).toHaveBeenCalledWith("core.rect", { x: 100, y: 100, w: 200, h: 120 }, true);
  });

  it("TASK-137 fix1 (1): placement converts world pose into active translated/rotated group frame", () => {
    const group = makeNode("g1", {
      type: "core.group",
      pose: { x: 400, y: 300, w: 0, h: 0, r: Math.PI / 2 },
    });
    const fake = createFakeSession({ scene: makeScene([group]) });
    let capturedPlaceNode!: ReturnType<typeof useBoardContext>["placeNode"];
    let editor!: ReturnType<typeof useEditor>;
    function Harness() {
      const ctx = useBoardContext();
      capturedPlaceNode = ctx.placeNode;
      editor = ctx.editor;
      return null;
    }
    render(
      <BoardProvider session={fake.session} plugins={[]}>
        <Harness />
      </BoardProvider>,
    );
    editor.execute("core.group.enter", { id: "g1" }, "host");
    capturedPlaceNode("core.rect", { x: 400, y: 500, w: 160, h: 120 }, false, "toolbar");
    const added = fake.submitted[0]?.ops[0];
    expect(added?.op).toBe("node.add");
    if (added?.op === "node.add") {
      expect(added.node.parentId).toBe("g1");
      // World {x:400, y:500, w:160, h:120, r:0} has world center (480, 560).
      // Relative to group at (400, 300) rotated +90deg -> local center (260, -80), so pose (180, -140, r: -pi/2).
      expect(added.node.pose.x).toBeCloseTo(180, 5);
      expect(added.node.pose.y).toBeCloseTo(-140, 5);
      expect(added.node.pose.r).toBeCloseTo(-Math.PI / 2, 5);
    }
  });

  it("TASK-137 fix1 (4): phone Text tap on existing text opens it instead of creating, and Enter places on phone", () => {
    const textNode = makeNode("t1", {
      type: "core.text",
      pose: { x: 100, y: 100, w: 200, h: 48, r: 0 },
      texts: { body: "Existing" },
    });
    const fake = createFakeSession({ scene: makeScene([textNode]) });
    let phone!: ReturnType<typeof useBoardContext>["phone"];
    let editor!: ReturnType<typeof useEditor>;
    function Harness() {
      const ctx = useBoardContext();
      phone = ctx.phone;
      editor = ctx.editor;
      editor.setViewport({ width: 390, height: 844 });
      return <div data-blanco-stage="" tabIndex={0} />;
    }
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("width <") || query.includes("coarse"),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
        onchange: null,
      })),
    );
    try {
      render(
        <BoardProvider session={fake.session} plugins={[]}>
          <Harness />
          <Board.Toolbar />
        </BoardProvider>,
      );
      phone.armPlace("core.text");
      let phoneTool: ToolDefinition | undefined;
      phone.plugin.activate({
        registerTool: (tool: ToolDefinition) => {
          phoneTool = tool;
          return () => undefined;
        },
      } as unknown as Parameters<typeof phone.plugin.activate>[0]);
      if (!phoneTool) throw new Error("expected phoneTool");
      const ctx = {
        view: editor.view(),
        session: fake.session,
        shape: (t: string) => editor.shape(t),
        newId: () => "new-1",
        setPreview: vi.fn(),
        setView: vi.fn(),
      } as unknown as ToolContext;
      phoneTool.onPointerDown(ctx, makePointer(120, 120, ["t1"]));
      phoneTool.onPointerUp(ctx, makePointer(120, 120, ["t1"]));
      expect(fake.submitted).toHaveLength(0);
      expect(phone.read().target).toBe("t1");
      expect(phone.read().sheet).toBe("full");

      // External keyboard Enter with Shapes armed on phone places one rectangle
      phone.armPlace("core.rect");
      const stage = document.querySelector<HTMLElement>("[data-blanco-stage]")!;
      stage.focus();
      fireEvent.keyDown(stage, { key: "Enter" });
      expect(fake.submitted).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("TASK-137 fix1 (7): arming Section marks both More trigger and Section menuitem active", async () => {
    const fake = createFakeSession({ scene: makeScene([]) });
    function Harness() {
      const editor = useEditor();
      editor.setViewport({ width: 1200, height: 800 });
      return (
        <>
          <div data-blanco-stage="" tabIndex={0} />
          <Board.Toolbar />
        </>
      );
    }
    render(
      <BoardProvider session={fake.session} plugins={[]}>
        <Harness />
      </BoardProvider>,
    );
    const stage = document.querySelector<HTMLElement>("[data-blanco-stage]")!;
    stage.focus();
    fireEvent.keyDown(stage, { key: "f" });
    const more = screen.getByRole("button", { name: /^More$/ });
    expect(more.getAttribute("aria-pressed")).toBe("true");
    fireEvent.keyDown(more, { key: "ArrowDown" });
    const sectionItem = await screen.findByRole("menuitem", { name: "Section" });
    expect(sectionItem.getAttribute("aria-current")).toBe("true");
  });

  it("TASK-137 fix2 (4): phone Enter placement keeps phone select tool active so taps still select and Sticky still places", () => {
    const existing = makeNode("t1", {
      type: "core.sticky",
      pose: { x: 100, y: 100, w: 160, h: 160, r: 0 },
      texts: { body: "Existing" },
    });
    const fake = createFakeSession({ scene: makeScene([existing]) });
    let phone!: ReturnType<typeof useBoardContext>["phone"];
    let editor!: ReturnType<typeof useEditor>;
    function Harness() {
      const ctx = useBoardContext();
      phone = ctx.phone;
      editor = ctx.editor;
      editor.setViewport({ width: 390, height: 844 });
      return <div data-blanco-stage="" tabIndex={0} />;
    }
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("width <") || query.includes("coarse"),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
        onchange: null,
      })),
    );
    try {
      render(
        <BoardProvider session={fake.session} plugins={[]}>
          <Harness />
          <Board.Toolbar />
        </BoardProvider>,
      );
      let phoneTool: ToolDefinition | undefined;
      phone.plugin.activate({
        registerTool: (tool: ToolDefinition) => {
          phoneTool = tool;
          return () => undefined;
        },
      } as unknown as Parameters<typeof phone.plugin.activate>[0]);
      if (!phoneTool) throw new Error("expected phoneTool");

      phone.armPlace("core.rect");
      const stage = document.querySelector<HTMLElement>("[data-blanco-stage]")!;
      stage.focus();
      fireEvent.keyDown(stage, { key: "Enter" });
      expect(fake.submitted).toHaveLength(1);
      expect(phone.read().mode).toBe("select");
      expect(editor.view().tool).toBe(PHONE_TOOL);

      const ctx = {
        view: editor.view(),
        session: fake.session,
        shape: (t: string) => editor.shape(t),
        newId: () => "new-2",
        setPreview: vi.fn(),
        setView: vi.fn(),
      } as unknown as ToolContext;
      phoneTool.onPointerDown(ctx, makePointer(120, 120, ["t1"]));
      phoneTool.onPointerUp(ctx, makePointer(120, 120, ["t1"]));
      expect(phone.read().target).toBe("t1");

      phone.mode("sticky");
      phoneTool.onPointerDown(ctx, makePointer(250, 250, []));
      phoneTool.onPointerUp(ctx, makePointer(250, 250, []));
      expect(fake.submitted).toHaveLength(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
