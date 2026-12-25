// @vitest-environment jsdom
import type * as KonvaApi from "@blanco/konva";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { Change, Draft, DraftPort, Session } from "@blanco/session";
import type { ProblemCode, Role, Scene } from "@blanco/model";
import { afterEach, expect, it, vi } from "vitest";
import { Board } from "./board";
import { BoardProvider } from "./board-provider";
import { useEditor } from "./hooks";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";

vi.mock("@blanco/konva", async (original) => ({
  ...(await original<typeof KonvaApi>()),
  createStage: () => ({ dispose: () => undefined }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const plugins = [] as const;
const node = makeNode("card", {
  type: "core.sticky",
  texts: { title: "Walking time", body: "Before" },
  props: { count: 1 },
});

function draft(
  id: string,
  code: ProblemCode = "RULE_VIOLATION",
  text = "Copy me\n verbatim ",
): Draft {
  return {
    id,
    txnId: id,
    epoch: 1,
    isolatedAt: Date.now(),
    description: `Edit ${id}`,
    problem: { code, message: "Lane is closed", requestId: id, retryable: false },
    ops: [{ op: "node.remove", id: "card" }],
    affected: ["card"],
    texts: [{ at: { nodeId: "card", field: "body" }, text }],
  };
}

function fixture(initial: readonly Draft[] = [], role: Role = "editor") {
  const fake = createFakeSession({ scene: makeScene([node]), role });
  let current = initial;
  const listeners = new Set<Parameters<DraftPort["subscribe"]>[0]>();
  const emit = (next: readonly Draft[]): void => {
    current = next;
    for (const listener of [...listeners]) listener(current);
  };
  const discard = vi.fn<DraftPort["discard"]>((id) => {
    emit(current.filter((item) => item.id !== id));
  });
  const port: DraftPort = {
    list: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    discard,
  };
  return { ...fake, discard, emit, listeners, session: { ...fake.session, drafts: port } };
}

function attachClipboard() {
  const copy = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: copy } });
  return copy;
}

it.each([
  ["RULE_VIOLATION", "Lane is closed"],
  ["STALE_EPOCH", "A version was restored"],
  ["DELETED", "Deleted"],
] as const)("C-05: banner names affected work and explains %s before the code", (code, reason) => {
  const f = fixture();
  render(
    <BoardProvider session={f.session} plugins={plugins}>
      <Board.Header />
    </BoardProvider>,
  );
  act(() => {
    const item = draft("title", code);
    f.emit([
      code === "DELETED"
        ? { ...item, problem: { ...item.problem, message: "Yuki deleted the object" } }
        : item,
    ]);
  });
  const banner = screen.getByRole("alert");
  expect(banner.textContent).toContain("Edit title");
  expect(banner.textContent).toContain("Walking time");
  expect(banner.textContent).toContain(reason);
  if (code === "DELETED") expect(banner.textContent).not.toContain("Yuki");
  expect(banner.textContent).toMatch(
    new RegExp(`Review the draft to keep your work\\. \\(${code}\\)`),
  );
  fireEvent.click(within(banner).getByRole("button", { name: "Dismiss" }));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(f.discard).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Drafts" }));
  expect(screen.getByRole("heading", { name: "Edit title" })).toBeTruthy();
});

it("C-05: newest draft first, verbatim Copy, one Discard and one fresh ordinary Create new", async () => {
  const clipboard = attachClipboard();
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  const now = new Date("2026-11-30T12:00:00Z");
  vi.setSystemTime(now);
  const oldest = { ...draft("oldest", "DELETED"), isolatedAt: now.getTime() - 7_200_000 };
  const latest = { ...draft("latest"), isolatedAt: now.getTime() - 120_000 };
  const f = fixture([latest, oldest]);
  render(
    <BoardProvider session={f.session} plugins={plugins} newId={() => "fresh"}>
      <Board.Header />
    </BoardProvider>,
  );
  expect(screen.getByRole("alert").textContent).toContain("Edit latest");
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  const panel = screen.getByRole("complementary", { name: "Drafts" });
  expect(
    within(panel)
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent),
  ).toEqual(["Edit latest", "Edit oldest"]);
  const [first, second] = within(panel).getAllByRole("listitem");
  if (!first || !second) throw new Error("Missing draft rows");
  const latestTime = within(first).getByText("2 minutes ago");
  expect(latestTime.getAttribute("datetime")).toBe("2026-11-30T11:58:00.000Z");
  expect(within(second).getByText("2 hours ago")).toBeTruthy();
  act(() => {
    vi.advanceTimersByTime(60_000);
  });
  expect(latestTime.textContent).toBe("3 minutes ago");
  expect(within(first).getByRole<HTMLTextAreaElement>("textbox", { name: "body" }).readOnly).toBe(
    true,
  );
  await act(async () => {
    fireEvent.click(within(first).getByRole("button", { name: "Copy" }));
    await Promise.resolve();
  });
  expect(clipboard).toHaveBeenCalledExactlyOnceWith(latest.texts[0]?.text);
  fireEvent.click(within(second).getByRole("button", { name: "Create new" }));
  expect(f.submitted).toHaveLength(1);
  expect(f.submitted[0]?.ops).toMatchObject([
    { op: "node.add", node: { id: "fresh", texts: { body: oldest.texts[0]?.text } } },
  ]);
  fireEvent.click(within(first).getByRole("button", { name: "Discard" }));
  expect(f.discard).toHaveBeenCalledExactlyOnceWith("latest");
  expect(within(panel).queryByRole("heading", { name: "Edit latest" })).toBeNull();
  expect(within(panel).getByRole("heading", { name: "Edit oldest" })).toBeTruthy();
});

