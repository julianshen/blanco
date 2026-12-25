// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { Plugin } from "@blanco/editor";
import type { SceneNode } from "@blanco/model";
import { Board } from "./board";
import { BoardProvider } from "./board-provider";
import type { PresentationRegistry } from "./contracts";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";
import { useEditor } from "./hooks";

afterEach(cleanup);

function SelectOnMount({ id }: { id: string }) {
  const editor = useEditor();
  return (
    <button
      onClick={() => {
        editor.execute("core.select.set", { ids: [id] }, "host");
      }}
    >
      select
    </button>
  );
}

function openPosition(): void {
  const button = screen.getByRole("button", { name: "Position and size" });
  if (button.getAttribute("aria-expanded") !== "true") fireEvent.click(button);
}

function renderInspector(nodes: SceneNode[], role?: "viewer" | "editor" | "owner" | "commenter") {
  const fake = createFakeSession({ scene: makeScene(nodes), role: role ?? "editor" });
  const submitSpy = vi.spyOn(fake.session, "submit");
  render(
    <BoardProvider session={fake.session} plugins={[]} {...(role ? { role } : {})}>
      <SelectOnMount id={nodes[0]!.id} />
      <Board.Inspector />
    </BoardProvider>,
  );
  fireEvent.click(screen.getByText("select"));
  fireEvent.click(screen.getByRole("button", { name: "Details" }));
  return { fake, submitSpy };
}

