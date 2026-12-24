// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type * as ReactBoard from "@blanco/react";
import type { Editor } from "@blanco/editor";
import type { SharedClientSession } from "@blanco/shared-client";
import { InsertImage } from "./insert-image";
import { OfflineProvider, OfflineStatus, useOfflineSession } from "./offline-status";

const { getEditor } = vi.hoisted(() => ({ getEditor: vi.fn<() => Editor>() }));
vi.mock("@blanco/react", async (importOriginal) => ({
  ...(await importOriginal<typeof ReactBoard>()),
  useEditor: getEditor,
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function fixture(shared = true, offline = false) {
  vi.stubEnv("PROD", true);
  const post = vi.fn();
  const next = Object.assign(new EventTarget(), { state: "installed", postMessage: post });
  const active = Object.assign(new EventTarget(), { state: "activated" });
  const reg = Object.assign(new EventTarget(), { active, waiting: next, installing: null });
  vi.stubGlobal("navigator", {
    serviceWorker: Object.assign(new EventTarget(), {
      controller: active,
      register: () => Promise.resolve(reg),
    }),
  });
  let status: "pending" | "ready" | "failed" = "pending";
  let retryable = true;
  let notify: (() => void) | undefined;
  const stage = vi.fn().mockResolvedValue({ ok: true, value: { assetId: "photo" } });
  const fence = vi.fn().mockResolvedValue({ ok: true, value: undefined });
  const execute = vi.fn().mockReturnValue({ ok: true, value: { affected: [] } });
  const session = {
    role: "owner",
    status: () => ({ kind: offline ? "offline" : "online", pending: 0 }),
    subscribeStatus: () => () => undefined,
    capabilities: ["assets"],
    prepareReload: fence,
    snapshot: () => ({ scene: { nodes: [] } }),
    assets: {
      stage,
      status: () => status,
      problem: () => ({ message: "Store refused file", retryable }),
      retry: () => Promise.resolve({ ok: true }),
    },
    resources: {
      subscribe: (listener: (kind: string, id: string) => void) => {
        notify = () => {
          listener("asset", "photo");
        };
        return () => {
          notify = undefined;
        };
      },
    },
  } as unknown as SharedClientSession;
  getEditor.mockReturnValue({ session, execute } as unknown as Editor);
  function Controls() {
    useOfflineSession(session);
    return <InsertImage {...(shared ? { shared: session } : {})}>{() => null}</InsertImage>;
  }
  render(
    <OfflineProvider board={false}>
      <Controls />
      <OfflineStatus />
    </OfflineProvider>,
  );
  const pick = () =>
    fireEvent.change(screen.getByLabelText("Insert image file"), {
      target: { files: [new File(["data"], "photo.png", { type: "image/png" })] },
    });
  return {
    post,
    stage,
    fence,
    execute,
    pick,
    update: async () => fireEvent.click(await screen.findByRole("button", { name: "Update" })),
    setStatus: (value: typeof status, canRetry = true) => {
      act(() => {
        status = value;
        retryable = canRetry;
        notify?.();
      });
    },
  };
}

it("R7-B: outright file rejection leaves Update available", async () => {
  const f = fixture();
  f.stage.mockResolvedValue({ ok: false, problem: { message: "Invalid PNG", retryable: false } });
  f.pick();
  await screen.findByText("Invalid PNG");
  await f.update();
  await waitFor(() => {
    expect(f.post).toHaveBeenCalledOnce();
  });
  expect(f.execute).not.toHaveBeenCalled();
});

it("R7-B: pending InsertImage is inserted before Update fences the session", async () => {
  const f = fixture();
  f.pick();
  await screen.findByText(/photo.png · Upload pending/);
  await f.update();
  expect(f.fence).not.toHaveBeenCalled();
  f.setStatus("ready");
  await waitFor(() => {
    expect(f.post).toHaveBeenCalledOnce();
  });
  expect(f.execute).toHaveBeenCalledWith("core.asset.insert", { assetId: "photo" }, "toolbar");
  expect(f.execute).toHaveBeenCalledBefore(f.fence);
});

it("R7-B: retryable upload blocks Update and a permanent refusal releases it", async () => {
  const f = fixture();
  f.pick();
  await screen.findByText(/photo.png · Upload pending/);
  f.setStatus("failed");
  const retry = screen.getByRole("button", { name: "Retry upload" });
  await f.update();
  await screen.findByText(/keep this tab open and retry the upload/i);
  expect(f.fence).not.toHaveBeenCalled();
  fireEvent.click(retry);
  f.setStatus("pending");
  f.setStatus("failed", false);
  expect(screen.queryByRole("button", { name: "Retry upload" })).toBeNull();
  await f.update();
  await waitFor(() => {
    expect(f.post).toHaveBeenCalledOnce();
  });
});

it.each([true, false])(
  "R7-B: refused insertion blocks Update until dismissed (shared=%s)",
  async (shared) => {
    const f = fixture(shared);
    f.execute.mockReturnValue({ ok: false, problem: { message: "Role changed" } });
    f.pick();
    if (shared) {
      await screen.findByText(/Upload pending/);
      await f.update();
      f.setStatus("ready");
    } else {
      await waitFor(() => {
        expect(f.execute).toHaveBeenCalledOnce();
      });
      await f.update();
    }
    await screen.findByRole("button", { name: "Dismiss insertion" });
    expect(f.fence).not.toHaveBeenCalled();
    await screen.findByText(/retry or dismiss/i);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss insertion" }));
    await f.update();
    await waitFor(() => {
      expect(f.post).toHaveBeenCalledOnce();
    });
  },
);

it("R7-B: Update waits for insertion settlement and stays open on refusal", async () => {
  const f = fixture();
  let settle!: (result: unknown) => void;
  const settled = new Promise<unknown>((resolve) => {
    settle = resolve;
  });
  f.execute.mockReturnValueOnce({ ok: true, value: { affected: [], receipt: { settled } } });
  f.pick();
  await screen.findByText(/Upload pending/);
  await f.update();
  f.setStatus("ready");
  await act(async () => {
    await Promise.resolve();
  });
  expect(f.fence).not.toHaveBeenCalled();
  await act(async () => {
    settle({ ok: false, problem: { message: "Stale epoch" } });
    await settled;
  });
  await screen.findByText(/Stale epoch/);
  await screen.findByText(/retry or dismiss/i);
  expect(f.post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Retry insertion" }));
  await f.update();
  await waitFor(() => {
    expect(f.post).toHaveBeenCalledOnce();
  });
  expect(f.execute).toHaveBeenCalledTimes(2);
});

it("R7-B: an offline insert uses the outbox durability fence without waiting for an acknowledgement", async () => {
  const f = fixture(true, true);
  f.execute.mockReturnValue({
    ok: true,
    value: { affected: [], receipt: { settled: new Promise(() => undefined) } },
  });
  f.pick();
  await screen.findByText(/Upload pending/);
  f.setStatus("ready");
  await f.update();
  await waitFor(() => {
    expect(f.post).toHaveBeenCalledOnce();
  });
  expect(f.execute).toHaveBeenCalledBefore(f.fence);
});
