// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { Preview, ToolContext, ToolPointer } from "@blanco/editor";
import { createPenPreferences } from "./pen-options";
import { penTool } from "./chrome-actions";

function createToolContext(): {
  context: ToolContext;
  previews: (Preview | null)[];
} {
  const previews: (Preview | null)[] = [];
  const context = {
    view: {
      camera: { zoom: 1, offsetX: 0, offsetY: 0 },
      selection: [],
      groupPath: [],
      tool: "blanco.chrome.pen",
      grid: { mode: "dots", snap: false },
    },
    session: {
      snapshot: () => ({
        scene: {
          format: "blanco",
          version: 1,
          id: "b1",
          title: "T",
          nodes: [],
          edges: [],
          assets: [],
        },
      }),
    },
    shape: () => ({
      type: "core.freehand",
      v: 1,
      defaults: () => ({
        pose: { x: 0, y: 0, w: 0, h: 0, r: 0 },
        props: { points: [0, 0, 1, 1], width: 2 },
        texts: {},
      }),
    }),
    newId: () => "stroke-1",
    setPreview: (preview: Preview | null) => {
      previews.push(preview);
    },
    setView: vi.fn(),
  } as unknown as ToolContext;
  return { context, previews };
}

function pointer(x: number, y: number): ToolPointer {
  return {
    world: { x, y },
    screen: { x, y },
    buttons: 1,
    targets: [],
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
  } as unknown as ToolPointer;
}

describe("TASK-137: penTool", () => {
  it("tap leaves a round dot with current width and stroke colour", () => {
    const prefs = createPenPreferences({ width: 4, stroke: "accent.blue" });
    const execute = vi.fn();
    const tool = penTool(execute, prefs.read);
    const { context } = createToolContext();

    tool.onPointerDown(context, pointer(50, 80));
    tool.onPointerUp(context, pointer(50, 80));

    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledWith(
      "core.node.create",
      {
        type: "core.freehand",
        pose: { x: 50, y: 80 },
        props: { points: [0, 0], width: 4, stroke: "accent.blue" },
      },
      "toolbar",
    );
  });

  it("incremental preview reuses the growing flat array in O(1) per move and thins points on commit", () => {
    const prefs = createPenPreferences();
    const execute = vi.fn();
    const tool = penTool(execute, prefs.read);
    const { context, previews } = createToolContext();

    tool.onPointerDown(context, pointer(0, 0));
    const firstArray = previews[0]?.nodes[0]?.props["points"];
    expect(Array.isArray(firstArray)).toBe(true);

    for (let i = 1; i <= 200; i++) {
      tool.onPointerMove(context, pointer(i * 2, Math.sin(i / 20) * 10));
    }

    // Incremental preview: every move appends to the same flat array without rebuilding it.
    expect(previews.length).toBe(201);
    for (const preview of previews) {
      expect(preview?.nodes[0]?.props["points"]).toBe(firstArray);
    }
    expect((firstArray as number[]).length).toBe(402);

    tool.onPointerUp(context, pointer(400, Math.sin(200 / 20) * 10));
    expect(execute).toHaveBeenCalledTimes(1);
    const input = execute.mock.calls[0]?.[1] as { props: { points: number[] } };
    expect(input.props.points.length).toBeLessThan(100);
  });
});
