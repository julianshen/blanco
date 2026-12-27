// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type * as ReactBoard from "@blanco/react";
import { collectRuleSet, createEditor, type Editor } from "@blanco/editor";
import { createLocalAdapter, createMemoryBackend } from "@blanco/local";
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
  type Status = "pending" | "ready" | "failed";
  const assets = new Map<string, { status: Status; retryable: boolean }>();
  let notify: ((id: string) => void) | undefined;
  let connection: ((status: { kind: string }) => void) | undefined;
  const discardStaged = vi.fn();
  const stage = vi.fn().mockResolvedValue({ ok: true, value: { assetId: "photo" } });
  const fence = vi.fn().mockResolvedValue({ ok: true, value: undefined });
  const execute = vi.fn().mockReturnValue({ ok: true, value: { affected: [] } });
  const session = {
    role: "owner",
    status: () => ({ kind: offline ? "offline" : "online", pending: 0 }),
    subscribeStatus: (listener: typeof connection) => {
      connection = listener;
      return () => {
        connection = undefined;
      };
    },
    capabilities: ["assets"],
    prepareReload: fence,
    snapshot: () => ({ scene: { nodes: [] } }),
    assets: {
      stage,
      discardStaged,
      status: (id: string) => assets.get(id)?.status ?? "pending",
      problem: (id: string) => ({
        message: "Store refused file",
        retryable: assets.get(id)?.retryable,
      }),
      retry: () => Promise.resolve({ ok: true }),
    },
    resources: {
      subscribe: (listener: (kind: string, id: string) => void) => {
        notify = (id) => {
          listener("asset", id);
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
  const view = (mounted: boolean) => (
    <OfflineProvider board={false}>
      {mounted && <Controls />}
      <OfflineStatus />
    </OfflineProvider>
  );
  const host = render(view(true));
  const pick = (name = "photo.png") =>
    fireEvent.change(screen.getByLabelText("Insert image file"), {
      target: { files: [new File(["data"], name, { type: "image/png" })] },
    });
  return {
    disconnect: () => {
      act(() => connection?.({ kind: "offline" }));
    },
    reconnect: () => {
      act(() => connection?.({ kind: "online" }));
    },
    unmountInsert: () => {
      host.rerender(view(false));
    },
    post,
    stage,
    discardStaged,
    fence,
    execute,
    pick,
    update: async () => fireEvent.click(await screen.findByRole("button", { name: "Update" })),
    setStatus: (status: Status, retryable = true, id = "photo") => {
      act(() => {
        assets.set(id, { status, retryable });
        notify?.(id);
      });
    },
  };
}

it("R8-H: a plain image error reserves space after a pending upload", async () => {
  const f = fixture();
  f.pick();
  const pending = await screen.findByText(/Upload pending/);
  expect(pending.closest("[data-blanco-occupied]")).toBeNull();
  f.setStatus("failed", false);
  const error = await screen.findByText("Store refused file");
  expect(error.closest("[data-blanco-occupied]")).not.toBeNull();
});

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
  await waitFor(() => {
    expect(screen.queryByText(/keep this tab open and retry the upload/i)).toBeNull();
  });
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
    await waitFor(() => {
      expect(screen.queryByText(/retry or dismiss/i)).toBeNull();
    });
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
  const waiting = await screen.findByText(/Waiting for image insertion/);
  expect(waiting.closest("[data-blanco-occupied]")).toBeNull();
  await act(async () => {
    settle({ ok: false, problem: { message: "Stale epoch" } });
    await settled;
  });
  const failed = await screen.findByRole("button", { name: "Dismiss insertion" });
  expect(failed.closest("[data-blanco-occupied]")).not.toBeNull();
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

it.each([false, true])(
  "R7-C: a re-pick tracks the new reservation when the original upload fails during hashing (other failure=%s)",
  async (otherFailure) => {
    const f = fixture();
    if (otherFailure) {
      f.stage.mockResolvedValueOnce({ ok: true, value: { assetId: "other" } });
      f.pick("other.png");
      await screen.findByText(/other.png · Upload pending/);
    }
    f.pick();
    await screen.findByText(/photo.png · Upload pending/);

    let finishStage!: (value: unknown) => void;
    const hashing = new Promise((resolve) => {
      finishStage = resolve;
    });
    f.stage.mockReturnValueOnce(hashing);
    f.pick();
    f.setStatus("failed", false);
    expect(screen.getByText("Store refused file")).toBeTruthy();
    if (otherFailure) f.setStatus("failed", false, "other");
    f.setStatus("pending");
    await act(async () => {
      finishStage({ ok: true, value: { assetId: "photo" } });
      await hashing;
    });
    expect(screen.getByText(/photo.png · Upload pending/)).toBeTruthy();
    expect(Boolean(screen.queryByText("Store refused file"))).toBe(otherFailure);
    await f.update();
    expect(f.fence).not.toHaveBeenCalled();
    f.setStatus("ready");
    await waitFor(() => {
      expect(f.post).toHaveBeenCalledOnce();
    });
    expect(f.execute).toHaveBeenCalledOnce();
    expect(f.execute).toHaveBeenCalledBefore(f.fence);
  },
);

it("R7-C: a retryable re-pick inserts once when the ready notification comes before stage resolves", async () => {
  const f = fixture();
  f.pick();
  await screen.findByText(/photo.png · Upload pending/);
  f.setStatus("failed");
  f.stage.mockImplementationOnce(() => {
    f.setStatus("ready");
    return Promise.resolve({ ok: true, value: { assetId: "photo" } });
  });
  f.pick();
  await waitFor(() => {
    expect(screen.getByLabelText<HTMLInputElement>("Insert image file").disabled).toBe(false);
  });
  expect(f.execute.mock.calls).toEqual([["core.asset.insert", { assetId: "photo" }, "toolbar"]]);
  expect(screen.queryByRole("button", { name: "Retry upload" })).toBeNull();
});

it("R7-C: dismissing two refused local insertions releases both stages of the same asset", async () => {
  const f = fixture(false);
  f.execute.mockReturnValue({ ok: false, problem: { message: "Attachment refused" } });
  f.pick();
  await screen.findByRole("button", { name: "Dismiss insertion" });
  f.pick();
  await waitFor(() => {
    expect(screen.getAllByRole("button", { name: "Dismiss insertion" })).toHaveLength(2);
  });
  for (const button of screen.getAllByRole("button", { name: "Dismiss insertion" })) {
    fireEvent.click(button);
  }
  expect(f.discardStaged.mock.calls).toEqual([["photo"], ["photo"]]);
});

it("R7-D: Dismiss insertion releases staged bytes on a real local board", async () => {
  const rules = collectRuleSet([]);
  if (!rules.ok) throw new Error(rules.problem.message);
  const opened = await createLocalAdapter({
    rules: rules.value,
    backend: createMemoryBackend(),
    actorId: "actor",
    tabId: "tab",
    clock: { now: () => 0, every: () => () => undefined },
  }).open({ boardId: "dismiss-local" });
  if (!opened.ok) throw new Error(opened.problem.message);
  const session = opened.value;
  const editor = createEditor(session, { plugins: [], newId: () => "image" });
  getEditor.mockReturnValue(editor);
  // A fenced session can stage the file, but refuses the subsequent node insertion.
  const fence = new AbortController();
  const check = new AbortController();
  try {
    expect((await session.prepareReload!(fence.signal)).ok).toBe(true);
    vi.stubGlobal("createImageBitmap", () => Promise.resolve({ close: () => undefined }));
    const bytes = Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAIAAAA8r+mnAAAAFUlEQVR42mMUP6rJgA0wMeAApEsAAGXMAQ0bvhEpAAAAAElFTkSuQmCC",
      ),
      (c) => c.charCodeAt(0),
    );
    const file = new File([bytes], "asset.png", { type: "image/png" });
    Object.defineProperty(file, "arrayBuffer", { value: () => Promise.resolve(bytes.buffer) });
    render(<InsertImage>{() => null}</InsertImage>);
    fireEvent.change(screen.getByLabelText("Insert image file"), { target: { files: [file] } });
    const dismiss = await screen.findByRole("button", { name: "Dismiss insertion" });
    fence.abort();
    const blocked = await session.prepareReload!(check.signal);
    if (blocked.ok) throw new Error("Unattached image allowed reload");
    expect(blocked.problem.message).toContain("Image insertion");
    check.abort();
    fireEvent.click(dismiss);
    expect(session.snapshot().scene.nodes).toHaveLength(0);
    expect(await session.prepareReload!(new AbortController().signal)).toMatchObject({ ok: true });
  } finally {
    fence.abort();
    check.abort();
    editor.dispose();
    await session.close();
  }
});

async function timedOutInsertion() {
  const f = fixture();
  let refuse!: () => void;
  let confirm!: () => void;
  const settled = new Promise((resolve) => {
    refuse = () => {
      resolve({ ok: false, problem: { message: "Stale epoch" } });
    };
    confirm = () => {
      resolve({ ok: true });
    };
  });
  f.execute.mockReturnValueOnce({ ok: true, value: { affected: [], receipt: { settled } } });
  f.pick();
  await screen.findByText(/Upload pending/);
  f.setStatus("ready");
  const button = await screen.findByRole("button", { name: "Update" });
  vi.useFakeTimers();
  try {
    fireEvent.click(button);
    act(() => {
      vi.advanceTimersByTime(15000);
    });
  } finally {
    vi.useRealTimers();
  }
  expect(screen.getByRole("alert").textContent).toContain("confirm insertion of photo.png");
  return {
    f,
    refuse: async () => {
      await act(async () => {
        refuse();
        await settled;
      });
    },
    confirm: async () => {
      await act(async () => {
        confirm();
        await settled;
      });
    },
  };
}

it("R8-D: a single timed-out insertion announces success when its receipt confirms", async () => {
  const { f, confirm } = await timedOutInsertion();
  await confirm();
  expect(screen.getByRole("alert").textContent).toBe("photo.png was added. Try again.");
  expect(f.post).not.toHaveBeenCalled();
});

it.each(["disconnect", "unmount", "another upload"] as const)(
  "R8-C: a named insertion timeout followed by %s requires a confirmed receipt for success",
  async (mode) => {
    const { f, confirm } = await timedOutInsertion();
    if (mode === "another upload") {
      f.stage.mockResolvedValueOnce({ ok: true, value: { assetId: "other" } });
      f.pick("other.png");
      await screen.findByText("other.png · Upload pending");
      await confirm();
      expect(screen.getByRole("alert").textContent).toContain("Still waiting");
      f.setStatus("ready", true, "other");
      await screen.findByText("photo.png was added. Try again.");
    } else if (mode === "disconnect") {
      f.disconnect();
      await waitFor(() => {
        expect(screen.queryByRole("region", { name: "Image insertion feedback" })).toBeNull();
        expect(screen.getByRole("alert").textContent).toContain("confirm insertion of photo.png");
      });
      f.reconnect();
      await screen.findByText("photo.png · Waiting for image insertion");
      expect(screen.getByRole("alert").textContent).toContain("confirm insertion of photo.png");
      await confirm();
      await screen.findByText("photo.png was added. Try again.");
    } else {
      f.unmountInsert();
      await waitFor(() => {
        expect(screen.queryByRole("alert")).toBeNull();
      });
    }
    expect(f.post).not.toHaveBeenCalled();
  },
);

it("R8-D: reconnect, refusal and retry follow the current insertion", async () => {
  const { f, refuse } = await timedOutInsertion();
  f.disconnect();
  f.reconnect();
  await refuse();
  await screen.findByText("The image could not be added. Retry or dismiss the insertion.");
  f.execute.mockReturnValueOnce({
    ok: true,
    value: { affected: [], receipt: { settled: new Promise(() => undefined) } },
  });
  fireEvent.click(screen.getByRole("button", { name: "Retry insertion" }));
  await waitFor(() => {
    expect(screen.getByRole("alert").textContent).toContain("confirm insertion of photo.png");
  });
});

it.each(["permanently refused", "unmounted"] as const)(
  "R8-E: only the confirmed file is named with a second file %s",
  async (mode) => {
    const { f, confirm } = await timedOutInsertion();
    f.stage.mockResolvedValueOnce({ ok: true, value: { assetId: "other" } });
    f.pick("other.png");
    await screen.findByText("other.png · Upload pending");
    if (mode === "permanently refused") {
      f.setStatus("failed", false, "other");
      await screen.findByText("Store refused file");
      await confirm();
    } else {
      await confirm();
      expect(screen.getByRole("alert").textContent).toContain("Still waiting");
      f.unmountInsert();
      await waitFor(() => {
        expect(screen.queryByText(/Still waiting/)).toBeNull();
      });
    }
    expect(screen.getByText("photo.png was added. Try again.")).toBeTruthy();
    expect(f.post).not.toHaveBeenCalled();
  },
);

it("R8-E: a stalled offline save does not wait on the board to confirm the outbox", async () => {
  const f = fixture(true, true);
  f.execute.mockReturnValueOnce({
    ok: true,
    value: { affected: [], receipt: { settled: new Promise(() => undefined) } },
  });
  f.fence.mockImplementationOnce(() => new Promise(() => undefined));
  f.pick();
  await screen.findByText(/Upload pending/);
  f.setStatus("ready");
  const button = await screen.findByRole("button", { name: "Update" });
  vi.useFakeTimers();
  try {
    fireEvent.click(button);
    expect(f.fence).toHaveBeenCalledOnce();
    act(() => {
      vi.advanceTimersByTime(15000);
    });
    expect(screen.getByRole("alert").textContent).toBe(
      "Still waiting for a save or image upload. Keep this tab open and try again.",
    );
    expect(f.post).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

async function refuseSecondInsertion(f: ReturnType<typeof fixture>) {
  f.stage.mockResolvedValueOnce({ ok: true, value: { assetId: "second" } });
  f.pick("second.png");
  await screen.findByText("second.png · Upload pending");
  f.execute.mockReturnValueOnce({ ok: false, problem: { message: "Role changed" } });
  f.setStatus("ready", true, "second");
  return screen.findByRole("button", { name: "Dismiss insertion" });
}

it("R8-E: Dismiss after another insertion's refusal does not resurrect the first success", async () => {
  const { f, confirm } = await timedOutInsertion();
  const dismiss = await refuseSecondInsertion(f);
  const refusal = "The image could not be added. Retry or dismiss the insertion.";
  await screen.findByText(refusal);
  await confirm();
  expect(screen.getByText(refusal)).toBeTruthy();
  fireEvent.click(dismiss);
  await waitFor(() => {
    expect(screen.queryByText(refusal)).toBeNull();
  });
  expect(document.querySelector(".demo-reload-message")).toBeNull();
  expect(f.post).not.toHaveBeenCalled();
});

it.each(["never requested", "timed out"] as const)(
  "R8-E: dismissing a refusal with an upload pending and Update %s",
  async (mode) => {
    const prior = mode === "timed out" ? await timedOutInsertion() : undefined;
    const f = prior?.f ?? fixture();
    const dismiss = await refuseSecondInsertion(f);
    if (prior) await prior.confirm();
    f.stage.mockResolvedValueOnce({ ok: true, value: { assetId: "third" } });
    f.pick("third.png");
    await screen.findByText("third.png · Upload pending");
    fireEvent.click(dismiss);
    if (prior)
      await screen.findByText(
        "Still waiting for a save or image upload. Keep this tab open and try again.",
      );
    else expect(document.querySelector(".demo-reload-message")).toBeNull();
    expect(screen.getByText("third.png · Upload pending")).toBeTruthy();
    expect(f.post).not.toHaveBeenCalled();
  },
);

it("R8-E: a receipt arriving while the insertion is hidden names the file immediately", async () => {
  const { f, confirm } = await timedOutInsertion();
  f.disconnect();
  expect(screen.queryByRole("region", { name: "Image insertion feedback" })).toBeNull();
  expect(screen.getByRole("alert").textContent).toContain("confirm insertion of photo.png");
  await confirm();
  expect(screen.getByRole("alert").textContent).toBe("photo.png was added. Try again.");
});

it("R8-G: re-picking into the same upload row releases only the extra stage claim", async () => {
  const f = fixture();
  f.pick();
  await screen.findByText(/Upload pending/);
  f.pick();
  await waitFor(() => {
    expect(f.discardStaged).toHaveBeenCalledExactlyOnceWith("photo");
  });
  f.execute.mockReturnValue({ ok: false, problem: { message: "Refused" } });
  f.setStatus("ready");
  fireEvent.click(await screen.findByRole("button", { name: "Dismiss insertion" }));
  expect(f.discardStaged.mock.calls).toEqual([["photo"], ["photo"]]);
  f.setStatus("ready");
  expect(f.execute).toHaveBeenCalledOnce();
  expect(screen.queryByText(/Waiting for image insertion/)).toBeNull();
});