it("editing x in inspector submits one node.place; invalid input not submitted and shows error", () => {
  const node = makeNode("r1", { type: "core.rect", pose: { x: 10, y: 20, w: 100, h: 50, r: 0 } });
  const { submitSpy } = renderInspector([node]);
  openPosition();
  const x = screen.getByLabelText<HTMLInputElement>("X");
  fireEvent.change(x, { target: { value: "42" } });
  fireEvent.blur(x);
  expect(x.closest("form")?.getAttribute("data-blanco-pending-text")).toBe("true");
  expect(submitSpy).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  expect(submitSpy).toHaveBeenCalledTimes(1);
  expect(x.closest("form")?.getAttribute("data-blanco-pending-text")).toBe("false");
  expect(submitSpy.mock.calls[0]?.[0]).toEqual([
    {
      op: "node.place",
      id: "r1",
      parentId: null,
      order: "h",
      pose: { x: 42, y: 20, w: 100, h: 50, r: 0 },
    },
  ]);

  submitSpy.mockClear();
  fireEvent.change(x, { target: { value: "43" } });
  fireEvent.change(x, { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  expect(submitSpy).not.toHaveBeenCalled();
  expect(screen.getByRole("status").textContent).toMatch(/invalid/i);
});

it("hard rule 7: text field input keeps DOM node across remote change to node", () => {
  const node = makeNode("s1", { type: "core.sticky", texts: { body: "hello" } });
  const { fake } = renderInspector([node]);
  const input = screen.getByLabelText<HTMLTextAreaElement>("body");
  const before = input;
  act(() => {
    fake.emitScene(makeScene([{ ...node, pose: { ...node.pose, x: 999 } }]));
  });
  const after = screen.getByLabelText<HTMLTextAreaElement>("body");
  expect(after).toBe(before);
});

it("unknown type shows placeholder with type name and no inputs", () => {
  const node = makeNode("u1", { type: "vendor.unknown", props: { a: 1 }, texts: { title: "t" } });
  renderInspector([node]);
  expect(screen.getByText(/Unknown object type: vendor\.unknown/)).toBeTruthy();
  expect(screen.queryByLabelText("X")).toBeNull();
  expect(screen.getByLabelText("Raw data")).toBeTruthy();
});

it("registered plugin panel replaces form; cleanup removes it", () => {
  const node = makeNode("r1", { type: "core.rect" });
  const fake = createFakeSession({ scene: makeScene([node]) });
  let cleanupPanel: (() => void) | undefined;
  const plugin = {
    manifest: {
      id: "test.panel",
      version: "1.0.0",
      sdkMajor: 1,
      shapeTypes: [],
      commands: [],
      requires: [],
      optional: [],
    },
    activate: () => ({ ok: true, value: () => undefined }),
    present: (registry: PresentationRegistry) => {
      const r = registry.registerPanel("test.panel.one", {
        appliesTo: (sel) => sel.some((n) => n.type === "core.rect"),
        title: "Rect Panel",
        sidebar: () => <div>Custom Panel</div>,
        sheet: () => <div>Custom Panel</div>,
      });
      if (r.ok) cleanupPanel = r.value;
      return r;
    },
  } as unknown as Plugin;
  const r = render(
    <BoardProvider session={fake.session} plugins={[plugin]}>
      <SelectOnMount id="r1" />
      <Board.Inspector />
    </BoardProvider>,
  );
  fireEvent.click(screen.getByText("select"));
  fireEvent.click(screen.getByRole("button", { name: "Details" }));
  expect(screen.getByText("Custom Panel")).toBeTruthy();
  expect(screen.queryByLabelText("X")).toBeNull();
  act(() => {
    cleanupPanel?.();
  });
  expect(screen.queryByText("Custom Panel")).toBeNull();
  openPosition();
  expect(screen.getByLabelText("X")).toBeTruthy();
  r.unmount();
});

it("viewer sees no inputs", () => {
  const node = makeNode("r1", { type: "core.rect", pose: { x: 1, y: 2, w: 10, h: 20, r: 0 } });
  renderInspector([node], "viewer");
  expect(screen.queryByLabelText("X")).toBeNull();
  expect(screen.queryByRole("button", { name: /lock|unlock/i })).toBeNull();
  openPosition();
  expect(screen.getByText("1")).toBeTruthy();
});

it("lock button submits core.lock.set", () => {
  const node = makeNode("r1", { type: "core.rect", locked: false });
  const { submitSpy } = renderInspector([node]);
  fireEvent.click(screen.getByRole("button", { name: "Lock" }));
  expect(submitSpy).toHaveBeenCalledTimes(1);
  expect(submitSpy.mock.calls[0]?.[0]).toEqual([{ op: "node.lock", id: "r1", locked: true }]);
});

it("RV25-01: invalid pose is held for correction after Apply", () => {
  const node = makeNode("r1", { type: "core.rect", pose: { x: 0, y: 0, w: 10, h: 10, r: 0 } });
  renderInspector([node]);
  openPosition();
  const x = screen.getByLabelText<HTMLInputElement>("X");
  x.focus();
  fireEvent.change(x, { target: { value: "" } });
  fireEvent.blur(x);
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  expect(screen.getByRole("status").textContent).toMatch(/invalid/i);
});

it("TASK-131: a section exposes position and size but no rotation control", () => {
  const section = makeNode("s1", {
    type: "core.section",
    pose: { x: 1, y: 2, w: 480, h: 320, r: 0 },
  });
  renderInspector([section]);
  openPosition();
  expect(screen.getByLabelText("X")).toBeTruthy();
  expect(screen.getByLabelText("Y")).toBeTruthy();
  expect(screen.getByLabelText("W")).toBeTruthy();
  expect(screen.getByLabelText("H")).toBeTruthy();
  expect(screen.queryByLabelText("Rotation")).toBeNull();
});

it("RV25-02: untouched fractional rotation blur does not submit", () => {
  const node = makeNode("r1", {
    type: "core.rect",
    pose: { x: 0, y: 0, w: 10, h: 10, r: Math.PI / 720 },
  });
  const { submitSpy } = renderInspector([node]);
  openPosition();
  const r = screen.getByLabelText<HTMLInputElement>("Rotation");
  r.focus();
  fireEvent.blur(r);
  expect(submitSpy).not.toHaveBeenCalled();
});

it("RV25-04 ruling: locked ancestor makes pose read-only", () => {
  const group = makeNode("g1", { type: "core.group", locked: true });
  const child = makeNode("c1", {
    type: "core.rect",
    parentId: "g1",
    pose: { x: 1, y: 2, w: 10, h: 10, r: 0 },
  });
  const fake = createFakeSession({ scene: makeScene([group, child]) });
  render(
    <BoardProvider session={fake.session} plugins={[]}>
      <SelectOnMount id="c1" />
      <Board.Inspector />
    </BoardProvider>,
  );
  fireEvent.click(screen.getByText("select"));
  fireEvent.click(screen.getByRole("button", { name: "Details" }));
  openPosition();
  expect(screen.queryByLabelText("X")).toBeNull();
  expect(screen.getByText("1")).toBeTruthy();
  expect(screen.getAllByRole("status").some((s) => /locked by ancestor/i.test(s.textContent))).toBe(
    true,
  );
});

it("RV25-06: viewer does not get editable custom panel", () => {
  const node = makeNode("r1", { type: "core.rect" });
  const fake = createFakeSession({ scene: makeScene([node]), role: "viewer" });
  const plugin = {
    manifest: {
      id: "test.panel",
      version: "1.0.0",
      sdkMajor: 1,
      shapeTypes: [],
      commands: [],
      requires: [],
      optional: [],
    },
    activate: () => ({ ok: true, value: () => undefined }),
    present: (registry: PresentationRegistry) =>
      registry.registerPanel("test.panel.one", {
        appliesTo: (sel) => sel.some((n) => n.type === "core.rect"),
        title: "Rect Panel",
        sidebar: () => <input aria-label="Custom Input" />,
        sheet: () => <input aria-label="Custom Input" />,
      }),
  } as unknown as Plugin;
  render(
    <BoardProvider session={fake.session} plugins={[plugin]}>
      <SelectOnMount id="r1" />
      <Board.Inspector />
    </BoardProvider>,
  );
  fireEvent.click(screen.getByText("select"));
  fireEvent.click(screen.getByRole("button", { name: "Details" }));
  expect(screen.queryByLabelText("Custom Input")).toBeNull();
  expect(screen.queryByLabelText("X")).toBeNull();
});

it("RV25-08: unknown placeholder shows full raw node", () => {
  const node = {
    ...makeNode("u1", { type: "vendor.unknown", props: { a: 1 }, texts: { title: "t" } }),
    vendorExtra: { key: "欄位" },
  };
  renderInspector([node]);
  const raw = screen.getByLabelText("Raw data").textContent;
  expect(raw).toContain("vendorExtra");
  expect(raw).toContain("欄位");
});

it("RV25-14: empty numeric prop does not submit zero", () => {
  const node = makeNode("w1", { type: "vendor.test.widget", props: { count: 2 } });
  const widgetPlugin: Plugin = {
    manifest: {
      id: "vendor.test",
      version: "1.0.0",
      sdkMajor: 1,
      shapeTypes: ["vendor.test.widget"],
      commands: [],
      requires: [],
      optional: [],
    },
    activate(registry) {
      return registry.registerShape({
        type: "vendor.test.widget",
        v: 1,
        defaults: () => ({
          pose: { x: 0, y: 0, w: 100, h: 50, r: 0 },
          props: { count: 2 },
          texts: {},
        }),
        validate: () => [],
        migrateOne: (n) => ({ ok: true, value: n }),
        geometry: {
          bounds: (n) => ({ x: 0, y: 0, w: n.pose.w, h: n.pose.h, r: 0 }),
          hitTest: () => false,
          ports: () => [],
        },
        accessibleName: () => "Widget",
        fieldAccess: () => "writable",
      });
    },
  };
  const fake = createFakeSession({ scene: makeScene([node]), role: "editor" });
  const submitSpy = vi.spyOn(fake.session, "submit");
  render(
    <BoardProvider session={fake.session} plugins={[widgetPlugin]} role="editor">
      <SelectOnMount id={node.id} />
      <Board.Inspector />
    </BoardProvider>,
  );
  fireEvent.click(screen.getByText("select"));
  const input = screen.getByLabelText<HTMLInputElement>("count");
  fireEvent.change(input, { target: { value: "" } });
  fireEvent.blur(input);
  expect(submitSpy).not.toHaveBeenCalled();
  expect(screen.getByRole("status").textContent).toMatch(/invalid/i);
});

it("TASK-137 P20: freehand inspector offers Thin/Medium/Thick widths and colour picker", () => {
  const node = makeNode("f1", {
    type: "core.freehand",
    props: { points: [0, 0, 10, 10], width: 2 },
  });
  const { submitSpy } = renderInspector([node]);
  expect(screen.queryByLabelText("width")).toBeNull();
  const widths = screen.getByRole("group", { name: "Pen width" });
  expect(within(widths).getByRole("button", { name: "Medium" }).getAttribute("aria-pressed")).toBe(
    "true",
  );
  fireEvent.click(within(widths).getByRole("button", { name: "Thick" }));
  expect(submitSpy).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("group", { name: "stroke colour" })).toBeTruthy();
});

it("RV25-03: pose submit rejection is surfaced", () => {
  const node = makeNode("r1", { type: "core.rect", pose: { x: 0, y: 0, w: 10, h: 10, r: 0 } });
  const fake = createFakeSession({ scene: makeScene([node]) });
  vi.spyOn(fake.session, "submit").mockReturnValue({
    ok: false,
    problem: { code: "QUOTA", message: "Local storage full", requestId: "t", retryable: false },
  });
  render(
    <BoardProvider session={fake.session} plugins={[]}>
      <SelectOnMount id="r1" />
      <Board.Inspector />
    </BoardProvider>,
  );
  fireEvent.click(screen.getByText("select"));
  fireEvent.click(screen.getByRole("button", { name: "Details" }));
  openPosition();
  const x = screen.getByLabelText<HTMLInputElement>("X");
  fireEvent.change(x, { target: { value: "42" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  expect(screen.getByRole("status").textContent).toContain("Local storage full");
});

it("RV25-11: presentation cleanup failures are isolated on unmount", () => {
  const node = makeNode("r1", { type: "core.rect" });
  const fake = createFakeSession({ scene: makeScene([node]) });
  const bad = {
    manifest: {
      id: "bad.panel",
      version: "1.0.0",
      sdkMajor: 1,
      shapeTypes: [],
      commands: [],
      requires: [],
      optional: [],
    },
    activate: () => ({ ok: true, value: () => undefined }),
    present: () => ({
      ok: true,
      value: () => {
        throw new Error("boom");
      },
    }),
  } as unknown as Plugin;
  const goodCleanup = vi.fn();
  const good = {
    manifest: {
      id: "good.panel",
      version: "1.0.0",
      sdkMajor: 1,
      shapeTypes: [],
      commands: [],
      requires: [],
      optional: [],
    },
    activate: () => ({ ok: true, value: () => undefined }),
    present: () => ({ ok: true, value: goodCleanup }),
  } as unknown as Plugin;
  const r = render(
    <BoardProvider session={fake.session} plugins={[bad, good]}>
      <Board.Inspector />
    </BoardProvider>,
  );
  expect(() => {
    r.unmount();
  }).not.toThrow();
  expect(goodCleanup).toHaveBeenCalledTimes(1);
});

it("TASK-60: desktop attribution follows the affected object, keeps focus, and expires", () => {
  vi.useFakeTimers();
  try {
    const node = makeNode("s1", { type: "core.sticky", texts: { body: "hello" } });
    const { fake } = renderInspector([node]);
    const input = screen.getByLabelText<HTMLTextAreaElement>("body");
    act(() => {
      input.focus();
      fake.emitScene(makeScene([node]), { source: "local", affected: [node.id] });
    });
    expect(screen.queryByText(/just updated/)).toBeNull();
    act(() => {
      fake.emitScene(makeScene([node]), {
        source: "remote",
        affected: ["other"],
        attribution: { actor: { id: "ian", name: "Ian" } },
      });
    });
    expect(screen.queryByText(/Ian just/)).toBeNull();
    act(() => {
      fake.emitScene(makeScene([{ ...node, pose: { ...node.pose, x: 32 } }]), {
        source: "remote",
        affected: [node.id],
        attribution: { actor: { id: "ian", name: "Ian" }, description: "Move object" },
      });
    });
    expect(screen.getByText("Ian just moved this sticky note.")).toBeTruthy();
    expect(screen.getByLabelText("body")).toBe(input);
    expect(document.activeElement).toBe(input);
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.queryByText(/Ian just/)).toBeNull();
    expect(document.activeElement).toBe(input);
  } finally {
    vi.useRealTimers();
  }
});

it("TASK60-03: a local edit clears only the affected object's remote caption", () => {
  vi.useFakeTimers();
  try {
    const node = makeNode("s1", { type: "core.sticky", texts: { body: "Hello" } });
    const other = makeNode("s2", { type: "core.sticky", texts: { body: "Other" } });
    const { fake } = renderInspector([node, other]);
    const remote = { ...node, pose: { ...node.pose, x: 10 } };
    act(() => {
      fake.emitScene(makeScene([remote, other]), {
        source: "remote",
        affected: [node.id],
        attribution: { actor: { id: "ian", name: "Ian" } },
      });
    });
    expect(screen.getByText("Ian just updated this sticky note.")).toBeTruthy();

    const changedOther = { ...other, pose: { ...other.pose, x: 20 } };
    act(() => {
      fake.emitScene(makeScene([remote, changedOther]), {
        source: "local",
        affected: [other.id],
      });
    });
    expect(screen.getByText("Ian just updated this sticky note.")).toBeTruthy();

    act(() => {
      fake.emitScene(makeScene([{ ...remote, pose: { ...remote.pose, x: 30 } }, changedOther]), {
        source: "local",
        affected: [node.id],
      });
    });
    expect(screen.queryByText("Ian just updated this sticky note.")).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it("P14: freehand hides points, text align is a segmented control, no uppercase labels, no duplicate white swatch", () => {
  const stroke = makeNode("f1", {
    type: "core.freehand",
    props: { points: [0, 0, 10, 10], width: 2 },
  });
  renderInspector([stroke]);
  expect(screen.queryByText(/points/i)).toBeNull();
  expect(screen.queryByText(/read-only field/i)).toBeNull();
  cleanup();

  const text = makeNode("t1", {
    type: "core.text",
    props: { align: "left" },
    texts: { body: "Hello" },
  });
  renderInspector([text]);
  const alignGroup = screen.getByRole("group", { name: "Align" });
  expect(
    within(alignGroup).getByRole("button", { name: "Left" }).getAttribute("aria-pressed"),
  ).toBe("true");
  expect(within(alignGroup).getByRole("button", { name: "Centre" })).toBeTruthy();
  expect(within(alignGroup).getByRole("button", { name: "Right" })).toBeTruthy();
  cleanup();

  localStorage.setItem("blanco.recent-custom-colours.board-1", JSON.stringify(["#ffffff"]));
  const rect = makeNode("r1", { type: "core.rect", props: { fill: "surface.panel" } });
  renderInspector([rect]);
  const fillGroup = screen.getByRole("group", { name: "fill colour" });
  const whiteButtons = within(fillGroup)
    .getAllByRole("button")
    .filter((btn) => /white|#ffffff/iu.test(btn.getAttribute("aria-label") ?? ""));
  expect(whiteButtons.length).toBe(1);
});

it("TASK-139 fix4 (4): rejected align change surfaces the problem message", () => {
  const text = makeNode("t1", {
    type: "core.text",
    props: { align: "left" },
    texts: { body: "Hello" },
  });
  const { submitSpy } = renderInspector([text]);
  submitSpy.mockReturnValueOnce({
    ok: false,
    problem: { code: "CONFLICT", message: "Align rejected", requestId: "r", retryable: false },
  });
  const alignGroup = screen.getByRole("group", { name: "Align" });
  fireEvent.click(within(alignGroup).getByRole("button", { name: "Centre" }));
  expect(screen.getAllByRole("status").some((s) => s.textContent === "Align rejected")).toBe(true);
});

it("R7-D: changed scalar input blocks reload until submitted", () => {
  const { submitSpy } = renderInspector([
    makeNode("ink", {
      type: "core.freehand",
      props: { points: [0, 0, 20, 10], width: 2, highlighter: false },
    }),
  ]);
  const field = screen.getByRole("textbox", { name: "highlighter" });
  fireEvent.change(field, { target: { value: "true" } });
  expect(field.getAttribute("data-blanco-pending-text")).toBe("true");
  fireEvent.blur(field);
  expect(submitSpy).toHaveBeenCalledOnce();
  expect(field.getAttribute("data-blanco-pending-text")).toBe("false");
});

function renderScalarInspector() {
  const node = makeNode("ink", {
    type: "core.freehand",
    props: { points: [0, 0, 20, 10], width: 2, highlighter: false },
  });
  const { fake, submitSpy } = renderInspector([node]);
  const field = screen.getByRole<HTMLInputElement>("textbox", { name: "highlighter" });
  return { fake, submitSpy, field, node };
}

it.each(["untouched", "new typing", "composition"] as const)(
  "R8-B: a refused scalar save resets only its own value (%s)",
  async (mode) => {
    const { fake, submitSpy, field, node } = renderScalarInspector();
    const problem = {
      code: "QUOTA",
      message: "Storage quota exceeded",
      requestId: "field",
      retryable: true,
    } as const;
    let refuse!: () => void;
    submitSpy.mockReturnValueOnce({
      ok: true,
      value: {
        txnId: "accepted",
        local: "volatile",
        affected: [node.id],
        settled: new Promise((resolve) => {
          refuse = () => {
            resolve({ ok: false, problem });
          };
        }),
      },
    });
    fireEvent.change(field, { target: { value: "true" } });
    fireEvent.blur(field);
    act(() => {
      fake.emitScene(makeScene([{ ...node, props: { ...node.props, highlighter: true } }]));
    });
    field.focus();
    if (mode === "new typing") fireEvent.change(field, { target: { value: "new" } });
    if (mode === "composition") fireEvent.compositionStart(field);
    await act(() => {
      fake.emitScene(makeScene([node]));
      refuse();
      return Promise.resolve();
    });
    expect(field.value).toBe(
      mode === "untouched" ? "false" : mode === "composition" ? "true" : "new",
    );
    expect(field.getAttribute("data-blanco-pending-text")).toBe(
      mode === "untouched" ? "false" : "true",
    );
    expect(document.activeElement).toBe(field);
    const message = "Highlighter was not changed to true. Storage quota exceeded";
    expect(screen.getByText(message)).toBeTruthy();
    if (mode === "untouched") {
      act(() => {
        fake.emitScene(makeScene([{ ...node, props: { ...node.props, highlighter: true } }]));
      });
      expect(field.value).toBe("true");
      fireEvent.change(field, { target: { value: "false" } });
      expect(screen.getByText(message)).toBeTruthy();
      fireEvent.blur(field);
      await act(() => Promise.resolve());
      expect(screen.queryByText(message)).toBeNull();
    }
  },
);

it("R8-B: a synchronous scalar refusal restores the board value and marks the field clean", () => {
  const { field, submitSpy } = renderScalarInspector();
  submitSpy.mockReturnValueOnce({
    ok: false,
    problem: { code: "QUOTA", message: "Quota exceeded", requestId: "immediate", retryable: true },
  });
  fireEvent.change(field, { target: { value: "true" } });
  fireEvent.blur(field);
  expect(screen.getByText("Highlighter was not changed to true. Quota exceeded")).toBeTruthy();
  expect(field.value).toBe("false");
  expect(field.dataset["blancoPendingText"]).toBe("false");
});

it("R8-B: a late first refusal stays hidden while the second scalar edit is pending", async () => {
  const { field, submitSpy, node, fake } = renderScalarInspector();
  function deferRefusal(message: string) {
    let refuse!: () => void;
    submitSpy.mockReturnValueOnce({
      ok: true,
      value: {
        txnId: message,
        local: "volatile",
        affected: [node.id],
        settled: new Promise((resolve) => {
          refuse = () => {
            resolve({
              ok: false,
              problem: { code: "QUOTA", message, requestId: message, retryable: true },
            });
          };
        }),
      },
    });
    return refuse;
  }
  const first = deferRefusal("First refusal");
  const second = deferRefusal("Second refusal");
  fireEvent.change(field, { target: { value: "true" } });
  fireEvent.blur(field);
  act(() => {
    fake.emitScene(makeScene([{ ...node, props: { ...node.props, highlighter: true } }]));
  });
  fireEvent.change(field, { target: { value: "false" } });
  fireEvent.blur(field);
  expect(submitSpy).toHaveBeenCalledTimes(2);
  await act(() => {
    first();
    return Promise.resolve();
  });
  expect(screen.queryByText(/First refusal/)).toBeNull();
  await act(() => {
    second();
    return Promise.resolve();
  });
  expect(screen.getByText("Highlighter was not changed to false. Second refusal")).toBeTruthy();
  expect(screen.queryByText(/First refusal/)).toBeNull();
});

it("R8-B: blur during scalar composition keeps the draft without submitting it", () => {
  const { field, submitSpy } = renderScalarInspector();
  fireEvent.compositionStart(field);
  fireEvent.change(field, { target: { value: "true" } });
  fireEvent.blur(field);
  expect(submitSpy).not.toHaveBeenCalled();
  expect(field.value).toBe("true");
  expect(field.dataset["blancoPendingText"]).toBe("true");
  fireEvent.compositionEnd(field);
});

const scalarRefused = {
  ok: false,
  problem: { code: "QUOTA", message: "Quota exceeded", requestId: "field", retryable: true },
} as const;

it.each([
  [12, " 1e2 ", "Value was not changed to 100."],
  [false, " true ", "Value was not changed to true."],
  ["old", "paper", "Value was not changed to “paper”."],
  ["old", "", "Value was not cleared."],
] as const)("R8-C: readable refusal for %j entered as %j", (value, raw, message) => {
  const { submitSpy } = renderInspector([
    makeNode("ink", { type: "core.freehand", props: { value } }),
  ]);
  submitSpy.mockReturnValueOnce(scalarRefused);
  const field = screen.getByRole("textbox", { name: "value" });
  fireEvent.change(field, { target: { value: raw } });
  fireEvent.blur(field);
  expect(screen.getByText(message + " Quota exceeded")).toBeTruthy();
});

it("R8-C: a validation error has its own line alongside a refusal", () => {
  const { field, submitSpy } = renderScalarInspector();
  submitSpy.mockReturnValueOnce(scalarRefused);
  fireEvent.change(field, { target: { value: "true" } });
  fireEvent.blur(field);
  fireEvent.change(field, { target: { value: "invalid" } });
  fireEvent.blur(field);
  const statuses = within(field.closest("label")!).getAllByRole("status");
  expect(statuses.map((status) => status.textContent)).toEqual([
    "Highlighter was not changed to true. Quota exceeded",
    "Invalid value",
  ]);
});

it("R8-C: only a typed revert dismisses the refusal on blur", () => {
  const { field, submitSpy } = renderScalarInspector();
  submitSpy.mockReturnValueOnce(scalarRefused);
  fireEvent.change(field, { target: { value: "true" } });
  fireEvent.blur(field);
  fireEvent.focus(field);
  fireEvent.blur(field);
  const message = "Highlighter was not changed to true. Quota exceeded";
  expect(screen.getByText(message)).toBeTruthy();
  fireEvent.change(field, { target: { value: "true" } });
  fireEvent.change(field, { target: { value: "false" } });
  fireEvent.blur(field);
  expect(screen.queryByText(message)).toBeNull();
  expect(submitSpy).toHaveBeenCalledTimes(1);
});

it("R8-C: pending composition is marked before its first change", () => {
  const { field } = renderScalarInspector();
  fireEvent.compositionStart(field);
  expect(field.value).toBe("false");
  expect(field.dataset["blancoPendingText"]).toBe("true");
});

it("R8-C: an immediately refused second edit keeps its message when the first is refused late", async () => {
  const { field, submitSpy, node, fake } = renderScalarInspector();
  let refuse!: () => void;
  submitSpy.mockReturnValueOnce({
    ok: true,
    value: {
      txnId: "first",
      local: "volatile",
      affected: [node.id],
      settled: new Promise((resolve) => {
        refuse = () => {
          resolve({
            ...scalarRefused,
            problem: { ...scalarRefused.problem, message: "First refusal" },
          });
        };
      }),
    },
  });
  fireEvent.change(field, { target: { value: "true" } });
  fireEvent.blur(field);
  act(() => {
    fake.emitScene(makeScene([{ ...node, props: { ...node.props, highlighter: true } }]));
  });
  submitSpy.mockReturnValueOnce(scalarRefused);
  fireEvent.change(field, { target: { value: "false" } });
  fireEvent.blur(field);
  const message = "Highlighter was not changed to false. Quota exceeded";
  expect(screen.getByText(message)).toBeTruthy();
  await act(() => {
    refuse();
    fake.emitScene(makeScene([node]));
    return Promise.resolve();
  });
  expect(screen.getByText(message)).toBeTruthy();
  expect(screen.queryByText(/First refusal/)).toBeNull();
  expect(field.value).toBe("false");
});

it("R8-C: focus and blur keep a second refusal until the user types again", () => {
  const { submitSpy } = renderInspector([
    makeNode("ink", { type: "core.freehand", props: { value: 12 } }),
  ]);
  submitSpy.mockReturnValue(scalarRefused);
  const field = screen.getByRole("textbox", { name: "value" });
  for (const value of ["25", "46"]) {
    fireEvent.change(field, { target: { value } });
    fireEvent.blur(field);
    expect(screen.getByText(`Value was not changed to ${value}. Quota exceeded`)).toBeTruthy();
  }
  fireEvent.focus(field);
  fireEvent.blur(field);
  expect(screen.getByText("Value was not changed to 46. Quota exceeded")).toBeTruthy();
  expect(submitSpy).toHaveBeenCalledTimes(2);
});
