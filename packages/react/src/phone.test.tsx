// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Profiler } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { Editor, ToolPointer } from "@blanco/editor";
import type { Settlement } from "@blanco/session";
import { Board } from "./board";
import { BoardProvider, useBoardContext } from "./board-provider";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("hard rule 7: phone Enter placement leaves text focus exclusively to the sheet", () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  const { session } = createFakeSession();
  let editor!: Editor;
  function Capture() {
    editor = useBoardContext().editor;
    return <div tabIndex={0} aria-label="Placement target" />;
  }
  render(
    <BoardProvider session={session} plugins={[]}>
      <Board.Header />
      <Board.Toolbar />
      <Capture />
    </BoardProvider>,
  );
  const execute = vi.spyOn(editor, "execute");
  fireEvent.click(screen.getByRole("button", { name: "Sticky" }));
  fireEvent.keyDown(screen.getByLabelText("Placement target"), { key: "Enter" });
  expect(screen.getByRole("dialog").getAttribute("data-height")).toBe("full");
  expect(execute.mock.calls.map(([id]) => id)).toContain("core.node.create");
  expect(execute.mock.calls.map(([id]) => id)).not.toContain("blanco.react.editText");
});

it.each(["dock", "More"] as const)(
  "C-04: phone Undo and Redo announce skipped fields from %s",
  async (surface) => {
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const { session: base } = createFakeSession({ scene: makeScene([makeNode("candidate")]) });
    let outcome: Settlement["outcome"] = "noop";
    let failure: "immediate" | "settled" | undefined;
    const rejected = {
      ok: false,
      problem: {
        code: "RULE_VIOLATION",
        message: "History change rejected",
        requestId: "test",
        retryable: false,
      },
    } as const;
    const session: typeof base = {
      ...base,
      history: {
        undoTarget: () => "vote",
        redoTarget: () => "undo",
        subscribe: () => () => undefined,
      },
      submit(ops) {
        if (failure === "immediate") return rejected;
        const submitted = base.submit(ops);
        if (!submitted.ok) return submitted;
        return {
          ok: true,
          value: {
            ...submitted.value,
            settled: Promise.resolve(
              failure === "settled"
                ? rejected
                : {
                    ok: true,
                    value: {
                      seq: 2,
                      epoch: 1,
                      outcome,
                      skipped:
                        outcome === "applied"
                          ? []
                          : [{ id: "candidate", field: "Vote", reason: "Voting round is closed" }],
                    },
                  },
            ),
          },
        };
      },
    };
    render(
      <BoardProvider session={session} plugins={[]}>
        <Board.Toolbar />
      </BoardProvider>,
    );
    const invokeHistory = (action: "Undo" | "Redo") => {
      if (surface === "More") fireEvent.click(screen.getByRole("button", { name: "More" }));
      const controls =
        surface === "More"
          ? screen.getByRole("dialog")
          : screen.getByRole("toolbar", { name: "Phone tools" });
      fireEvent.click(within(controls).getByRole("button", { name: action }));
    };
    invokeHistory("Undo");
    expect((await screen.findByRole("status", { name: "Phone board feedback" })).textContent).toBe(
      "Nothing was undone. Vote · Voting round is closed",
    );
    outcome = "partial";
    invokeHistory("Redo");
    await screen.findByText("Part of the change was redone. Vote · Voting round is closed");
    outcome = "applied";
    invokeHistory("Undo");
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByRole("status", { name: "Phone board feedback" })).toBeNull();
    for (const timing of ["settled", "immediate"] as const) {
      failure = timing;
      invokeHistory("Undo");
      await screen.findByText("History change rejected");
      if (timing === "settled") {
        failure = undefined;
        invokeHistory("Redo");
        await act(async () => {
          await Promise.resolve();
        });
        expect(screen.queryByText("History change rejected")).toBeNull();
      }
    }
  },
);

