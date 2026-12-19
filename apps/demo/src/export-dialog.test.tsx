// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Scene } from "@blanco/model";
import type { Session, SessionStatus } from "@blanco/session";
import { BoardProvider } from "@blanco/react";
import { ExportDialog } from "./export-dialog";

const scrollIntoView = vi.fn();
beforeAll(() => {
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    value: scrollIntoView,
  });
});
afterAll(() => {
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
});
afterEach(() => {
  scrollIntoView.mockClear();
  cleanup();
  vi.restoreAllMocks();
});

function makeLargeSession(w: number, h: number): Session {
  const scene: Scene = {
    format: "blanco",
    version: 1,
    id: "board-p23",
    title: "Large board",
    nodes: [
      {
        id: "n1",
        type: "core.sticky",
        v: 1,
        parentId: null,
        order: "a",
        pose: { x: 0, y: 0, w, h, r: 0 },
        props: { color: "yellow" },
        texts: { body: "Big" },
        assetIds: [],
      },
    ],
    edges: [],
    assets: [],
  };
  const statusListeners = new Set<(s: SessionStatus) => void>();
  return {
    boardId: scene.id,
    role: "owner",
    capabilities: ["export"],
    snapshot: () => ({ scene, epoch: 1, seq: 1, pendingIds: [] }),
    subscribe: () => () => undefined,
    status: () => ({ kind: "local", durable: true }),
    subscribeStatus(listener) {
      statusListeners.add(listener);
      return () => {
        statusListeners.delete(listener);
      };
    },
    submit: () => ({ ok: true, value: { seq: 1, receipt: undefined } }) as never,
    text: () => {
      throw new Error("unused");
    },
    close: () => Promise.resolve(),
    assets: {
      read: () =>
        Promise.resolve({
          ok: false,
          problem: { code: "NOT_FOUND", message: "missing", requestId: "r", retryable: false },
        }),
    } as unknown as Session["assets"],
  };
}

describe("P23: ExportDialog PNG size, warning, and refuse states", () => {
  it("X-14: a failed selection export sends its original problem to the board", async () => {
    const source = makeLargeSession(80, 80);
    const onProblem = vi.fn();
    render(
      <BoardProvider session={source} plugins={[]} onProblem={onProblem}>
        <ExportDialog
          initialSelection
          preferences={{ current: { scale: "1×", transparent: false } }}
          source={source}
          container={{ current: document.body }}
          close={vi.fn()}
          restoreFocus={vi.fn()}
        />
      </BoardProvider>,
    );
    await screen.findByText("Export scope is empty");
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    fireEvent.click(screen.getByRole("switch", { name: "Include grid" }));
    await screen.findByText("Export scope is empty");
    expect(onProblem).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Download" }));
    expect(onProblem).toHaveBeenCalledTimes(1);
    expect(onProblem).toHaveBeenCalledWith({
      code: "VALIDATION",
      requestId: "export",
      retryable: false,
      message: "Export scope is empty",
    });
  });

  it("X-14: Copy reports a failed selection export exactly once", async () => {
    const source = makeLargeSession(80, 80);
    const onProblem = vi.fn();
    vi.stubGlobal("ClipboardItem", vi.fn());
    vi.stubGlobal(
      "navigator",
      Object.create(navigator, { clipboard: { value: { write: vi.fn() } } }),
    );
    try {
      render(
        <BoardProvider session={source} plugins={[]} onProblem={onProblem}>
          <ExportDialog
            initialSelection
            preferences={{ current: { scale: "1×", transparent: false } }}
            source={source}
            container={{ current: document.body }}
            close={vi.fn()}
            restoreFocus={vi.fn()}
          />
        </BoardProvider>,
      );
      await screen.findByText("Export scope is empty");
      expect(onProblem).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: /^Copy$/ }));
      expect(onProblem).toHaveBeenCalledTimes(1);
      expect(onProblem).toHaveBeenCalledWith(
        expect.objectContaining({ code: "VALIDATION", message: "Export scope is empty" }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows output size, warns above iOS limit, and disables Download above Chromium/side limit", async () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    // Node 2600x2000 + padding (12px total) => SVG ~2612 x 2012.
    // At 1x: ~5.25M px (normal). At 2x: 5224 x 4024 = 21,021,376 px (> 16,777,216 warn).
    const warnSession = makeLargeSession(2600, 2000);
    const container = { current: document.body };
    render(
      <BoardProvider session={warnSession} plugins={[]}>
        <ExportDialog
          preferences={{ current: { scale: "2×", transparent: false } }}
          source={warnSession}
          container={container}
          close={vi.fn()}
          restoreFocus={vi.fn()}
        />
      </BoardProvider>,
    );

    // Default scale is 2x -> warns about iPhone and iPad
    await screen.findByText(/MB in memory/u);
    expect(screen.getByText(/iPhone and iPad/u)).toBeTruthy();
    const download = screen.getByRole<HTMLButtonElement>("button", { name: "Download" });
    expect(download.disabled).toBe(false);

    // Switch to 1x -> under warn limit -> warning disappears
    fireEvent.click(screen.getByRole("button", { name: "1×" }));
    expect(screen.queryByText(/iPhone and iPad/u)).toBeNull();

    cleanup();

    // Node 10000x10000 -> at 2x: > 16,384 px per side -> refused and Download disabled
    const refuseSession = makeLargeSession(10000, 10000);
    render(
      <BoardProvider session={refuseSession} plugins={[]}>
        <ExportDialog
          preferences={{ current: { scale: "2×", transparent: false } }}
          source={refuseSession}
          container={container}
          close={vi.fn()}
          restoreFocus={vi.fn()}
        />
      </BoardProvider>,
    );
    await screen.findByText(/MB in memory/u);
    const refusedDownload = screen.getByRole<HTMLButtonElement>("button", { name: "Download" });
    expect(refusedDownload.disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toMatch(/16,384|limit/u);
  });
});
