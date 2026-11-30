// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import Konva from "konva";
import type { Scene } from "@blanco/model";
import { createEditor } from "@blanco/editor";
import { createStage } from "./stage";

function makePng(): Blob {
  const bytes = new Uint8Array(25);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  bytes.set([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52], 8);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, 100, false);
  view.setUint32(20, 80, false);
  return new Blob([bytes], { type: "image/png" });
}

describe("TASK-30 Konva image painter", () => {
  it("D-02: decodes an asset once per stage and draws a placeholder when missing", async () => {
    const readSpy = vi.fn((assetId: string) =>
      Promise.resolve(
        assetId === "a1"
          ? { ok: true as const, value: makePng() }
          : {
              ok: false as const,
              problem: {
                code: "NOT_FOUND" as const,
                message: "Missing",
                requestId: "r",
                retryable: false,
              },
            },
      ),
    );

    const scene: Scene = {
      format: "blanco",
      version: 1,
      id: "b1",
      title: "b1",
      nodes: [
        {
          id: "img1",
          type: "core.image",
          v: 1,
          parentId: null,
          order: "a",
          pose: { x: 10, y: 10, w: 100, h: 80, r: 0 },
          props: { assetId: "a1" },
          texts: { alt: "" },
          assetIds: ["a1"],
        },
        {
          id: "img2",
          type: "core.image",
          v: 1,
          parentId: null,
          order: "b",
          pose: { x: 150, y: 10, w: 100, h: 80, r: 0 },
          props: { assetId: "a1" },
          texts: { alt: "" },
          assetIds: ["a1"],
        },
        {
          id: "imgMissing",
          type: "core.image",
          v: 1,
          parentId: null,
          order: "c",
          pose: { x: 300, y: 10, w: 100, h: 80, r: 0 },
          props: { assetId: "missing" },
          texts: { alt: "" },
          assetIds: ["missing"],
        },
      ],
      edges: [],
      assets: [],
    };

    const editor = createEditor(
      {
        boardId: "b1",
        role: "owner",
        capabilities: ["assets"],
        snapshot: () => ({ seq: 1, epoch: 0, pendingIds: [], scene }),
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
          status: (id) => (id === "a1" ? "ready" : "unavailable"),
          retry: () => Promise.reject(new Error("unused")),
          read: readSpy,
        },
        close: () => Promise.resolve(),
      },
      { plugins: [], newId: () => "n" },
    );

    const origBitmap = globalThis.createImageBitmap;
    const decodeSpy = vi.fn(() =>
      Promise.resolve({ width: 100, height: 80, close: vi.fn() } as unknown as ImageBitmap),
    );
    globalThis.createImageBitmap = decodeSpy;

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

    let frames = 0;
    let resolveSecondFrame!: () => void;
    const secondFrame = new Promise<void>((resolve) => {
      resolveSecondFrame = resolve;
    });
    const binding = createStage(container, editor, {
      onFrame: () => {
        frames += 1;
        if (frames >= 2) resolveSecondFrame();
      },
    });

    await secondFrame;
    expect(frames).toBeGreaterThanOrEqual(2);
    expect(readSpy).toHaveBeenCalledWith("a1", "original");
    expect(decodeSpy).toHaveBeenCalledTimes(1);
    const stage = Konva.stages[Konva.stages.length - 1];
    expect(stage).toBeDefined();
    expect(stage?.find("Image")).toHaveLength(2);
    expect(stage?.find("Rect").length).toBeGreaterThanOrEqual(1);

    binding.dispose();
    container.remove();
    editor.dispose();
    globalThis.createImageBitmap = origBitmap;
    globalThis.ResizeObserver = origResizeObserver;
    getContextSpy.mockRestore();
  });

  it("RV30-03 & RV30-06: retries missing asset when ready again and revokes fallback object URL on decode failure", async () => {
    let available = false;
    let seq = 1;
    type SubscribeListener = Parameters<Parameters<typeof createEditor>[0]["subscribe"]>[0];
    let listener: SubscribeListener | undefined;
    const readSpy = vi.fn(() =>
      Promise.resolve(
        available
          ? { ok: true as const, value: makePng() }
          : {
              ok: false as const,
              problem: {
                code: "NOT_FOUND" as const,
                message: "Missing",
                requestId: "r",
                retryable: false,
              },
            },
      ),
    );
    const scene: Scene = {
      format: "blanco",
      version: 1,
      id: "b1",
      title: "b1",
      nodes: [
        {
          id: "img1",
          type: "core.image",
          v: 1,
          parentId: null,
          order: "a",
          pose: { x: 10, y: 10, w: 100, h: 80, r: 0 },
          props: { assetId: "a1" },
          texts: { alt: "" },
          assetIds: ["a1"],
        },
      ],
      edges: [],
      assets: [],
    };
    const editor = createEditor(
      {
        boardId: "b1",
        role: "owner",
        capabilities: ["assets"],
        snapshot: () => ({ seq, epoch: 0, pendingIds: [], scene }),
        status: () => ({ kind: "local", durable: true }),
        submit: () => ({
          ok: false,
          problem: { code: "UNAVAILABLE", message: "unused", requestId: "r", retryable: false },
        }),
        subscribe: (fn) => {
          listener = fn;
          return () => {
            listener = undefined;
          };
        },
        subscribeStatus: () => () => undefined,
        text: () => {
          throw new Error("unused");
        },
        assets: {
          stage: () => Promise.reject(new Error("unused")),
          status: () => (available ? "ready" : "unavailable"),
          retry: () => Promise.reject(new Error("unused")),
          read: readSpy,
        },
        close: () => Promise.resolve(),
      },
      { plugins: [], newId: () => "n" },
    );

    const origBitmap = globalThis.createImageBitmap;
    // Force HTMLImageElement fallback (RV30-06)
    (globalThis as unknown as { createImageBitmap?: unknown }).createImageBitmap = undefined;
    const createUrlSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:fake-url");
    const revokeUrlSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    const origImage = globalThis.Image;
    globalThis.Image = class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onerror?.());
      }
    } as unknown as typeof Image;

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
    const binding = createStage(container, editor);
    await new Promise((r) => setTimeout(r, 30));
    expect(readSpy).toHaveBeenCalledTimes(1);

    // Now asset becomes available on a new seq (RV30-03), and fallback decode fails (RV30-06)
    available = true;
    seq = 2;
    listener?.({
      source: "local",
      affected: ["img1"],
      snapshot: { seq: 2, epoch: 0, pendingIds: [], scene },
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(readSpy).toHaveBeenCalledTimes(2);
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(revokeUrlSpy).toHaveBeenCalledWith("blob:fake-url");

    binding.dispose();
    container.remove();
    editor.dispose();
    globalThis.createImageBitmap = origBitmap;
    globalThis.Image = origImage;
    globalThis.ResizeObserver = origResizeObserver;
    createUrlSpy.mockRestore();
    revokeUrlSpy.mockRestore();
    getContextSpy.mockRestore();
  });
});