it("product p8: phone toggle, object sheet, one-level swipe and Back", () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  vi.stubGlobal("PointerEvent", MouseEvent);
  const node = makeNode("sticky", {
    type: "core.sticky",
    props: { color: "yellow" },
    texts: { body: "Walk to station" },
  });
  const { session } = createFakeSession({ scene: makeScene([node]) });
  let tap: (() => void) | undefined;
  function Observe() {
    const { editor } = useBoardContext();
    tap = () => {
      const pointer: ToolPointer = {
        world: { x: 20, y: 20 },
        pointerType: "touch",
        buttons: 1,
        modifiers: { alt: false, meta: false, shift: false },
        targets: [node.id],
      };
      editor.pointer("down", pointer);
      editor.pointer("up", pointer);
    };
    return null;
  }
  render(
    <BoardProvider session={session} plugins={[]}>
      <Board.Header />
      <Board.Toolbar />
      <Observe />
    </BoardProvider>,
  );
  const mode = screen.getByRole("button", { name: "Select" });
  fireEvent.click(mode);
  expect(mode.textContent).toContain("Pan");
  act(() => tap?.());
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(mode);
  act(() => tap?.());
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "More selection actions" }));
  fireEvent.click(screen.getByRole("button", { name: "Details" }));
  const sheet = screen.getByRole("dialog", { name: /Walk to station/ });
  expect(sheet.getAttribute("data-height")).toBe("full");
  fireEvent.click(screen.getByRole("button", { name: "Collapse sheet" }));
  expect(sheet.getAttribute("data-height")).toBe("half");
  const handle = screen.getByRole("button", { name: "Expand sheet" });
  fireEvent.pointerDown(handle, { clientY: 100 });
  fireEvent.pointerUp(handle, { clientY: 190 });
  expect(sheet.getAttribute("data-height")).toBe("peek");
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  fireEvent.click(screen.getByRole("button", { name: "Select multiple" }));
  expect(screen.getByRole("toolbar", { name: "Selection tools" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(screen.getByRole("toolbar", { name: "Phone tools" })).toBeTruthy();
});

it("TASK-43: phone toolbar does not re-render on pan, and viewer/lease-loss disable write tools", async () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  const node = makeNode("sticky", { type: "core.sticky", texts: { body: "Hi" } });
  const fake = createFakeSession({ scene: makeScene([node]) });
  let currentStatus: ReturnType<typeof fake.session.status> = { kind: "local", durable: true };
  const statusListeners = new Set<(status: typeof currentStatus) => void>();
  const session: typeof fake.session = {
    ...fake.session,
    status: () => currentStatus,
    subscribeStatus: (listener) => {
      statusListeners.add(listener);
      return () => {
        statusListeners.delete(listener);
      };
    },
  };
  let panEditor!: ReturnType<typeof useBoardContext>["editor"];
  function Capture() {
    panEditor = useBoardContext().editor;
    return null;
  }
  let renders = 0;
  render(
    <BoardProvider session={session} plugins={[]}>
      <Profiler
        id="phone-toolbar"
        onRender={() => {
          renders += 1;
        }}
      >
        <Board.Toolbar />
      </Profiler>
      <Capture />
    </BoardProvider>,
  );
  expect(screen.getByRole("button", { name: "Sticky" })).toBeTruthy();
  await act(async () => {
    await Promise.resolve();
  });
  const initialRenders = renders;

  await act(async () => {
    panEditor.execute("core.view.pan", { dx: 50, dy: 40 }, "touch");
    panEditor.execute("core.view.pan", { dx: 50, dy: 40 }, "touch");
    await Promise.resolve();
  });
  expect(renders).toBe(initialRenders);

  // Lease loss disables write tools
  await act(async () => {
    currentStatus = { kind: "read-only", reason: "lease" };
    for (const listener of [...statusListeners]) listener(currentStatus);
    await Promise.resolve();
  });
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Sticky" }).disabled).toBe(true);

  // Viewer role also disables write tools
  cleanup();
  const viewer = createFakeSession({ scene: makeScene([node]), role: "viewer" });
  render(
    <BoardProvider session={viewer.session} plugins={[]}>
      <Board.Toolbar />
    </BoardProvider>,
  );
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Sticky" }).disabled).toBe(true);
});

