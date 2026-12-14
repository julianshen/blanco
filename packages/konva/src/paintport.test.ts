// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import Konva from "konva";
import type { Scene } from "@blanco/model";
import { createEditor, type PaintItem } from "@blanco/editor";
import { createStage } from "./stage";

describe("TASK-35 Konva PaintPort integration", () => {
  it.each(["throw", "reporter throws", "partial mapping"] as const)(
    "RV35-05/06: %s yields a clean placeholder and the rest draws across frames",
    async (mode) => {
      const problemSpy = vi.fn(() => {
        if (mode === "reporter throws") throw new Error("host callback failed");
      });
      const badPainter = vi.fn((): readonly PaintItem[] => {
        if (mode === "partial mapping")
          return [
            { kind: "text", x: 1, y: 1, w: 80, h: 50, text: "Leaked partial drawing" },
            {
              get kind(): "rect" {
                throw new Error("Malformed instruction");
              },
              x: 0,
              y: 0,
              w: 1,
              h: 1,
            },
          ];
        throw new Error("boom");
      });
      const goodPainter = vi.fn(() => [
        {
          kind: "rect" as const,
          x: 0,
          y: 0,
          w: 120,
          h: 60,
          fill: "surface.panel",
          stroke: "border.default",
        },
        {
          kind: "text" as const,
          x: 8,
          y: 8,
          w: 104,
          h: 44,
          text: "Healthy card",
          size: "bodyStrong",
        },
      ]);

      const scene: Scene = {
        format: "blanco",
        version: 1,
        id: "b1",
        title: "b1",
        nodes: [
          {
            id: "bad-1",
            type: "custom.bad",
            v: 1,
            parentId: null,
            order: "a",
            pose: { x: 10, y: 10, w: 100, h: 60, r: 0 },
            props: {},
            texts: {},
            assetIds: [],
          },
          {
            id: "good-1",
            type: "custom.good",
            v: 1,
            parentId: null,
            order: "b",
            pose: { x: 150, y: 10, w: 120, h: 60, r: 0 },
            props: {},
            texts: {},
            assetIds: [],
          },
        ],
        edges: [],
        assets: [],
      };

      const shapeDef = (type: string) => ({
        type,
        v: 1,
        defaults: () => ({ pose: { x: 0, y: 0, w: 100, h: 60, r: 0 }, props: {}, texts: {} }),
        validate: () => [],
        migrateOne: (n: Scene["nodes"][number], from: number) => ({
          ok: true as const,
          value: { ...n, v: from + 1 },
        }),
        geometry: {
          bounds: (n: Scene["nodes"][number]) => ({ ...n.pose, x: 0, y: 0, r: 0 }),
          hitTest: () => true,
          ports: () => [],
        },
        accessibleName: (n: Scene["nodes"][number]) => n.type,
        fieldAccess: () => "writable" as const,
      });
      const plugin = {
        manifest: {
          id: "custom",
          version: "1.0.0",
          sdkMajor: 1,
          shapeTypes: ["custom.bad", "custom.good"],
          commands: [],
          requires: [],
          optional: [],
        },
        activate(
          reg: Parameters<Parameters<typeof createEditor>[1]["plugins"][number]["activate"]>[0],
        ) {
          reg.registerShape(shapeDef("custom.bad"));
          reg.registerShape(shapeDef("custom.good"));
          reg.registerPainter("custom.bad", badPainter);
          reg.registerPainter("custom.good", goodPainter);
          return { ok: true as const, value: () => undefined };
        },
      };
      let revision = 1;
      const editor = createEditor(
        {
          boardId: "b1",
          role: "owner",
          capabilities: [],
          snapshot: () => ({ seq: revision, epoch: 0, pendingIds: [], scene }),
          status: () => ({ kind: "local", durable: true }),
          submit: () => ({
            ok: false,
            problem: { code: "UNAVAILABLE", message: "unused", requestId: "r", retryable: false },
          }),
          subscribe: () => () => undefined,
          subscribeStatus: () => () => undefined,
          text: () => {
            throw new Error("unused");
          },
          assets: {
            stage: () => Promise.reject(new Error("unused")),
            status: () => "unavailable",
            retry: () => Promise.reject(new Error("unused")),
            read: () => Promise.reject(new Error("unused")),
          },
          close: () => Promise.resolve(),
        },
        { plugins: [plugin], newId: () => "n" },
      );

      const origResizeObserver = globalThis.ResizeObserver;
      globalThis.ResizeObserver = class {
        observe = () => undefined;
        unobserve = () => undefined;
        disconnect = () => undefined;
      };
      const noopCtx = new Proxy(
        {
          canvas: null as unknown as HTMLCanvasElement,
          measureText: () => ({ width: 0 }),
          createImageData: () => ({ data: new Uint8ClampedArray(4) }),
          getImageData: () => ({ data: new Uint8ClampedArray(4) }),
        } as unknown as CanvasRenderingContext2D,
        {
          get(target, prop) {
            if (prop in target) return Reflect.get(target, prop) as unknown;
            return () => undefined;
          },
        },
      );
      const getContextSpy = vi
        .spyOn(HTMLCanvasElement.prototype, "getContext")
        .mockReturnValue(noopCtx);

      const container = document.createElement("div");
      Object.defineProperty(container, "clientWidth", { value: 800 });
      Object.defineProperty(container, "clientHeight", { value: 600 });
      document.body.append(container);

      const binding = createStage(container, editor, { onProblem: problemSpy });
      try {
        await vi.waitFor(() => {
          expect(goodPainter).toHaveBeenCalled();
        });
        const stage = Konva.stages.at(-1);
        const texts = stage?.find("Text").map((t) => String(t.getAttr("text")));
        expect(texts).toContain("custom.bad");
        expect(texts).toContain("Healthy card");
        expect(texts).not.toContain("Leaked partial drawing");
        const before = goodPainter.mock.calls.length;
        const failures = badPainter.mock.calls.length;
        expect(editor.execute("core.view.pan", { dx: 10, dy: 10 }, "host").ok).toBe(true);
        await vi.waitFor(() => {
          expect(badPainter.mock.calls.length).toBeGreaterThan(failures);
        });
        expect(goodPainter).toHaveBeenCalledTimes(before);
        revision++;
        expect(editor.execute("core.view.pan", { dx: 10, dy: 10 }, "host").ok).toBe(true);
        await vi.waitFor(() => {
          expect(goodPainter.mock.calls.length).toBeGreaterThan(before);
        });
        expect(problemSpy).toHaveBeenCalledTimes(1);
        expect(problemSpy).toHaveBeenCalledWith("bad-1", expect.any(Error));
      } finally {
        binding.dispose();
        container.remove();
        editor.dispose();
        globalThis.ResizeObserver = origResizeObserver;
        getContextSpy.mockRestore();
      }
    },
  );
});