it.each(["viewer", "commenter"] as const)(
  "C-05: a %s can review drafts without creating objects",
  (role) => {
    const f = fixture([draft("mine")], role);
    render(
      <BoardProvider session={f.session} plugins={plugins}>
        <Board.Header />
      </BoardProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(screen.getByRole("button", { name: "Copy" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Create new" })).toBeNull();
    expect(f.submitted).toEqual([]);
  },
);

it("C-05, D-05: marks and dismissals are isolated per view and subscriptions clean up", () => {
  const a = fixture([draft("mine")]);
  const b = fixture();
  const renderBoard = (name: string, session: Session) => (
    <section aria-label={name} key={name}>
      <BoardProvider session={session} plugins={plugins}>
        <Board.Canvas />
      </BoardProvider>
    </section>
  );
  const view = render(
    <>
      {renderBoard("A view", a.session)}
      {renderBoard("B view", b.session)}
    </>,
  );
  const aView = screen.getByRole("region", { name: "A view" });
  const bView = screen.getByRole("region", { name: "B view" });
  const mark = aView.querySelector<HTMLElement>('[data-blanco-rejected="card"]');
  expect(mark?.textContent).toContain("Lane is closed");
  expect(mark?.style.outline).toContain("solid");
  expect(bView.querySelector("[data-blanco-rejected]")).toBeNull();
  expect(within(bView).queryByRole("alert")).toBeNull();
  fireEvent.click(within(aView).getByRole("button", { name: "Review" }));
  fireEvent.click(within(aView).getByRole("button", { name: "Discard" }));
  expect(aView.querySelector("[data-blanco-rejected]")).toBeNull();
  expect(a.listeners.size).toBeGreaterThan(0);
  view.unmount();
  expect(a.listeners.size).toBe(0);
  expect(b.listeners.size).toBe(0);
});

it.each(["idle flush", "composition end"] as const)(
  "C-05, hard rule 7: deleting a focused canvas target blocks a pending %s",
  async (pending) => {
    vi.useFakeTimers();
    const clipboard = attachClipboard();
    const f = fixture();
    const textEvents = new Set<Parameters<ReturnType<Session["text"]>["subscribe"]>[0]>();
    const sceneEvents = new Set<(change: Change) => void>();
    let scene: Scene = makeScene([node]);
    const binding = f.session.text({ nodeId: "card", field: "body" });
    const replace = vi.fn<typeof binding.replace>((...args) => binding.replace(...args));
    const session: Session = {
      ...f.session,
      snapshot: () => ({ ...f.session.snapshot(), scene }),
      subscribe(listener) {
        sceneEvents.add(listener);
        return () => {
          sceneEvents.delete(listener);
        };
      },
      text: () => ({
        ...binding,
        read: () => "Before",
        replace,
        subscribe(listener) {
          textEvents.add(listener);
          return () => {
            textEvents.delete(listener);
          };
        },
      }),
    };
    function Open() {
      const editor = useEditor();
      return (
        <button
          type="button"
          onClick={() => {
            editor.execute("blanco.react.editText", "card", "host");
          }}
        >
          Open editor
        </button>
      );
    }
    render(
      <BoardProvider session={session} plugins={plugins}>
        <Open />
        <Board.Canvas />
      </BoardProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Open editor" }));
    const input = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Edit text" });
    if (pending === "composition end") {
      input.setSelectionRange(0, input.value.length);
      fireEvent.compositionStart(input);
    }
    fireEvent.input(input, { target: { value: "Local typing" } });
    act(() => {
      scene = { ...scene, nodes: [] };
      for (const listener of sceneEvents)
        listener({ source: "remote", affected: ["card"], snapshot: session.snapshot() });
      for (const listener of textEvents) listener("", "remote");
      // React has yet to commit the deletion and detach the native text listeners.
      if (pending === "idle flush") vi.advanceTimersByTime(500);
      else fireEvent.compositionEnd(input, { data: "Local typing" });
    });
    expect(screen.getByRole("textbox", { name: "Edit text" })).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(input.readOnly).toBe(true);
    expect(replace).not.toHaveBeenCalled();
    expect(input.value).toBe("Local typing");
    expect(screen.getByText("Deleted")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy" }));
      await Promise.resolve();
    });
    expect(clipboard).toHaveBeenCalledExactlyOnceWith("Local typing");
    expect(f.submitted).toEqual([]);
  },
);

it.each([
  [false, "textbox", "title", "Still here"],
  [true, "textbox", "title", "Still here"],
  [false, "textbox", "count", "37"],
  [true, "textbox", "count", "38"],
  [false, "spinbutton", "X", "12"],
  [false, "spinbutton", "Y", "13"],
  [false, "spinbutton", "W", "51"],
  [false, "spinbutton", "H", "52"],
  [false, "spinbutton", "Rotation", "45"],
] as const)(
  "C-05: on phone=%s the focused %s %s survives deletion with the draft %s",
  async (phone, role, name, value) => {
    const clipboard = attachClipboard();
    vi.stubGlobal("matchMedia", () => ({
      matches: phone,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const f = fixture();
    function Select() {
      const editor = useEditor();
      return (
        <button
          type="button"
          onClick={() => {
            editor.execute("core.select.set", { ids: ["card"] }, "host");
          }}
        >
          Select test card
        </button>
      );
    }
    render(
      <BoardProvider session={f.session} plugins={plugins}>
        <Select />
        {phone ? <Board.Phone followSelection /> : <Board.Inspector />}
      </BoardProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Select test card" }));
    if (phone) fireEvent.click(screen.getByRole("button", { name: "More selection actions" }));
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    if (["X", "Y", "W", "H", "Rotation"].includes(name))
      fireEvent.click(screen.getByRole("button", { name: "Position and size" }));
    const input = screen.getByRole<HTMLInputElement | HTMLTextAreaElement>(role, { name });
    act(() => {
      input.focus();
    });
    fireEvent.input(input, { target: { value } });
    if (name === "count") {
      const card = f.session.snapshot().scene.nodes[0]!;
      act(() => {
        f.emitScene(makeScene([{ ...card, props: { ...card.props, count: 99 } }]));
      });
      expect(input.value).toBe(value);
    }
    act(() => {
      f.emitScene(makeScene([]));
    });
    expect(screen.getByRole(role, { name })).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(input.readOnly).toBe(true);
    expect(input.value).toBe(value);
    expect(screen.getByText("Deleted", { exact: true })).toBeTruthy();
    const copy = screen.getByRole("button", { name: "Copy" });
    await act(async () => {
      copy.focus();
      fireEvent.click(copy);
      await Promise.resolve();
    });
    expect(clipboard).toHaveBeenCalledExactlyOnceWith(value);
    expect(f.submitted).toEqual([]);
  },
);

it("TASK48-C03: a discard request leaves the row until the draft port removes it", () => {
  const f = fixture([draft("keep")]);
  f.discard.mockImplementation(() => undefined);
  render(
    <BoardProvider session={f.session} plugins={plugins}>
      <Board.Header />
    </BoardProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  const panel = screen.getByRole("complementary", { name: "Drafts" });
  const discard = within(panel).getByRole("button", { name: "Discard" });
  fireEvent.click(discard);
  fireEvent.click(discard);
  expect(f.discard).toHaveBeenCalledExactlyOnceWith("keep");
  expect(within(panel).getByRole("heading", { name: "Edit keep" })).toBeTruthy();
  act(() => {
    f.emit([]);
  });
  expect(within(panel).queryByRole("heading", { name: "Edit keep" })).toBeNull();
});

it("TASK-60: the draft banner names the remote deleter and the pre-delete object", () => {
  const f = fixture();
  render(
    <BoardProvider session={f.session} plugins={plugins}>
      <Board.Header />
    </BoardProvider>,
  );
  act(() => {
    f.emitScene(makeScene([]), {
      source: "remote",
      affected: [node.id],
      attribution: { actor: { id: "yuki", name: "Yuki" } },
    });
    f.emit([draft("title", "DELETED")]);
  });
  expect(screen.getByRole("alert").textContent).toContain("Yuki deleted Walking time");
});

it("TASK60-02: phone attribution stays isolated when the second provider re-renders", () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  const a = fixture();
  const b = fixture();
  function Open({ label }: { readonly label: string }) {
    const editor = useEditor();
    return (
      <button
        type="button"
        onClick={() => {
          editor.execute("core.select.set", { ids: [node.id] }, "host");
        }}
      >
        {label}
      </button>
    );
  }
  render(
    <>
      <div data-testid="first">
        <BoardProvider session={a.session} plugins={plugins}>
          <Open label="Open first" />
          <Board.Phone followSelection />
        </BoardProvider>
      </div>
      <div data-testid="second">
        <BoardProvider session={b.session} plugins={plugins}>
          <Open label="Open second" />
          <Board.Phone followSelection />
        </BoardProvider>
      </div>
    </>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Open first" }));
  fireEvent.click(screen.getByRole("button", { name: "Open second" }));
  const first = within(screen.getByTestId("first"));
  const second = within(screen.getByTestId("second"));
  for (const board of [second, first]) {
    fireEvent.click(board.getByRole("button", { name: "More selection actions" }));
    fireEvent.click(board.getByRole("button", { name: "Details" }));
  }
  const input = first.getByRole<HTMLInputElement>("textbox", { name: "title" });
  act(() => {
    input.focus();
    a.emitScene(makeScene([{ ...node, props: { count: 2 } }]), {
      source: "correction",
      affected: [node.id],
      attribution: { actor: { id: "ian", name: " Ian " } },
    });
  });
  expect(first.getByText("Ian just updated this sticky note.")).toBeTruthy();
  act(() => {
    b.emitScene(makeScene([{ ...node, texts: { ...node.texts, body: "Second view updated" } }]));
  });
  expect(second.getByRole("dialog", { name: /Second view updated/ })).toBeTruthy();
  expect(second.queryByText(/Ian just updated/)).toBeNull();
  expect(first.getByText("Ian just updated this sticky note.")).toBeTruthy();
  expect(first.getByRole("textbox", { name: "title" })).toBe(input);
  expect(document.activeElement).toBe(input);
});