it("RV43-01, RV43-05, RV43-06: phone updates More menu on history/viewport, caches preflight, and shows reasons on disabled write controls", async () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  let undoTarget: string | null = null;
  const histListeners = new Set<() => void>();
  let currentStatus: ReturnType<ReturnType<typeof createFakeSession>["session"]["status"]> = {
    kind: "online",
    pending: 0,
  };
  const statusListeners = new Set<(s: typeof currentStatus) => void>();
  const node = makeNode("sticky", { type: "core.sticky", texts: { body: "Hi" } });
  const fake = createFakeSession({ scene: makeScene([node]) });
  const session: typeof fake.session = {
    ...fake.session,
    status: () => currentStatus,
    subscribeStatus: (l) => {
      statusListeners.add(l);
      return () => {
        statusListeners.delete(l);
      };
    },
    history: {
      undoTarget: () => undoTarget,
      redoTarget: () => null,
      subscribe: (l) => {
        histListeners.add(l);
        return () => {
          histListeners.delete(l);
        };
      },
    },
  };
  let capturedEditor!: ReturnType<typeof useBoardContext>["editor"];
  function Capture() {
    capturedEditor = useBoardContext().editor;
    return null;
  }
  render(
    <BoardProvider session={session} plugins={[]}>
      <Board.Toolbar phonePluginTools={[{ tool: "missing.tool", label: "Unavailable plugin" }]} />
      <Capture />
    </BoardProvider>,
  );

  // RV43-05: selection change evaluates Sticky availability at most once per notification
  const availability = capturedEditor.availability.bind(capturedEditor);
  const availSpy = vi
    .spyOn(capturedEditor, "availability")
    .mockImplementation((id, input) =>
      id === "core.tool.set" &&
      typeof input === "object" &&
      input !== null &&
      "tool" in input &&
      input["tool"] === "missing.tool"
        ? { available: false, reason: "Tool unavailable" }
        : availability(id, input),
    );
  await act(async () => {
    capturedEditor.execute("core.select.set", { ids: ["sticky"] }, "host");
    await Promise.resolve();
  });
  const stickyCalls = availSpy.mock.calls.filter(([id]) => id === "core.node.create").length;
  expect(stickyCalls).toBeLessThanOrEqual(1);
  expect(availSpy.mock.calls.some(([id]) => id === "core.view.fit")).toBe(false);

  function expectUnavailable(name: string) {
    const tool = screen.getByRole<HTMLButtonElement>("button", { name });
    expect(tool.getAttribute("aria-disabled"), name).toBe("true");
    expect(tool.title.length).toBeGreaterThan(0);
    expect(document.getElementById(tool.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      tool.title,
    );
  }

  // RV43-01: open More while Undo and Fit board are disabled, then update history & viewport
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  const undoBtn = screen.getByRole<HTMLButtonElement>("button", { name: /^Undo/ });
  const fitBtn = screen.getByRole<HTMLButtonElement>("button", { name: /^Fit board/ });
  expect(undoBtn.getAttribute("aria-disabled")).toBe("true");
  expect(fitBtn.getAttribute("aria-disabled")).toBe("true");
  for (const label of ["Fit board", "Undo", "Redo", "Unavailable plugin"]) expectUnavailable(label);
  expect(undoBtn.title).toBeTruthy();
  expect(undoBtn.getAttribute("aria-describedby")).toBeTruthy();

  await act(async () => {
    undoTarget = "txn-1";
    for (const l of [...histListeners]) l();
    capturedEditor.setViewport({ width: 800, height: 600 });
    await Promise.resolve();
  });
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: /^Undo/ }).getAttribute("aria-disabled"),
  ).toBeNull();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: /^Fit board/ }).disabled).toBe(
    false,
  );

  for (const [factor, label] of [
    [1000, "Zoom in"],
    [0.0001, "Zoom out"],
  ] as const) {
    act(() => {
      capturedEditor.execute("core.view.zoom", { factor }, "host");
    });
    expectUnavailable(label);
  }

  // RV43-06: live lease loss disables Undo with editor reason (title + aria-describedby), and recovery restores
  await act(async () => {
    currentStatus = { kind: "read-only", reason: "lease" };
    for (const l of [...statusListeners]) l(currentStatus);
    await Promise.resolve();
  });
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  const disabledUndo = screen.getByRole<HTMLButtonElement>("button", { name: /^Undo/ });
  expect(disabledUndo.getAttribute("aria-disabled")).toBe("true");
  for (const label of ["Text", "Shape", "Connector", "Pen", "Highlighter", "Eraser", "Section"])
    expectUnavailable(label);
  expect(disabledUndo.title).toBe("Session is read-only");
  const descId = disabledUndo.getAttribute("aria-describedby");
  expect(descId).toBeTruthy();
  expect(document.getElementById(descId!)?.textContent).toBe("Session is read-only");

  await act(async () => {
    currentStatus = { kind: "online", pending: 0 };
    for (const l of [...statusListeners]) l(currentStatus);
    await Promise.resolve();
  });
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: /^Undo/ }).getAttribute("aria-disabled"),
  ).toBeNull();
});

