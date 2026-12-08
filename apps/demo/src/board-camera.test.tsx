// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Scene } from "@blanco/model";
import type { Session, SessionStatus } from "@blanco/session";
import { BoardProvider, useEditor } from "@blanco/react";
import { BoardCamera } from "./board-camera";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function createStubSession(): Session {
  const scene: Scene = {
    format: "blanco",
    version: 1,
    id: "board-1",
    title: "Test",
    nodes: [
      {
        id: "n1",
        type: "core.sticky",
        v: 1,
        parentId: null,
        order: "a",
        pose: { x: 2000, y: 2000, w: 160, h: 160, r: 0 },
        props: {},
        texts: { body: "Sticky" },
        assetIds: [],
      },
    ],
    edges: [],
    assets: [],
  };
  const snap = {
    boardId: "board-1",
    seq: 1,
    epoch: 1,
    scene,
    undoCount: 0,
    redoCount: 0,
    canUndo: false,
    canRedo: false,
    undoHistoryCount: 0,
    redoHistoryCount: 0,
  };
  const status: SessionStatus = { kind: "local", durable: true };
  const unsub = (): void => {
    vi.fn()();
  };
  const noop = () => unsub;
  return {
    boardId: "board-1",
    role: "owner",
    capabilities: [],
    snapshot: () => snap,
    status: () => status,
    subscribe: noop,
    subscribeStatus: noop,
    subscribeRole: noop,
    submit: () => ({ ok: false, problem: { code: "UNSUPPORTED", message: "Stub" } }),
    undo: () => ({ ok: false, problem: { code: "UNSUPPORTED", message: "Stub" } }),
    redo: () => ({ ok: false, problem: { code: "UNSUPPORTED", message: "Stub" } }),
    presence: undefined,
    assets: {
      put: () => Promise.resolve({ ok: false, problem: { code: "UNSUPPORTED", message: "Stub" } }),
      get: () => Promise.resolve({ ok: false, problem: { code: "UNSUPPORTED", message: "Stub" } }),
    },
    close: () => Promise.resolve(),
  } as unknown as Session;
}

describe("P11: BoardCamera does not save K7 fallback camera", () => {
  it("leaves localStorage empty after K7 fallback, and saves only after user interaction", () => {
    const session = createStubSession();
    let captured: ReturnType<typeof useEditor> | null = null;
    function Probe() {
      const editor = useEditor();
      captured = editor;
      editor.setViewport({ width: 390, height: 844 });
      return null;
    }
    const queued: FrameRequestCallback[] = [];
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      queued.push(cb);
      return queued.length;
    });
    try {
      const { container } = render(
        <BoardProvider session={session} plugins={[]}>
          <Probe />
          <div data-blanco-stage="" />
          <BoardCamera storageKey="test-k7" />
        </BoardProvider>,
      );
      const stage = container.querySelector("[data-blanco-stage]")!;
      Object.defineProperty(stage, "clientWidth", { value: 390 });
      Object.defineProperty(stage, "clientHeight", { value: 844 });
      act(() => {
        for (const cb of queued) cb(0);
      });
      // K7 fallback camera must NOT be persisted to localStorage.
      expect(localStorage.getItem("blanco.camera.test-k7")).toBeNull();

      // Tapping a sticky (pointerdown + selection change without moving camera) must NOT save fallback.
      act(() => {
        stage.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        captured!.execute("core.select.set", { ids: ["n1"] }, "touch");
      });
      expect(localStorage.getItem("blanco.camera.test-k7")).toBeNull();

      act(() => {
        stage.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        expect(
          captured!.execute("core.view.zoom", { factor: 1.25, at: { x: 195, y: 422 } }, "toolbar")
            .ok,
        ).toBe(true);
      });
      expect(localStorage.getItem("blanco.camera.test-k7")).not.toBeNull();
    } finally {
      raf.mockRestore();
    }
  });
});
