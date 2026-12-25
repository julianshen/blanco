// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Scene } from "@blanco/model";
import type { Session, SessionStatus } from "@blanco/session";
import { BoardProvider, useEditor } from "@blanco/react";
import { BoardViews } from "./board-views";
import { createBoardGrid } from "./grid-preferences";
import * as offline from "./offline-status";
import * as examples from "./example-view";
import { BoardCamera } from "./board-camera";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function createStubSession(initialEpoch = 1): Session & { setEpoch: (epoch: number) => void } {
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
    epoch: initialEpoch,
    scene,
    undoCount: 0,
    redoCount: 0,
    canUndo: false,
    canRedo: false,
    undoHistoryCount: 0,
    redoHistoryCount: 0,
  };
  const status: SessionStatus = { kind: "local", durable: true };
  const listeners = new Set<
    (change: { snapshot: typeof snap; affected: string[]; source: string }) => void
  >();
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
    subscribe: (
      listener: (change: { snapshot: typeof snap; affected: string[]; source: string }) => void,
    ) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setEpoch: (epoch: number) => {
      snap.epoch = epoch;
      for (const listener of listeners) {
        listener({ snapshot: snap, affected: [], source: "remote" });
      }
    },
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
  } as unknown as Session & { setEpoch: (epoch: number) => void };
}

describe("P11: BoardCamera does not save K7 fallback camera", () => {
  it("leaves localStorage empty after K7 fallback, and saves only after user interaction", async () => {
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
      expect(localStorage.getItem("blanco.camera.test-k7")).toBeNull();
      await vi.waitFor(() => {
        expect(localStorage.getItem("blanco.camera.test-k7")).not.toBeNull();
      });
    } finally {
      raf.mockRestore();
    }
  });

  it("ignores taps before shared board epoch initialization completes so K7 fallback cannot overwrite saved camera", () => {
    const savedDesktop = JSON.stringify({ zoom: 2, offsetX: -100, offsetY: -50 });
    localStorage.setItem("blanco.camera.test-shared-race", savedDesktop);
    const session = createStubSession(0);
    function Probe() {
      const editor = useEditor();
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
          <BoardCamera storageKey="test-shared-race" shared />
        </BoardProvider>,
      );
      const stage = container.querySelector("[data-blanco-stage]")!;
      Object.defineProperty(stage, "clientWidth", { value: 390 });
      Object.defineProperty(stage, "clientHeight", { value: 844 });

      // Initial rAF runs while epoch === 0; initialization has not completed yet.
      act(() => {
        for (const cb of queued) cb(0);
      });
      // User taps the board while still waiting for the shared epoch.
      act(() => {
        stage.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      });
      // Epoch arrives and initialize() runs K7 fallback (sticky at 2000,2000 is outside 390x844).
      act(() => {
        session.setEpoch(1);
      });
      expect(localStorage.getItem("blanco.camera.test-shared-race")).toBe(savedDesktop);
    } finally {
      raf.mockRestore();
    }
  });
});

it.each(["pagehide", "hidden", "unmount"])(
  "B01: %s flushes the latest camera before the debounce expires",
  (reason) => {
    vi.useFakeTimers();
    let captured: ReturnType<typeof useEditor> | undefined;
    function Probe() {
      captured = useEditor();
      captured.setViewport({ width: 390, height: 844 });
      return null;
    }
    try {
      const mounted = render(
        <BoardProvider session={createStubSession()} plugins={[]}>
          <Probe />
          <div data-blanco-stage="" />
          <BoardCamera storageKey="pending" />
        </BoardProvider>,
      );
      act(() => {
        vi.advanceTimersByTime(32);
      });
      const stage = mounted.container.querySelector("[data-blanco-stage]")!;
      act(() => {
        stage.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        captured!.execute("core.view.zoom", { factor: 1.25, at: { x: 195, y: 422 } }, "toolbar");
        vi.advanceTimersByTime(50);
      });
      const key = "blanco.camera.pending";
      const expected = JSON.stringify(captured!.view().camera);
      expect(localStorage.getItem(key)).toBeNull();
      if (reason === "pagehide") window.dispatchEvent(new Event("pagehide"));
      else if (reason === "hidden") {
        vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
        document.dispatchEvent(new Event("visibilitychange"));
      } else mounted.unmount();
      expect(localStorage.getItem(key)).toBe(expected);
    } finally {
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  },
);

it("TASK-189: only the first visible pane owns the Update notice", () => {
  const message = vi
    .spyOn(offline, "useBoardReloadMessage")
    .mockReturnValue("Waiting for the board");
  const contents = vi.spyOn(examples, "ExampleContents").mockReturnValue(null);
  try {
    const session = createStubSession();
    render(
      <BoardViews
        boardId={session.boardId}
        session={session}
        plugins={[]}
        example={examples.exampleView(session.snapshot().scene)}
        gridPreferences={createBoardGrid(null)}
        primary={(control) => <button onClick={control.onSelect}>{control.label}</button>}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Split view" }));
    const left = screen.getByRole("region", { name: "Left view" });
    expect(within(left).getByRole("alert").textContent).toBe("Waiting for the board");
    expect(
      within(screen.getByRole("region", { name: "Right view" })).queryByRole("alert"),
    ).toBeNull();
    fireEvent.click(within(left).getByRole("button", { name: "Close left view" }));
    expect(
      within(screen.getByRole("region", { name: "Right view" })).getByRole("alert").textContent,
    ).toBe("Waiting for the board");
  } finally {
    message.mockRestore();
    contents.mockRestore();
  }
});
