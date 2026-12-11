// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { Registry, ToolContext, ToolDefinition, ToolPointer } from "@blanco/editor";
import type { Id, Scene } from "@blanco/model";
import { createCanvasEditing, type TextToolHooks } from "./canvas-editing";

const pointer = (x: number, y: number, targets: readonly Id[] = []): ToolPointer => ({
  world: { x, y },
  buttons: 1,
  pointerType: "mouse",
  modifiers: { shift: false, alt: false, meta: false },
  targets: [...targets],
});

const sceneWith = (nodes: readonly { id: Id; texts: Record<string, string> }[]): Scene =>
  ({
    format: "blanco",
    version: 1,
    id: "b",
    title: "b",
    nodes: nodes.map((node) => ({
      ...node,
      type: "core.sticky",
      v: 1,
      order: "a0",
      parentId: null,
      locked: false,
      assetIds: [],
      pose: { x: 0, y: 0, w: 160, h: 160, r: 0 },
      props: {},
    })),
    edges: [],
    assets: [],
  }) as unknown as Scene;

function mountTool(
  writable: () => boolean,
  hooks?: TextToolHooks,
): {
  tool: ToolDefinition;
  context: ToolContext;
  setPreview: ReturnType<typeof vi.fn>;
  setView: ReturnType<typeof vi.fn>;
} {
  const { plugin } = createCanvasEditing(writable, vi.fn(), hooks);
  const holder: { tool: ToolDefinition | null } = { tool: null };
  const activated = plugin.activate({
    registerCommand: () => ({ ok: true, value: () => undefined }),
    registerTool: (definition: ToolDefinition) => {
      holder.tool = definition;
      return { ok: true, value: () => undefined };
    },
  } as unknown as Registry);
  if (!activated.ok || holder.tool === null) throw new Error("The text tool failed to register");
  const setPreview = vi.fn();
  const setView = vi.fn();
  const context = {
    session: { snapshot: () => ({ scene: sceneWith([]) }) },
    view: { camera: { zoom: 1, offsetX: 0, offsetY: 0 }, selection: [], groupPath: [] },
    setPreview,
    setView,
    shape: (type: string) =>
      type === "core.text"
        ? { defaults: () => ({ pose: { x: 0, y: 0, w: 240, h: 48, r: 0 } }) }
        : undefined,
    newId: () => "new",
    viewport: null,
    commit: vi.fn(),
  } as unknown as ToolContext;
  return { tool: holder.tool, context, setPreview, setView };
}

describe("G-17 text tool", () => {
  it("a click on empty canvas creates a text block centred there with the caret ready", () => {
    const createText = vi.fn(() => "new");
    const { tool, context, setPreview } = mountTool(() => true, { createText });
    tool.onPointerDown(context, pointer(700, 450));
    tool.onPointerUp(context, pointer(700, 450));
    expect(createText).toHaveBeenCalledWith({ x: 700 - 120, y: 450 - 24, w: 240, h: 48 }, true);
    expect(setPreview).toHaveBeenLastCalledWith(null);
  });

  it("a drag sets the wrapping width and previews the block, never creating mid-gesture", () => {
    const createText = vi.fn(() => "new");
    const { tool, context, setPreview } = mountTool(() => true, { createText });
    tool.onPointerDown(context, pointer(600, 400));
    tool.onPointerMove(context, pointer(900, 460));
    expect(setPreview).toHaveBeenLastCalledWith({
      nodes: [],
      edges: [],
      marquee: { x: 600, y: 400, w: 300, h: 60 },
      dimensions: {
        action: "create",
        anchor: { x: 900, y: 460 },
        boxes: [{ minX: 0, minY: 0, maxX: 300, maxY: 60 }],
      },
    });
    expect(createText).not.toHaveBeenCalled();
    tool.onPointerUp(context, pointer(900, 460));
    expect(createText).toHaveBeenCalledWith({ x: 600, y: 400, w: 300, h: 60 }, false);
  });

  it("a small travel still creates at the click point", () => {
    const createText = vi.fn(() => "new");
    const { tool, context } = mountTool(() => true, { createText });
    tool.onPointerDown(context, pointer(700, 450));
    tool.onPointerMove(context, pointer(701, 450));
    tool.onPointerUp(context, pointer(701, 450));
    expect(createText).toHaveBeenCalledWith({ x: 580, y: 426, w: 240, h: 48 }, true);
  });

  it("clicking an existing object opens it and creates nothing", () => {
    const createText = vi.fn(() => "new");
    const { tool, context, setView } = mountTool(() => true, { createText });
    const withNode = {
      ...context,
      session: { snapshot: () => ({ scene: sceneWith([{ id: "n1", texts: { body: "" } }]) }) },
    } as ToolContext;
    tool.onPointerDown(withNode, pointer(10, 10, ["n1"]));
    expect(setView).toHaveBeenCalledWith({ selection: ["n1"] });
    tool.onPointerUp(withNode, pointer(10, 10, ["n1"]));
    expect(createText).not.toHaveBeenCalled();
  });

  it("a read-only view creates nothing and clears the drag", () => {
    const createText = vi.fn(() => "new");
    const { tool, context, setPreview } = mountTool(() => false, { createText });
    tool.onPointerDown(context, pointer(700, 450));
    tool.onPointerMove(context, pointer(900, 460));
    tool.onPointerUp(context, pointer(900, 460));
    expect(createText).not.toHaveBeenCalled();
    expect(setPreview).toHaveBeenLastCalledWith(null);
  });

  it("cancel clears the preview without creating", () => {
    const createText = vi.fn(() => "new");
    const { tool, context, setPreview } = mountTool(() => true, { createText });
    tool.onPointerDown(context, pointer(600, 400));
    tool.onPointerMove(context, pointer(900, 460));
    tool.cancel(context);
    expect(createText).not.toHaveBeenCalled();
    expect(setPreview).toHaveBeenLastCalledWith(null);
  });

  it("without a create hook the tool only edits existing objects", () => {
    const { tool, context, setPreview } = mountTool(() => true);
    tool.onPointerUp(context, pointer(700, 450));
    expect(setPreview).toHaveBeenCalledWith(null);
  });
});