function renderMultiplePhone() {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  const a = makeNode("a", { type: "core.sticky", locked: true });
  const b = makeNode("b", { type: "core.sticky", locked: true });
  const fake = createFakeSession({ scene: makeScene([a, b]) });
  let editor!: ReturnType<typeof useBoardContext>["editor"];
  function Capture() {
    editor = useBoardContext().editor;
    return null;
  }
  render(
    <BoardProvider session={fake.session} plugins={[]}>
      <Board.Toolbar />
      <Capture />
    </BoardProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  fireEvent.click(screen.getByRole("button", { name: "Select multiple" }));
  return { editor, fake, a, b };
}

it("RV43-05: opening and closing Arrange does no availability work for the current selection", async () => {
  const { editor } = renderMultiplePhone();
  const spy = vi.spyOn(editor, "availability");
  await act(async () => {
    editor.execute("core.select.set", { ids: ["a", "b"] }, "host");
    await Promise.resolve();
  });
  const selectionCommands = [
    "core.arrange.align",
    "core.group.create",
    "core.node.duplicate",
    "core.node.delete",
  ];
  const selectionCalls = () => spy.mock.calls.filter(([id]) => selectionCommands.includes(id));
  expect(selectionCalls().length).toBeGreaterThan(0);
  spy.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Arrange" }));
  expect(selectionCalls()).toEqual([]);
  expect(spy).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(spy).not.toHaveBeenCalled();
  spy.mockRestore();
});

it("RV43-06: Arrange explains unavailable writes and updates them when locks change", async () => {
  const { editor, fake, a, b } = renderMultiplePhone();
  const entry = screen.getByRole<HTMLButtonElement>("button", { name: "Arrange" });
  expect(entry.disabled).toBe(true);
  expect(entry.title).toBe("Select at least two objects");
  await act(async () => {
    editor.execute("core.select.set", { ids: ["a", "b"] }, "host");
    await Promise.resolve();
  });
  fireEvent.click(entry);
  const buttons = ["Align left", "Group"].map((name) =>
    screen.getByRole<HTMLButtonElement>("button", { name }),
  );
  for (const button of buttons) {
    expect(button.disabled).toBe(true);
    expect(button.title).toBe("Locked objects: Sticky note, Sticky note");
    expect(
      document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent,
    ).toBe("Locked objects: Sticky note, Sticky note");
  }
  await act(async () => {
    fake.emitScene(
      makeScene([
        { ...a, locked: false },
        { ...b, locked: false },
      ]),
    );
    await Promise.resolve();
  });
  for (const button of buttons) {
    expect(button.disabled).toBe(false);
    expect(button.title).toBe("");
    expect(button.hasAttribute("aria-describedby")).toBe(false);
  }
});

it("B10 TASK-158: Link and Size are on the phone selection bar and Move to frame hides without frames", async () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  const fake = createFakeSession({
    scene: makeScene([
      {
        id: "sticky",
        type: "core.sticky",
        v: 1,
        parentId: null,
        order: "a",
        pose: { x: 10, y: 20, w: 160, h: 160, r: 0 },
        props: {},
        texts: { body: "Note" },
        assetIds: [],
      },
    ]),
  });
  let editor!: Editor;
  function Probe() {
    editor = useBoardContext().editor;
    return null;
  }
  render(
    <BoardProvider session={fake.session} plugins={[]}>
      <Probe />
      <Board.Toolbar />
    </BoardProvider>,
  );
  await act(async () => {
    editor.execute("core.select.set", { ids: ["sticky"] }, "host");
    await Promise.resolve();
  });

  const bar = screen.getByRole("toolbar", { name: "Object actions" });
  expect(within(bar).getByRole("button", { name: "Size" })).toBeTruthy();
  expect(within(bar).getByRole("button", { name: "Link" })).toBeTruthy();
  expect(within(bar).queryByRole("button", { name: "Move to frame" })).toBeNull();

  // Size opens Position and size directly
  fireEvent.click(within(bar).getByRole("button", { name: "Size" }));
  expect(screen.getByRole("dialog")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Position and size" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));

  // Actions sheet still keeps Link… and Position and size
  fireEvent.click(within(bar).getByRole("button", { name: "More selection actions" }));
  expect(screen.getByRole("button", { name: "Link…" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Position and size…" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Move to frame" })).toBeNull();
});

it.each(["editing", "preview"] as const)("B09: hidden corners cannot resize while %s", (state) => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  const node = makeNode("sticky", {
    type: "core.sticky",
    texts: { body: "Edit me" },
    pose: { x: 0, y: 0, w: 150, h: 150, r: 0 },
  });
  const { session } = createFakeSession({ scene: makeScene([node]) });
  let editor!: Editor;
  function Capture() {
    editor = useBoardContext().editor;
    return null;
  }
  render(
    <BoardProvider session={session} plugins={[]}>
      <Board.Toolbar />
      <Capture />
    </BoardProvider>,
  );
  const point = (at: number): ToolPointer => ({
    world: { x: at, y: at },
    pointerType: "touch",
    buttons: 1,
    targets: [node.id],
    modifiers: { alt: false, shift: false, meta: false },
  });
  act(() => {
    editor.execute("core.select.set", { ids: [node.id] }, "host");
    if (state === "editing") {
      editor.execute("blanco.react.editText", node.id, "touch");
      expect(editor.view().focus).toBeTruthy();
    } else {
      editor.pointer("down", point(70));
      editor.pointer("move", point(90));
      expect(editor.preview()?.nodes[0]?.pose.x).toBe(20);
    }
    editor.pointer("down", point(146));
    editor.pointer("move", point(166));
    expect(editor.preview()?.nodes[0]?.pose).toEqual({ ...node.pose, x: 20, y: 20 });
    editor.pointer("cancel", point(166));
  });
});

