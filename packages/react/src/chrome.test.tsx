// @vitest-environment jsdom
import { useBoardPanel } from "./board-chrome";
import { EDIT_TEXT_ID } from "./canvas-editing";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Session, SessionStatus, Settlement } from "@blanco/session";
import { Board } from "./board";
import { BoardProvider } from "./board-provider";
import { BOARD_KEYMAP } from "./board-shortcuts";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";
import { useEditor } from "./hooks";

afterEach(cleanup);
const plugins = [] as const;
function mount(session: Session, shortcuts?: Readonly<Record<string, string>>) {
  function FocusTarget() {
    const editor = useEditor();
    return (
      <>
        <input aria-label="Text field" />
        <div tabIndex={0} aria-label={editor.session.boardId} />
      </>
    );
  }
  return (
    <BoardProvider session={session} plugins={plugins} {...(shortcuts ? { shortcuts } : {})}>
      <Board.Header />
      <Board.Toolbar />
      <FocusTarget />
    </BoardProvider>
  );
}

it("D-05: shortcuts are remapped within one board and leave native text and composition alone", () => {
  const first = createFakeSession();
  const second = createFakeSession();
  render(
    <>
      <section aria-label="First">{mount(first.session, { "core.node.create": "Alt+J" })}</section>
      <section aria-label="Second">{mount(second.session)}</section>
    </>,
  );
  const one = within(screen.getByRole("region", { name: "First" }));
  const two = within(screen.getByRole("region", { name: "Second" }));
  const area = one.getByLabelText(first.session.boardId);
  const sticky = one.getByRole("button", { name: "Sticky note" });
  expect(sticky.getAttribute("aria-keyshortcuts")).toBe("Alt+J");
  const hint = sticky.getAttribute("aria-describedby");
  expect(hint && document.getElementById(hint)?.textContent).toBe("Sticky note · Alt+J");
  fireEvent.keyDown(area, { key: "n" });
  fireEvent.keyDown(one.getByRole("textbox"), { key: "j", altKey: true });
  fireEvent.keyDown(area, { key: "j", altKey: true, isComposing: true });
  fireEvent.compositionStart(area);
  fireEvent.keyDown(area, { key: "j", altKey: true });
  expect(first.submitted).toHaveLength(0);
  fireEvent.compositionEnd(area);
  fireEvent.keyDown(area, { key: "j", altKey: true });
  fireEvent.keyDown(area, { key: "Enter" });
  expect(first.submitted[0]?.ops[0]?.op).toBe("node.add");
  expect(second.submitted).toHaveLength(0);
  fireEvent.keyDown(two.getByLabelText(second.session.boardId), { key: "n" });
  fireEvent.keyDown(two.getByLabelText(second.session.boardId), { key: "Enter" });
  expect(second.submitted).toHaveLength(1);
  expect(first.submitted).toHaveLength(1);
});

