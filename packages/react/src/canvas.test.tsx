// @vitest-environment jsdom
import type * as KonvaApi from "@blanco/konva";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { Problem, Scene } from "@blanco/model";
import type { Session, TextBinding } from "@blanco/session";
import { createStage } from "@blanco/konva";
import { BoardProvider } from "./board-provider";
import { Board } from "./board";
import { useEditor } from "./hooks";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";

const { disposeStage } = vi.hoisted(() => ({ disposeStage: vi.fn() }));
vi.mock("@blanco/konva", async (original) => ({
  ...(await original<typeof KonvaApi>()),
  createStage: vi.fn(() => ({ dispose: disposeStage })),
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});
const plugins = [] as const;
function setup(initial = "hello", role?: "viewer", type = "core.sticky") {
  const node = makeNode("sticky", {
    type,
    texts: { [type === "core.sticky" ? "body" : "label"]: initial },
  });
  const scene = makeScene([node]);
  const fake = createFakeSession({ scene });
  let current = initial;
  let next = 0;
  const anchors = new Map<string, number>();
  const listeners = new Set<(text: string, source: "local" | "remote") => void>();
  const replace = vi.fn<TextBinding["replace"]>((from, to, insert) => {
    current = current.slice(0, anchors.get(from)) + insert + current.slice(anchors.get(to));
    for (const listener of listeners) listener(current, "local");
    return fake.session.submit([]);
  });
  const session: Session = {
    ...fake.session,
    text: (at) => ({
      at,
      read: () => current,
      anchorAt(index) {
        const id = String(++next);
        anchors.set(id, index);
        return id;
      },
      indexOf: (anchor) => anchors.get(anchor) ?? null,
      replace,
      subscribe(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      release: () => undefined,
    }),
  };
  function Select() {
    const editor = useEditor();
    return (
      <button
        onClick={() => {
          editor.execute("core.select.set", { ids: ["sticky"] }, "host");
        }}
      >
        Select
      </button>
    );
  }
  const tree = (className = "") => (
    <StrictMode>
      <BoardProvider session={session} plugins={plugins} {...(role ? { role } : {})}>
        <Select />
        <Board.Canvas className={className} />
      </BoardProvider>
    </StrictMode>
  );
  const rendered = render(tree());
  function open() {
    fireEvent.click(screen.getByText("Select"));
    fireEvent.keyDown(screen.getByLabelText("Whiteboard"), { key: "Enter" });
  }
  function remoteInsert(at: number, text: string): void {
    current = current.slice(0, at) + text + current.slice(at);
    for (const [id, index] of anchors) {
      if (index >= at) anchors.set(id, index + text.length);
    }
    for (const listener of listeners) listener(current, "remote");
  }
  return {
    open,
    replace,
    node,
    scene,
    tree,
    rendered,
    remoteInsert,
    remotePrefix(prefix: string) {
      remoteInsert(0, prefix);
    },
    move(next: Scene) {
      fake.emitScene(next);
    },
  };
}

it("arch p4: Strict Mode stage effects pair setup and disposal", () => {
  const { rendered } = setup();
  const setups = vi.mocked(createStage).mock.calls.length;
  expect(setups).toBeGreaterThan(0);
  expect(disposeStage).toHaveBeenCalledTimes(setups - 1);
  rendered.unmount();
  expect(disposeStage).toHaveBeenCalledTimes(setups);
});

it("hard rule 7: position and rerenders preserve textarea identity, focus and render-only masking", () => {
  const s = setup();
  s.open();
  const input = screen.getByRole<HTMLTextAreaElement>("textbox");
  const initial = input.style.transform;
  act(() => {
    s.move({ ...s.scene, nodes: [{ ...s.node, pose: { ...s.node.pose, x: 100 } }] });
  });
  expect(screen.getByRole("textbox")).toBe(input);
  expect(input.style.transform).not.toBe(initial);
  s.rendered.rerender(s.tree("unrelated"));
  expect(screen.getByRole("textbox")).toBe(input);
  const stageEditor = vi.mocked(createStage).mock.lastCall?.[1];
  expect(stageEditor?.view().focus).toEqual({ nodeId: "sticky", field: "body" });
  expect(stageEditor?.session.snapshot().scene.nodes[0]?.texts["body"]).toBe("");
  expect(input.value).toBe("hello");
});

it("E-05: IME draft survives a remote prefix and commits once from anchored selection", () => {
  vi.useFakeTimers();
  const s = setup();
  s.open();
  const input = screen.getByRole<HTMLTextAreaElement>("textbox");
  input.setSelectionRange(5, 5);
  fireEvent.compositionStart(input);
  fireEvent.input(input, {
    target: { value: "hello卡" },
    inputType: "insertCompositionText",
    isComposing: true,
  });
  input.setSelectionRange(5, 6);
  act(() => {
    s.remotePrefix("新");
    vi.advanceTimersByTime(1000);
  });
  expect(input.value).toBe("hello卡");
  expect([input.selectionStart, input.selectionEnd]).toEqual([5, 6]);
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  fireEvent.keyDown(input, { key: "Escape", isComposing: true });
  expect(screen.getByRole("textbox")).toBe(input);
  expect(s.replace).not.toHaveBeenCalled();
  fireEvent.compositionEnd(input, { data: "卡" });
  expect(s.replace).toHaveBeenCalledOnce();
  expect(input.value).toBe("新hello卡");
});

it("E-05: plain typing batches, rebases around a remote prefix, and flushes on blur", () => {
  vi.useFakeTimers();
  const s = setup("hello");
  s.open();
  const input = screen.getByRole<HTMLTextAreaElement>("textbox");
  fireEvent.input(input, { target: { value: "hello!" } });
  input.setSelectionRange(6, 6);
  fireEvent.select(input);
  act(() => {
    s.remotePrefix("A");
    vi.advanceTimersByTime(499);
  });
  expect(input.value).toBe("Ahello!");
  expect(input.selectionStart).toBe(7);
  expect(s.replace).not.toHaveBeenCalled();
  fireEvent.blur(input);
  expect(s.replace).toHaveBeenCalledOnce();
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("E-05: a narrowed viewer cannot open the input", () => {
  const s = setup("hello", "viewer");
  s.open();
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("E-05: a late composition input cannot undo an already-merged remote edit", () => {
  vi.useFakeTimers();
  const s = setup("hello");
  s.open();
  const input = screen.getByRole<HTMLTextAreaElement>("textbox");
  fireEvent.compositionStart(input);
  fireEvent.input(input, {
    target: { value: "hello卡" },
    inputType: "insertCompositionText",
    isComposing: true,
  });
  act(() => {
    s.remotePrefix("新");
  });
  fireEvent.compositionEnd(input, { data: "卡" });
  fireEvent.input(input, {
    target: { value: "hello卡" },
    inputType: "insertCompositionText",
  });
  act(() => {
    vi.advanceTimersByTime(1000);
  });
  expect(input.value).toBe("新hello卡");
  expect(input.selectionStart).toBe(7);
  expect(s.replace).toHaveBeenCalledOnce();
});

it("E-05: the confirmed candidate takes precedence over the interim DOM value", () => {
  const s = setup("hello");
  s.open();
  const input = screen.getByRole<HTMLTextAreaElement>("textbox");
  input.setSelectionRange(1, 4);
  fireEvent.compositionStart(input);
  fireEvent.input(input, { target: { value: "hkao" }, isComposing: true });
  act(() => {
    s.remotePrefix("新");
  });
  fireEvent.compositionEnd(input, { data: "卡" });
  expect(input.value).toBe("新h卡o");
  expect(s.replace).toHaveBeenCalledWith(expect.any(String), expect.any(String), "卡");
});

it("E-05: ordinary Enter is left to the textarea and idle commits once at 500ms", () => {
  vi.useFakeTimers();
  const s = setup("hello");
  s.open();
  const input = screen.getByRole<HTMLTextAreaElement>("textbox");
  expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(true);
  fireEvent.input(input, { target: { value: "hello\n" }, inputType: "insertLineBreak" });
  act(() => {
    vi.advanceTimersByTime(499);
  });
  expect(s.replace).not.toHaveBeenCalled();
  act(() => {
    vi.advanceTimersByTime(1);
  });
  expect(s.replace).toHaveBeenCalledOnce();
  expect(s.replace).toHaveBeenCalledWith(expect.any(String), expect.any(String), "\n");
  fireEvent.keyDown(input, { key: "Escape" });
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.getByLabelText("Whiteboard")).toBe(document.activeElement);
  expect(s.replace).toHaveBeenCalledOnce();
});

it("E-05: plain typing uses the actual insertion position among repeated characters", () => {
  const s = setup("aaa");
  s.open();
  const input = screen.getByRole<HTMLTextAreaElement>("textbox");
  input.setSelectionRange(1, 1);
  fireEvent(input, new InputEvent("beforeinput", { inputType: "insertText", data: "a" }));
  fireEvent.input(input, { target: { value: "aaaa" }, inputType: "insertText" });
  input.setSelectionRange(2, 2);
  fireEvent.select(input);
  act(() => {
    s.remoteInsert(2, "X");
  });
  expect(input.value).toBe("aaaXa");
  expect(input.selectionStart).toBe(2);
  fireEvent.blur(input);
  expect(s.replace).toHaveBeenCalledWith(expect.any(String), expect.any(String), "a");
});

it("E-05: the Text tool opens its hit target and the overlay can close after a tool change", () => {
  setup();
  const canvas = screen.getByLabelText("Whiteboard");
  fireEvent.keyDown(canvas, { key: "t" });
  const editor = vi.mocked(createStage).mock.lastCall?.[1];
  const point = { x: 1, y: 1 };
  if (!editor) throw new Error("Stage was not mounted");
  act(() => {
    editor.pointer("up", {
      world: point,
      pointerType: "mouse",
      buttons: 0,
      modifiers: { shift: false, alt: false, meta: false },
      targets: ["sticky"],
    });
  });
  const input = screen.getByRole("textbox");
  act(() => {
    editor.execute("core.tool.set", { tool: "core.select" }, "host");
  });
  fireEvent.keyDown(input, { key: "Escape" });
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(editor.view().focus).toBeNull();
});

it("arch p5, E-05: the overlay composes ancestor rotation and camera translation and zoom", () => {
  const s = setup();
  const parent = makeNode("group", {
    type: "core.group",
    pose: { x: 100, y: 200, w: 100, h: 100, r: Math.PI / 2 },
  });
  act(() => {
    s.move({
      ...s.scene,
      nodes: [parent, { ...s.node, parentId: parent.id, pose: { ...s.node.pose, x: 10, y: 20 } }],
    });
  });
  const editor = vi.mocked(createStage).mock.lastCall?.[1];
  if (!editor) throw new Error("Stage was not mounted");
  act(() => {
    editor.execute("core.view.zoom", { factor: 2, at: { x: 0, y: 0 } }, "host");
    editor.execute("core.view.pan", { dx: 5, dy: 7 }, "host");
  });
  s.open();
  const input = screen.getByRole<HTMLTextAreaElement>("textbox");
  const matrix = input.style.transform.slice(7, -1).split(",").map(Number);
  [0, 2, -2, 0, 365, 427].forEach((value, i) => {
    expect(matrix[i]).toBeCloseTo(value, 8);
  });
});

it("RV35-01: Board.Canvas forwards painter problems with the failing object ID", () => {
  const { session } = createFakeSession();
  const onProblem = vi.fn<(problem: Problem) => void>();
  render(
    <BoardProvider session={session} plugins={[]} onProblem={onProblem}>
      <Board.Canvas />
    </BoardProvider>,
  );
  const options = vi.mocked(createStage).mock.lastCall?.[2];
  options?.onProblem?.("broken", new Error("Paint failed"));
  expect(onProblem).toHaveBeenCalledOnce();
  const problem = onProblem.mock.calls[0]?.[0];
  expect(problem?.affected).toEqual(["broken"]);
  expect(problem?.message).toContain("Paint failed");
});

it("R4: embedded canvases opt in to opening focus and respect the focused host or sibling", () => {
  const canvas = (autoFocus?: boolean) =>
    render(
      <BoardProvider
        session={createFakeSession({ scene: makeScene([]) }).session}
        plugins={plugins}
      >
        <Board.Canvas {...(autoFocus === undefined ? {} : { autoFocus })} />
      </BoardProvider>,
    );
  const host = render(<input aria-label="Host rename" />);
  canvas();
  expect(document.activeElement).toBe(document.body);
  const rename = host.getByRole("textbox");
  rename.focus();
  canvas(true);
  expect(document.activeElement).toBe(rename);
  rename.blur();
  const first = canvas(true).container.querySelector("[data-blanco-stage]");
  expect(document.activeElement).toBe(first);
  canvas(true);
  expect(document.activeElement).toBe(first);
});

it("E-05: Ctrl+Enter commits a rectangle label once and returns focus to the board", () => {
  const s = setup("hello", undefined, "core.rect");
  s.open();
  const input = screen.getByRole("textbox");
  fireEvent.input(input, { target: { value: "hello!" } });
  fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
  expect(s.replace).toHaveBeenCalledOnce();
  expect(s.replace).toHaveBeenCalledWith(expect.any(String), expect.any(String), "!");
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(document.activeElement).toBe(screen.getByLabelText("Whiteboard"));
});