async function pendingPhoneSelection() {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  const { session: base } = createFakeSession({
    scene: makeScene([
      makeNode("a", { type: "core.sticky", order: "a0" }),
      makeNode("b", { type: "core.sticky", order: "a1" }),
    ]),
  });
  let undoTarget: string | null = null;
  const releases: ((reject?: boolean) => void)[] = [];
  const session: typeof base = {
    ...base,
    history: {
      undoTarget: () => undoTarget,
      redoTarget: () => null,
      subscribe: () => () => undefined,
    },
    submit(ops, options) {
      const result = base.submit(ops, options);
      if (!result.ok) return result;
      undoTarget = result.value.txnId;
      const gate = new Promise<boolean | undefined>((resolve) => releases.push(resolve));
      return {
        ok: true,
        value: {
          ...result.value,
          settled: gate.then(async (reject) =>
            reject
              ? {
                  ok: false as const,
                  problem: {
                    code: "RULE_VIOLATION" as const,
                    message: "Server rejected the change",
                    requestId: "test",
                    retryable: false,
                  },
                }
              : await result.value.settled,
          ),
        },
      };
    },
  };
  let editor!: Editor;
  function Capture() {
    editor = useBoardContext().editor;
    return null;
  }
  render(
    <BoardProvider session={session} plugins={[]}>
      <Board.Toolbar />
      <Capture />
    </BoardProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  fireEvent.click(screen.getByRole("button", { name: "Select multiple" }));
  const select = () => {
    editor.execute("core.select.set", { ids: ["a", "b"] }, "host");
  };
  act(select);
  const bar = within(screen.getByRole("toolbar", { name: "Selection tools" }));
  await waitFor(() => {
    expect(bar.getByRole("button", { name: "Duplicate" }).hasAttribute("disabled")).toBe(false);
  });
  return { editor, bar, releases, select };
}

it("C-04: a late Duplicate success cannot replace a newer phone confirmation", async () => {
  const { bar, releases, select } = await pendingPhoneSelection();
  fireEvent.click(bar.getByRole("button", { name: "Duplicate" }));
  act(select);
  await waitFor(() => {
    expect(bar.getByRole("button", { name: "Delete" }).hasAttribute("disabled")).toBe(false);
  });
  fireEvent.click(bar.getByRole("button", { name: "Delete" }));
  expect(releases).toHaveLength(2);
  await act(async () => {
    releases[1]!();
    await Promise.resolve();
  });
  expect(await screen.findByText("Deleted 2 objects")).toBeTruthy();
  await act(async () => {
    releases[0]!();
    await Promise.resolve();
  });
  expect(screen.queryByText(/^Duplicated /)).toBeNull();
  expect(screen.getByText("Deleted 2 objects")).toBeTruthy();
});

it.each(["confirmation", "rejection"] as const)(
  "C-04: pending Delete %s survives a later Zoom in",
  async (outcome) => {
    const { editor, bar, releases } = await pendingPhoneSelection();
    fireEvent.click(bar.getByRole("button", { name: "Delete" }));
    expect(releases).toHaveLength(1);
    fireEvent.click(bar.getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    const before = editor.view().camera.zoom;
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(editor.view().camera.zoom).toBeGreaterThan(before);
    await act(async () => {
      releases[0]!(outcome === "rejection");
      await Promise.resolve();
    });
    if (outcome === "rejection") {
      expect(await screen.findByText("Server rejected the change")).toBeTruthy();
    } else {
      const notice = await screen.findByText("Deleted 2 objects");
      expect(within(notice.parentElement!).getByRole("button", { name: "Undo" })).toBeTruthy();
    }
  },
);

it("C-04: an earlier rejected Duplicate is reported after a newer Delete", async () => {
  const { bar, select, releases } = await pendingPhoneSelection();
  fireEvent.click(bar.getByRole("button", { name: "Duplicate" }));
  act(select);
  await waitFor(() => {
    expect(bar.getByRole("button", { name: "Delete" }).hasAttribute("disabled")).toBe(false);
  });
  fireEvent.click(bar.getByRole("button", { name: "Delete" }));
  await act(async () => {
    releases[1]!();
    await Promise.resolve();
  });
  expect(await screen.findByText("Deleted 2 objects")).toBeTruthy();
  await act(async () => {
    releases[0]!(true);
    await Promise.resolve();
  });
  expect(await screen.findByText("Server rejected the change")).toBeTruthy();
});
