// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Profiler } from "react";
import { afterEach, expect, it, vi } from "vitest";
import {
  editWarning,
  offlineReload,
  ReloadRefusal,
  saveError,
  type ReloadState,
} from "./offline-reload";
import { OfflineProvider, OfflineStatus, useBoardReloadMessage } from "./offline-status";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("D-03: a redundant requested worker releases Update for the next waiting worker", async () => {
  vi.stubEnv("PROD", true);
  const worker = () =>
    Object.assign(new EventTarget(), { state: "installed", postMessage: vi.fn() });
  const first = worker();
  const next = worker();
  class Registration extends EventTarget {
    readonly active = Object.assign(new EventTarget(), { state: "activated" });
    waiting: typeof first | null = first;
  }
  const registration = new Registration();
  vi.stubGlobal("navigator", {
    serviceWorker: Object.assign(new EventTarget(), {
      register: () => Promise.resolve(registration),
    }),
  });
  render(
    <OfflineProvider board={false}>
      <OfflineStatus />
    </OfflineProvider>,
  );
  const update = await screen.findByRole("button", { name: "Update" });
  fireEvent.click(update);
  fireEvent.click(update);
  await act(async () => {
    await Promise.resolve();
  });
  expect(first.postMessage).toHaveBeenCalledTimes(1);
  act(() => {
    first.state = "redundant";
    registration.waiting = null;
    first.dispatchEvent(new Event("statechange"));
  });
  expect(screen.getByRole("status").textContent).toBe("Ready offline");
  act(() => {
    registration.waiting = next;
    registration.dispatchEvent(new Event("updatefound"));
  });
  fireEvent.click(screen.getByRole("button", { name: "Update" }));
  await act(async () => {
    await Promise.resolve();
  });
  expect(next.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
});

function navigationView(board: boolean) {
  return (
    <OfflineProvider board={board} save={() => Promise.reject(new ReloadRefusal("Save refused."))}>
      <OfflineStatus />
      {board && <BoardLaneProbe />}
    </OfflineProvider>
  );
}

function navigationWorkers() {
  vi.stubEnv("PROD", true);
  const active = worker("old");
  const reg = Object.assign(new EventTarget(), registration(active));
  const workers = Object.assign(new EventTarget(), {
    controller: active,
    register: vi.fn(() => Promise.resolve(reg)),
  });
  vi.stubGlobal("navigator", { serviceWorker: workers });
  return workers;
}

it("D-03: navigation to a board keeps the controller change and Reload offer", async () => {
  const workers = navigationWorkers();
  const host = render(navigationView(false));
  await screen.findByText("Ready offline");
  act(() => {
    workers.controller = worker("next");
    workers.dispatchEvent(new Event("controllerchange"));
  });
  expect(screen.getByRole("button", { name: "Reload" })).toBeDefined();
  host.rerender(navigationView(true));
  expect(screen.getAllByLabelText("Offline availability").map((el) => el.textContent)).toEqual([
    "Updated in another tab",
    "Updated in another tab",
  ]);
  expect(screen.getByRole("button", { name: "Reload" })).toBeDefined();
  expect(workers.register).toHaveBeenCalledTimes(1);
});

it("D-03: navigation from a board and back keeps a showing refusal", async () => {
  const workers = navigationWorkers();
  const host = render(navigationView(true));
  await screen.findAllByText("Ready offline");
  act(() => {
    workers.controller = worker("next");
    workers.dispatchEvent(new Event("controllerchange"));
  });
  fireEvent.click(await screen.findByRole("button", { name: "Reload" }));
  await screen.findByText("Save refused.");
  host.rerender(navigationView(false));
  expect(screen.getByRole("alert").textContent).toBe("Save refused.");
  host.rerender(navigationView(true));
  expect(screen.getByRole("alert").textContent).toBe("Save refused.");
  expect(workers.register).toHaveBeenCalledTimes(1);
});

it("R8-K: a busy Update blocks replacement pages and releases only its own roots on refusal", async () => {
  const workers = navigationWorkers();
  let refuse!: (error: Error) => void;
  const pending = new Promise<void>((_, reject) => {
    refuse = reject;
  });
  const save = vi.fn(() => pending);
  const replacement = vi.fn(() => Promise.resolve());
  const view = (id: string) => (
    <OfflineProvider board={id !== "start"} save={id === "first" ? save : replacement}>
      <div key={id} className={id === "start" ? "gallery" : "blanco-root"}>
        <OfflineStatus />
        {id !== "start" && <BoardLaneProbe />}
      </div>
    </OfflineProvider>
  );
  const host = render(view("first"));
  await screen.findAllByText("Ready offline");
  act(() => {
    workers.controller = worker("next");
    workers.dispatchEvent(new Event("controllerchange"));
  });
  const root = () => host.container.querySelector<HTMLElement>(".gallery,.blanco-root")!;
  const first = root();
  fireEvent.click(screen.getByRole("button", { name: "Reload" }));
  const announcement = host.container.querySelector(".demo-offline-announcement[role=alert]");
  expect(first.inert).toBe(true);
  host.rerender(view("start"));
  const start = root();
  expect(start.inert).toBe(true);
  expect(host.container.querySelector(".demo-start-reload-strip")).toBe(announcement);
  host.rerender(view("second"));
  const second = root();
  const late = document.createElement("div");
  const other = document.createElement("div");
  late.className = other.className = "blanco-root";
  // Reflect inert as an attribute in jsdom so removing it delivers a mutation.
  Object.defineProperty(late, "inert", {
    get: () => late.hasAttribute("inert"),
    set: (on: boolean) => {
      late.toggleAttribute("inert", on);
    },
  });
  other.inert = true;
  host.container.append(late, other);
  await waitFor(() => {
    expect(late.inert).toBe(true);
  });
  late.removeAttribute("inert");
  await waitFor(() => {
    expect(late.inert).toBe(true);
  });
  expect(second.inert).toBe(true);
  expect(announcement?.isConnected).toBe(true);
  expect(announcement?.textContent).toBe("Saving before reload…");
  expect(save).toHaveBeenCalledOnce();
  expect(replacement).not.toHaveBeenCalled();
  await act(async () => {
    refuse(new ReloadRefusal("Save refused."));
    await pending.catch(() => undefined);
  });
  expect(screen.getByRole("alert").textContent).toBe("Save refused.");
  for (const page of [first, start, second, late]) expect(page.inert).toBe(false);
  expect(other.inert).toBe(true);
  host.rerender(view("third"));
  expect(root().inert).toBeFalsy();
});

it("R8-K: a refusal batched with Back exposes the start alert and the next Update once", async () => {
  vi.stubEnv("PROD", true);
  const reg = Object.assign(new EventTarget(), registration(worker("old"), worker("next")));
  vi.stubGlobal("navigator", {
    serviceWorker: Object.assign(new EventTarget(), { register: () => Promise.resolve(reg) }),
  });
  let refuse!: (error: Error) => void;
  const pending = new Promise<void>((_, reject) => {
    refuse = reject;
  });
  const view = (board: boolean) => (
    <OfflineProvider board={board} save={() => (board ? pending : Promise.resolve())}>
      <div className={board ? "blanco-root" : "gallery"} key={String(board)}>
        <OfflineStatus />
        {board && <BoardLaneProbe />}
      </div>
    </OfflineProvider>
  );
  const host = render(view(true));
  fireEvent.click(await screen.findByRole("button", { name: "Update" }));
  const announcement = host.container.querySelector('.demo-offline-announcement[role="alert"]');
  await act(async () => {
    refuse(new ReloadRefusal(saveError));
    await pending.catch(() => undefined);
    // Batch the route change with the state update that ends the attempt.
    host.rerender(view(false));
  });
  const exposed = () =>
    Array.from(
      host.container.querySelectorAll('[role="alert"]:not([inert], [inert] *)'),
      (el) => el.textContent,
    );
  expect(host.container.querySelector(".demo-start-reload-strip")).toBe(announcement);
  expect(exposed()).toEqual([saveError]);
  fireEvent.click(screen.getByRole("button", { name: "Update" }));
  expect(exposed()).toEqual(["Saving before reload…"]);
});

it.each([true, false])(
  "R8-K: navigation during insertion keeps the original save target (upload owner unmounted: %s)",
  async (unmount) => {
    const workers = navigationWorkers();
    const original = vi.fn(() => Promise.reject(new ReloadRefusal(saveError)));
    const replacement = vi.fn(() => Promise.resolve());
    const view = (start: boolean) => (
      <OfflineProvider board={!start} save={start ? replacement : original}>
        <div key={String(start)} className={start ? "gallery" : "blanco-root"}>
          <OfflineStatus />
          {unmount && !start && <span data-blanco-upload="pending" />}
        </div>
        {!unmount && !start && <span data-blanco-upload="pending" />}
      </OfflineProvider>
    );
    const host = render(view(false));
    await screen.findAllByText("Ready offline");
    act(() => {
      workers.controller = worker("next");
      workers.dispatchEvent(new Event("controllerchange"));
    });
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    expect(original).not.toHaveBeenCalled();
    host.rerender(view(true));
    await screen.findByText(saveError);
    expect(original).toHaveBeenCalledTimes(unmount ? 0 : 1);
    expect(replacement).not.toHaveBeenCalled();
    expect(host.container.querySelector<HTMLElement>(".gallery")?.inert).toBeFalsy();
  },
);

it("D-03: a first claim is quiet; replacing another tab's worker offers Reload until navigation", async () => {
  const statuses: ReloadState[] = [];
  const old = worker("old"),
    next = worker("next"),
    newer = worker("newer");
  const save = vi.fn(() => Promise.resolve());
  const reload = vi.fn();
  const flow = offlineReload(
    null,
    (s) => statuses.push(s),
    save,
    () => false,
    reload,
  );
  flow.changed(old);
  flow.sync(registration(old));
  expect(statuses.at(-1)?.status).toBe("Ready offline");
  flow.changed(next);
  flow.sync(registration(next));
  expect(statuses.at(-1)?.status).toBe("Updated in another tab");
  expect(reload).not.toHaveBeenCalled();
  flow.sync(registration(next, newer));
  expect(statuses.at(-1)?.status).toBe("Updated in another tab");
  await flow.apply();
  expect(vi.spyOn(newer, "postMessage").mock.calls).toHaveLength(1);
  flow.changed(newer);
  expect(reload).toHaveBeenCalledTimes(1);
  flow.dispose();
});

function worker(id: string): ServiceWorker {
  return Object.assign(new EventTarget(), {
    state: "activated",
    scriptURL: id,
    postMessage: vi.fn(),
  }) as unknown as ServiceWorker;
}
function registration(
  active: ServiceWorker,
  waiting: ServiceWorker | null = null,
): ServiceWorkerRegistration {
  return { active, waiting, installing: null } as ServiceWorkerRegistration;
}
it.each(["success", "failure", "timeout"] as const)(
  "D-03: Reload waits for one save: %s",
  async (outcome) => {
    vi.useFakeTimers();
    try {
      let resolve!: () => void, reject!: (error: Error) => void;
      const pending = new Promise<void>((yes, no) => {
        resolve = yes;
        reject = no;
      });
      const save = vi.fn((_signal: AbortSignal) => pending);
      const reload = vi.fn();
      const states: ReloadState[] = [];
      let editing = true;
      const flow = offlineReload(
        worker("old"),
        (s) => states.push(s),
        save,
        () => editing,
        reload,
      );
      const next = worker("next");
      flow.changed(next);
      flow.sync(registration(next));
      await flow.apply();
      expect(states.at(-1)?.message).toContain("Finish editing");
      expect(save).not.toHaveBeenCalled();
      editing = false;
      const applying = flow.apply();
      await flow.apply();
      expect(save).toHaveBeenCalledTimes(1);
      expect(reload).not.toHaveBeenCalled();
      if (outcome === "failure") reject(new Error("disk full"));
      else {
        if (outcome === "timeout") vi.runAllTimers();
        resolve();
      }
      await applying;
      expect(reload).toHaveBeenCalledTimes(outcome === "success" ? 1 : 0);
      if (outcome !== "success") {
        expect(save.mock.calls[0]?.[0].aborted).toBe(true);
        expect(states.at(-1)?.message).toContain("Keep this tab open");
      }
      flow.dispose();
    } finally {
      vi.useRealTimers();
    }
  },
);

it.each(["cleared", "removed"] as const)(
  "D-03: unfinished text and IME block Update until the field is %s",
  async (finish) => {
    vi.stubEnv("PROD", true);
    const pending = worker("next");
    const post = vi.spyOn(pending, "postMessage");
    const reg = Object.assign(new EventTarget(), registration(worker("old"), pending));
    vi.stubGlobal("navigator", {
      serviceWorker: Object.assign(new EventTarget(), { register: () => Promise.resolve(reg) }),
    });
    const view = (field: boolean) => (
      <OfflineProvider board={false}>
        <OfflineStatus />
        {field && <textarea aria-label="Draft" />}
      </OfflineProvider>
    );
    const host = render(view(true));
    const update = await screen.findByRole("button", { name: "Update" });
    const input = screen.getByLabelText("Draft");
    input.focus();
    fireEvent.compositionStart(input);
    fireEvent.click(update);
    expect(screen.getByRole("alert").textContent).toContain("Finish editing");
    expect(post).not.toHaveBeenCalled();
    fireEvent.compositionEnd(input);
    fireEvent.input(input, { target: { value: "draft" } });
    fireEvent.click(update);
    expect(post).not.toHaveBeenCalled();
    if (finish === "cleared") {
      fireEvent.input(input, { target: { value: "" } });
      expect(input.isConnected).toBe(true);
    } else host.rerender(view(false));
    await vi.waitFor(() => {
      expect(screen.queryByRole("alert")).toBeNull();
    });
    fireEvent.click(update);
    await act(async () => {
      await Promise.resolve();
    });
    expect(post).toHaveBeenCalledTimes(1);
  },
);

it.each([
  ["text", "Board title", "Title", ""],
  ["number", "Start X", "10", "42"],
] as const)("R7-B: a changed %s field stays on the page", async (type, label, initial, next) => {
  vi.stubEnv("PROD", true);
  const pending = worker("next");
  const reg = Object.assign(new EventTarget(), registration(worker("old"), pending));
  vi.stubGlobal("navigator", {
    serviceWorker: Object.assign(new EventTarget(), { register: () => Promise.resolve(reg) }),
  });
  render(
    <OfflineProvider board={false}>
      <OfflineStatus />
      <input type={type} aria-label={label} defaultValue={initial} />
    </OfflineProvider>,
  );
  const update = await screen.findByRole("button", { name: "Update" });
  const input = screen.getByLabelText(label);
  input.focus();
  fireEvent.input(input, { target: { value: next } });
  fireEvent.click(update);
  expect((await screen.findByRole("alert")).textContent).toMatch(/finish|apply/i);
  expect(vi.spyOn(pending, "postMessage")).not.toHaveBeenCalled();
});

it.each(["ready", "failed"] as const)(
  "R7-B: wait for the image owner to submit before fencing (%s)",
  async (outcome) => {
    vi.stubEnv("PROD", true);
    const pending = worker("next");
    const reg = Object.assign(new EventTarget(), registration(worker("old"), pending));
    vi.stubGlobal("navigator", {
      serviceWorker: Object.assign(new EventTarget(), { register: () => Promise.resolve(reg) }),
    });
    const save = vi.fn(() => Promise.resolve());
    const view = (upload?: string) => (
      <OfflineProvider board={false} save={save}>
        <OfflineStatus />
        <input type="file" data-blanco-upload={upload} />
      </OfflineProvider>
    );
    const host = render(view("pending"));
    fireEvent.click(await screen.findByRole("button", { name: "Update" }));
    expect(save).not.toHaveBeenCalled();
    host.rerender(view(outcome === "failed" ? "failed" : undefined));
    if (outcome === "failed") {
      await vi.waitFor(() => {
        expect(screen.getByRole("alert").textContent).toMatch(/upload failed/i);
      });
      expect(save).not.toHaveBeenCalled();
      expect(vi.spyOn(pending, "postMessage")).not.toHaveBeenCalled();
    } else
      await vi.waitFor(() => {
        expect(vi.spyOn(pending, "postMessage")).toHaveBeenCalledOnce();
      });
  },
);

it("R7-B: a staged choice alone blocks Update until its container clears", async () => {
  vi.stubEnv("PROD", true);
  const next = worker("next");
  const reg = Object.assign(new EventTarget(), registration(worker("old"), next));
  vi.stubGlobal("navigator", {
    serviceWorker: Object.assign(new EventTarget(), { register: () => Promise.resolve(reg) }),
  });
  const view = (dirty: boolean) => (
    <OfflineProvider board={false}>
      <OfflineStatus />
      <section data-blanco-pending-text={dirty}>Choice</section>
    </OfflineProvider>
  );
  const host = render(view(true));
  const update = await screen.findByRole("button", { name: "Update" });
  fireEvent.click(update);
  expect(screen.getByRole("alert").textContent).toContain("apply pending choices");
  expect(vi.spyOn(next, "postMessage")).not.toHaveBeenCalled();
  host.rerender(view(false));
  await vi.waitFor(() => {
    expect(screen.queryByRole("alert")).toBeNull();
  });
  fireEvent.click(update);
  await vi.waitFor(() => {
    expect(vi.spyOn(next, "postMessage")).toHaveBeenCalledOnce();
  });
});

it.each(["before timeout", "after timeout"] as const)(
  "R7-D: Update reports a photo refusal %s without activating",
  async (timing) => {
    vi.stubEnv("PROD", true);
    const next = worker("next");
    const post = vi.spyOn(next, "postMessage");
    const reg = Object.assign(new EventTarget(), registration(worker("old"), next));
    vi.stubGlobal("navigator", {
      serviceWorker: Object.assign(new EventTarget(), { register: () => Promise.resolve(reg) }),
    });
    const view = (pending: boolean) => (
      <OfflineProvider board={false}>
        <OfflineStatus />
        {pending ? (
          <div data-blanco-upload="pending" data-blanco-insertion-name="panel.png" />
        ) : (
          <div data-blanco-upload="photo-failed" />
        )}
      </OfflineProvider>
    );
    const host = render(view(true));
    const button = await screen.findByRole("button", { name: "Update" });
    vi.useFakeTimers();
    try {
      fireEvent.click(button);
      if (timing === "after timeout")
        act(() => {
          vi.advanceTimersByTime(15000);
        });
    } finally {
      vi.useRealTimers();
    }
    expect(screen.getByRole("alert").textContent).toContain("confirm insertion of panel.png");
    host.rerender(view(false));
    await screen.findByText("The photo could not be attached. Retry or dismiss the photo.");
    expect(screen.getByRole("alert").textContent).toBe(
      "The photo could not be attached. Retry or dismiss the photo.",
    );
    host.rerender(
      <OfflineProvider board={false}>
        <OfflineStatus />
      </OfflineProvider>,
    );
    await waitFor(() => {
      expect(screen.queryByRole("alert")).toBeNull();
    });
    expect(post).not.toHaveBeenCalled();
  },
);

it("R7-D: Update names an insertion that is still awaiting confirmation", async () => {
  vi.stubEnv("PROD", true);
  const next = worker("next");
  const reg = Object.assign(new EventTarget(), registration(worker("old"), next));
  vi.stubGlobal("navigator", {
    serviceWorker: Object.assign(new EventTarget(), { register: () => Promise.resolve(reg) }),
  });
  const view = (names: string[]) => (
    <OfflineProvider board={false}>
      <OfflineStatus />
      {names.map((name) => (
        <div key={name} data-blanco-upload="pending" data-blanco-insertion-name={name}>
          {name}
        </div>
      ))}
    </OfflineProvider>
  );
  const activate = vi.spyOn(next, "postMessage");
  const host = render(view(["first.png", "second.png"]));
  fireEvent.click(await screen.findByRole("button", { name: "Update" }));
  expect(screen.getByRole("alert").textContent).toContain("insertion of first.png");
  host.rerender(view(["second.png"]));
  await waitFor(() => {
    expect(screen.getByRole("alert").textContent).toContain("insertion of second.png");
  });
  expect(activate).not.toHaveBeenCalled();
  host.rerender(view([]));
  await waitFor(() => {
    expect(screen.getByRole("alert").textContent).toBe("Saving before reload…");
  });
});

it.each(["refusal", "save error", "no worker", "timeout", "edit after named timeout"] as const)(
  "R8-B: later insertion changes preserve the reload message (%s)",
  async (mode) => {
    vi.useFakeTimers();
    try {
      const old = worker("old"),
        next = worker("next");
      const states: ReloadState[] = [];
      let name: string | undefined = "first.png";
      let editing = false;
      let finish!: () => void;
      const pending = new Promise<void>((resolve) => {
        finish = resolve;
      });
      const flow = offlineReload(
        old,
        (s) => states.push(s),
        () => {
          if (mode === "refusal") return Promise.reject(new ReloadRefusal("Retry the photo."));
          if (mode === "save error") return Promise.reject(new Error("Disk error"));
          return pending;
        },
        () => editing,
        vi.fn(),
        () => name,
      );
      flow.sync(registration(old, next));
      const applying = flow.apply();
      const message = () => states.at(-1)?.message;
      expect(message()).toBe("first.png");
      let expected: string;
      if (mode === "refusal" || mode === "save error") {
        expected = mode === "refusal" ? "Retry the photo." : saveError;
      } else if (mode === "no worker") {
        flow.sync(registration(old));
        finish();
        expected = "Still waiting for a save or image upload. Keep this tab open and try again.";
      } else {
        if (mode === "timeout") name = undefined;
        vi.advanceTimersByTime(15000);
        finish();
        if (mode === "edit after named timeout") {
          expect(message()).toBe("first.png");
          name = "second.png";
          flow.insertionsChanged();
          expect(message()).toBe("second.png");
          editing = true;
          await flow.apply();
          expected = editWarning;
        } else
          expected = "Still waiting for a save or image upload. Keep this tab open and try again.";
      }
      await applying;
      expect(message()).toBe(expected);
      name = "third.png";
      flow.insertionsChanged();
      expect(message()).toBe(expected);
      flow.dispose();
    } finally {
      vi.useRealTimers();
    }
  },
);

it.each(["completion", "release"] as const)("R8-C: named image tracking after %s", async (mode) => {
  vi.useFakeTimers();
  try {
    let name: string | undefined = "first.png";
    const states: ReloadState[] = [];
    const flow = offlineReload(
      null,
      (s) => states.push(s),
      () => Promise.resolve(),
      () => false,
      vi.fn(),
      () => name,
      undefined,
      () => ({ confirmedName: "second.png" }),
    );
    const old = worker("old"),
      next = worker("next");
    flow.sync(registration(old, next));
    await flow.apply();
    const message = () => states.at(-1)?.message;
    if (mode === "release") {
      flow.dispose();
      const count = states.length;
      name = "other.png";
      flow.insertionsChanged();
      expect(states).toHaveLength(count);
      return;
    }
    vi.advanceTimersByTime(15000);
    expect(states.at(-1)?.busy).toBe(false);
    expect(message()).toBe("first.png");
    name = "second.png";
    flow.insertionsChanged();
    expect(message()).toBe("second.png");
    name = undefined;
    flow.insertionsChanged();
    expect(message()).toBe("second.png was added. Try again.");
    name = "another.png";
    flow.insertionsChanged();
    expect(message()).toBe("second.png was added. Try again.");
    await flow.apply();
    expect(message()).toBe("another.png");
    flow.dispose();
  } finally {
    vi.useRealTimers();
  }
});

function BoardLaneProbe() {
  const message = useBoardReloadMessage();
  return message && <span role="alert">{message}</span>;
}

it.each(["save refusal", "timeout", "draft", "named insertion"] as const)(
  "R8-F: one exposed announcement at each reload transition (%s)",
  async (mode) => {
    vi.stubEnv("PROD", true);
    const reg = Object.assign(new EventTarget(), registration(worker("old"), worker("next")));
    vi.stubGlobal("navigator", {
      serviceWorker: Object.assign(new EventTarget(), { register: () => Promise.resolve(reg) }),
    });
    let reject!: (error: Error) => void;
    const pending = new Promise<void>((_, no) => {
      reject = no;
    });
    const snapshots: string[][] = [];
    const sample = () => {
      const current = Array.from(
        document.querySelectorAll('[role="alert"]:not([inert], [inert] *)'),
      ).map((el) => (el.closest(".blanco-root") ? "lane: " : "outside: ") + el.textContent);
      if (JSON.stringify(current) !== JSON.stringify(snapshots.at(-1))) snapshots.push(current);
    };
    const view = (draft: boolean, file?: string) => (
      <Profiler id="reload" onRender={sample}>
        <OfflineProvider board save={() => pending}>
          <div className="blanco-root">
            <OfflineStatus />
            <BoardLaneProbe />
            {draft && <input data-blanco-pending-text="true" />}
            {file && <div data-blanco-upload="pending" data-blanco-insertion-name={file} />}
          </div>
        </OfflineProvider>
      </Profiler>
    );
    const named = mode === "named insertion";
    const host = render(view(mode === "draft", named ? "one.png" : undefined));
    const button = await screen.findByRole("button", { name: "Update" });
    const root = host.container.querySelector(".blanco-root")!;
    // Record the exact DOM exposed when inert changes, even between React commits.
    Object.defineProperty(root, "inert", {
      get: () => root.hasAttribute("inert"),
      set: (on: boolean) => {
        root.toggleAttribute("inert", on);
        sample();
      },
    });
    vi.useFakeTimers();
    try {
      fireEvent.click(button);
      if (mode === "draft") {
        host.rerender(view(false));
        await act(async () => {
          await Promise.resolve();
        });
        expect(snapshots).toEqual([[], ["lane: " + editWarning], []]);
      } else {
        const waiting = (name: string) =>
          "Waiting for the board to confirm insertion of " +
          name +
          ". Keep this tab open and try again.";
        const first = named ? waiting("one.png") : "Saving before reload…";
        const reason =
          mode === "save refusal"
            ? "Refused."
            : named
              ? first
              : "Still waiting for a save or image upload. Keep this tab open and try again.";
        await act(async () => {
          if (mode === "save refusal") reject(new ReloadRefusal(reason));
          else vi.advanceTimersByTime(15000);
          await Promise.resolve();
        });
        const expected = [[], ["outside: " + first]];
        if (reason !== first) expected.push(["outside: " + reason]);
        expected.push(["lane: " + reason]);
        if (named) {
          host.rerender(view(false, "two.png"));
          await act(async () => {
            await Promise.resolve();
          });
          host.rerender(view(false));
          await act(async () => {
            await Promise.resolve();
          });
          expected.push(["lane: " + waiting("two.png")], []);
        }
        expect(snapshots).toEqual(expected);
      }
    } finally {
      vi.useRealTimers();
    }
  },
);