it("hard rule 8: the header follows live durability, tab-only, connection and read-only states", () => {
  const fake = createFakeSession();
  let status: SessionStatus = { kind: "opening" };
  const listeners = new Set<(status: SessionStatus) => void>();
  const session: Session = {
    ...fake.session,
    status: () => status,
    subscribeStatus(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  const rendered = render(mount(session));
  expect(screen.getByRole("status").textContent).toBe("Opening…");
  expect(screen.getByText("Test Board")).toBeTruthy();
  const cases: readonly [SessionStatus, string][] = [
    [{ kind: "local", durable: false }, "Saving…"],
    [{ kind: "local", durable: true }, "Saved locally"],
    [{ kind: "local", durable: false, tabOnly: true }, "This tab only"],
    [{ kind: "online", pending: 2 }, "Pending sync · 2 changes"],
    [{ kind: "online", pending: 0 }, "Synced"],
    [{ kind: "offline", pending: 2 }, "Offline · Pending sync · 2 changes"],
    [{ kind: "read-only", reason: "lease" }, "Open in another tab"],
    [{ kind: "read-only", reason: "epoch" }, "A version was restored"],
    [{ kind: "read-only", reason: "role" }, "Your access changed"],
    [{ kind: "read-only", reason: "version" }, "View only"],
    [{ kind: "closed" }, "Closed"],
  ];
  for (const [next, copy] of cases) {
    act(() => {
      status = next;
      for (const listener of listeners) listener(status);
    });
    expect(screen.getByRole("status").textContent).toBe(copy);
  }
  rendered.unmount();
  expect(listeners.size).toBe(0);
});

it("C-06 T-07: the shared save label counts transactions and waits for uploads", () => {
  const { session: base } = createFakeSession();
  const session: Session = { ...base, status: () => ({ kind: "online", pending: 2 }) };
  const view = (pendingTransactions: number) => (
    <BoardProvider session={session} plugins={plugins}>
      <Board.Header pendingTransactions={pendingTransactions} />
    </BoardProvider>
  );
  const rendered = render(view(1));
  expect(screen.getByRole("status", { name: "Save state" }).textContent).toBe(
    "Pending sync · 1 change",
  );
  rendered.rerender(view(0));
  expect(screen.getByRole("status", { name: "Save state" }).textContent).toBe("Syncing");
});

it("C-04: undo exposes its availability reason and explains authoritative noop and partial outcomes", async () => {
  const fake = createFakeSession();
  let target: string | null = null;
  let outcome: Settlement["outcome"] = "noop";
  const listeners = new Set<() => void>();
  const session: Session = {
    ...fake.session,
    history: {
      undoTarget: () => target,
      redoTarget: () => null,
      subscribe(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    },
    submit(ops) {
      const result = fake.session.submit(ops);
      if (!result.ok) return result;
      return {
        ok: true,
        value: {
          ...result.value,
          settled: Promise.resolve({
            ok: true,
            value: {
              seq: 2,
              epoch: 1,
              outcome,
              skipped: [{ id: "n1", field: "pose", reason: "Changed by a later edit" }],
            },
          }),
        },
      };
    },
  };
  render(mount(session));
  const undo = screen.getByRole("button", { name: "Undo" });
  expect(undo.getAttribute("aria-disabled")).toBe("true");
  const description = undo.getAttribute("aria-describedby");
  expect(description && document.getElementById(description)?.textContent).toContain(
    "Nothing to undo",
  );
  fireEvent.click(undo);
  expect(fake.submitted).toHaveLength(0);
  act(() => {
    target = "txn-prev";
    for (const listener of listeners) listener();
  });
  await waitFor(() => {
    expect(undo.getAttribute("aria-disabled")).not.toBe("true");
  });
  fireEvent.click(undo);
  await screen.findByText("Nothing was undone. Position · Changed by a later edit");
  outcome = "partial";
  fireEvent.click(undo);
  await screen.findByText("Part of the change was undone. Position · Changed by a later edit");
  outcome = "applied";
  fireEvent.click(undo);
  await waitFor(() => {
    expect(screen.queryByText(/Changed by a later edit/)).toBeNull();
  });
});

it("hard rule 8: a quota failure is announced even after the pending write rolls back", async () => {
  const fake = createFakeSession();
  const session: Session = {
    ...fake.session,
    status: () => ({ kind: "local", durable: true }),
    submit(ops) {
      const result = fake.session.submit(ops);
      if (!result.ok) return result;
      return {
        ok: true,
        value: {
          ...result.value,
          settled: Promise.resolve({
            ok: false,
            problem: {
              code: "QUOTA",
              message: "Write exceeded storage quota",
              requestId: "quota-test",
              retryable: false,
            },
          }),
        },
      };
    },
  };
  render(mount(session));
  expect(screen.getByRole("status").textContent).toBe("Saved locally");
  fireEvent.click(screen.getByRole("button", { name: "Sticky note" }));
  fireEvent.keyDown(screen.getByLabelText(fake.session.boardId), { key: "Enter" });
  await screen.findByText("Local storage full");
  expect(screen.getByRole("status").textContent).toBe("Local storage full");
});

it("D-05: removing one provider leaves the other provider's shortcuts active", () => {
  const first = createFakeSession();
  const second = createFakeSession();
  const left = mount(first.session);
  const right = mount(second.session);
  const rendered = render(
    <>
      {left}
      {right}
    </>,
  );
  fireEvent.keyDown(screen.getAllByLabelText(first.session.boardId)[0]!, { key: "n" });
  fireEvent.keyDown(screen.getAllByLabelText(first.session.boardId)[0]!, { key: "Enter" });
  rendered.rerender(
    <>
      {null}
      {right}
    </>,
  );
  fireEvent.keyDown(screen.getByLabelText(second.session.boardId), { key: "n" });
  fireEvent.keyDown(screen.getByLabelText(second.session.boardId), { key: "Enter" });
  expect(first.submitted).toHaveLength(1);
  expect(second.submitted).toHaveLength(1);
});

it("RV43-05: toggling Shapes popup in desktop toolbar does not re-evaluate Sticky/action preflight", () => {
  const { session } = createFakeSession();
  let capturedEditor!: ReturnType<typeof useEditor>;
  function Capture() {
    capturedEditor = useEditor();
    return null;
  }
  render(
    <BoardProvider session={session} plugins={[]}>
      <Board.Toolbar />
      <Capture />
    </BoardProvider>,
  );
  const availSpy = vi.spyOn(capturedEditor, "availability");
  fireEvent.click(screen.getByRole("button", { name: "Shapes" }));
  expect(screen.getByRole("button", { name: "Rectangle" })).toBeTruthy();
  expect(availSpy).not.toHaveBeenCalled();
  availSpy.mockRestore();
});

it.each(["status", "scene"] as const)(
  "TASK65-05: a role notification on %s updates chrome with an unchanged scene and status",
  (channel) => {
    const fake = createFakeSession();
    let role: Session["role"] = "viewer";
    const status: SessionStatus = { kind: "online", pending: 0 };
    const snapshot = fake.session.snapshot();
    const statusListeners = new Set<(value: SessionStatus) => void>();
    const session: Session = {
      ...fake.session,
      get role() {
        return role;
      },
      snapshot: () => snapshot,
      status: () => status,
      subscribeStatus(listener) {
        statusListeners.add(listener);
        return () => {
          statusListeners.delete(listener);
        };
      },
    };
    function update(next: Session["role"]): void {
      act(() => {
        role = next;
        if (channel === "status") {
          for (const listener of statusListeners) listener(status);
        } else fake.emitScene(snapshot.scene);
      });
    }

    const rendered = render(mount(session));
    expect(screen.getByText("View only")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sticky note" })).toBeNull();

    update("owner");
    expect(screen.queryByText("View only")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sticky note" }));
    fireEvent.keyDown(screen.getByLabelText(fake.session.boardId), { key: "Enter" });
    expect(fake.submitted).toHaveLength(1);

    update("commenter");
    expect(screen.getByText("Comment only")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sticky note" })).toBeNull();
    expect(fake.submitted).toHaveLength(1);
    rendered.unmount();
    expect(statusListeners.size).toBe(0);
  },
);

it.each(["select another object", "unmount"] as const)(
  "R-29: a delayed Section receipt cannot reopen editing after %s",
  async (interruption) => {
    const fake = createFakeSession();
    let finish!: () => void;
    const barrier = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const session: Session = {
      ...fake.session,
      submit(ops) {
        const result = fake.session.submit(ops);
        if (!result.ok) return result;
        return {
          ok: true,
          value: { ...result.value, settled: barrier.then(() => result.value.settled) },
        };
      },
    };
    let editor!: ReturnType<typeof useEditor>;
    function Capture() {
      editor = useEditor();
      return null;
    }
    const view = render(
      <BoardProvider session={session} plugins={plugins}>
        <Board.Toolbar />
        <Capture />
      </BoardProvider>,
    );
    const calls = vi.spyOn(editor, "execute");
    fireEvent.keyDown(screen.getByRole("button", { name: "More" }), {
      key: "ArrowDown",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Section" }));
    fireEvent.keyDown(document.querySelector("[data-blanco-board]")!, { key: "Enter" });
    expect(fake.submitted[0]?.ops[0]?.op).toBe("node.add");
    if (interruption === "unmount") view.unmount();
    else
      act(() => {
        editor.execute("core.select.set", { ids: ["n1"] }, "host");
      });
    calls.mockClear();
    await act(async () => {
      finish();
      await barrier;
    });
    expect(calls.mock.calls.map(([id]) => id)).not.toContain(EDIT_TEXT_ID);
  },
);

it("P16 & P24: More menu items all have icons, and shortcut sheet lists Fit, Zoom to 100%, and Frame", () => {
  const { session } = createFakeSession({ scene: makeScene([makeNode("n")]) });
  render(
    <BoardProvider session={session} plugins={[]}>
      <Board.Header />
      <Board.Toolbar />
      <div data-blanco-stage="" tabIndex={0} />
    </BoardProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  const menu = screen.getByRole("menu", { name: "More tools" });
  const items = within(menu).getAllByRole("menuitem");
  expect(items.length).toBeGreaterThan(1);
  for (const item of items) {
    expect(item.querySelector("svg")).not.toBeNull();
  }

  const stage = document.querySelector("[data-blanco-stage]")!;
  fireEvent.keyDown(stage, { key: "?" });
  const dialog = screen.getByRole("dialog");
  const list = dialog.querySelector("dl")!;
  for (const entry of BOARD_KEYMAP) {
    expect(within(list).getByText(entry.label)).toBeTruthy();
  }
  expect(within(list).getByText("Frame")).toBeTruthy();
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));

  fireEvent.keyDown(stage, { key: "+" });
  fireEvent.keyDown(stage, { key: "0" });
  fireEvent.keyDown(stage, { key: "1", shiftKey: true });
  fireEvent.keyDown(stage, { key: "/" });
  expect(screen.getByRole("dialog", { name: "Search board" })).toBeTruthy();
});

it("TASK-139 fix5 (3): Shift+Arrow shortcut label accurately describes both Snap off and Snap on", () => {
  const entry = BOARD_KEYMAP.find((item) => item.id === "nudge-10");
  expect(entry?.label).toMatch(/Snap/i);
  expect(entry?.label).toMatch(/grid step/i);
});

it("P1: Zoom in is disabled at 400% and Zoom out is disabled at 1%", () => {
  const { session } = createFakeSession();
  let captured: ReturnType<typeof useEditor> | null = null;
  function Probe() {
    captured = useEditor();
    return null;
  }
  render(
    <BoardProvider session={session} plugins={plugins}>
      <Board.Toolbar />
      <Probe />
    </BoardProvider>,
  );
  const zoomIn = screen.getByRole("button", { name: "Zoom in" });
  const zoomOut = screen.getByRole("button", { name: "Zoom out" });

  act(() => {
    captured!.execute(
      "core.view.set",
      { camera: { zoom: 4, offsetX: 0, offsetY: 0 }, selection: [] },
      "host",
    );
  });
  expect(zoomIn.getAttribute("aria-disabled")).toBe("true");
  expect(zoomOut.getAttribute("aria-disabled")).toBeNull();

  act(() => {
    captured!.execute(
      "core.view.set",
      { camera: { zoom: 0.01, offsetX: 0, offsetY: 0 }, selection: [] },
      "host",
    );
  });
  expect(zoomOut.getAttribute("aria-disabled")).toBe("true");
  expect(zoomIn.getAttribute("aria-disabled")).toBeNull();
});

it.each(["TOO_LARGE", "UNAVAILABLE", "PERMISSION_DENIED"] as const)(
  "X-14: a picture failure reaches onProblem with %s",
  async (code) => {
    const { session } = createFakeSession();
    const onProblem = vi.fn();
    const problem = { code, requestId: "picture", retryable: false, message: "Picture failed." };
    let editor!: ReturnType<typeof useEditor>;
    function Stage() {
      editor = useEditor();
      return <div data-blanco-stage="" tabIndex={0} />;
    }
    render(
      <BoardProvider session={session} plugins={plugins} onProblem={onProblem}>
        <Board.Header
          selectionPicture={{ export: () => undefined, copy: () => Promise.resolve(problem) }}
        />
        <Board.Toolbar />
        <Stage />
      </BoardProvider>,
    );
    act(() => {
      editor.execute("core.select.set", { ids: ["n1"] }, "host");
    });
    fireEvent.keyDown(document.querySelector("[data-blanco-stage]")!, { key: "ContextMenu" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Copy as PNG" }));
    await waitFor(() => {
      expect(onProblem).toHaveBeenCalledWith(problem);
    });
  },
);

it("D-03: an inline menu array from a board context consumer does not render the host repeatedly", () => {
  let renders = 0;
  function Host() {
    useBoardPanel();
    if (++renders > 10) throw new Error("Header entries keep rerendering their host");
    return (
      <Board.Header
        moreEntries={[{ id: "update", label: "Update available", onSelect: () => undefined }]}
      />
    );
  }
  render(
    <BoardProvider session={createFakeSession().session} plugins={plugins}>
      <Host />
    </BoardProvider>,
  );
  expect(renders).toBeLessThan(10);
});
