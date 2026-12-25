// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createEditor, type Editor } from "@blanco/editor";
import {
  useBoundField,
  useBoundText,
  useBoundConfirmation,
  useGesture,
  resolveBoundTarget,
} from "./index";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";

afterEach(cleanup);

function fixture() {
  const scene = (value = "old") =>
    makeScene([
      makeNode("a", { type: "core.sticky", props: { color: value }, texts: { body: value } }),
      makeNode("b", { type: "core.sticky", props: { color: "other" }, texts: { body: "other" } }),
    ]);
  const control = createFakeSession({ scene: scene() });
  const editor = createEditor(control.session, { plugins: [], newId: () => "generated" });
  return { ...control, editor, scene };
}

function Field({ editor, id }: { editor: Editor; id: string }) {
  const field = useBoundField(editor, { target: "node", id, path: ["color"] });
  return (
    <>
      <input aria-label="Bound field" key={field.key} {...field.input} />
      {field.problem && <div role="alert">{field.problem}</div>}
    </>
  );
}

it("TASK-36: untouched blur does not overwrite a newer field value", () => {
  const f = fixture();
  render(<Field editor={f.editor} id="a" />);
  const input = screen.getByRole<HTMLInputElement>("textbox");
  fireEvent.focus(input);
  act(() => {
    f.emitScene(f.scene("remote"));
  });
  fireEvent.blur(input);
  expect(input.value).toBe("remote");
  expect(f.submitted).toEqual([]);
  f.editor.dispose();
});

it("TASK-36: a dirty scalar conflicts against the live baseline and a different ID gets no draft", () => {
  const f = fixture();
  const { rerender } = render(<Field editor={f.editor} id="a" />);
  const input = screen.getByRole<HTMLInputElement>("textbox");
  fireEvent.change(input, { target: { value: "mine" } });
  expect(input.getAttribute("data-blanco-pending-text")).toBe("true");
  act(() => {
    f.emitScene(f.scene("remote"));
  });
  expect(screen.getByRole("textbox")).toBe(input);
  fireEvent.blur(input);
  expect(screen.getByRole("alert").textContent).toMatch(/changed/i);
  expect(f.submitted).toEqual([]);
  rerender(<Field editor={f.editor} id="b" />);
  expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("other");
  fireEvent.blur(screen.getByRole("textbox"));
  expect(f.submitted).toEqual([]);
  f.editor.dispose();
});

it("TASK-36: field editing submits only once and never writes an abandoned composition", () => {
  const f = fixture();
  const { rerender } = render(<Field editor={f.editor} id="a" />);
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "mine" } });
  fireEvent.blur(input);
  fireEvent.blur(input);
  expect(f.submitted.map(({ ops }) => ops)).toEqual([
    [{ op: "field.set", target: "node", id: "a", path: ["color"], value: "mine" }],
  ]);
  fireEvent.compositionStart(input);
  fireEvent.change(input, { target: { value: "編集中" } });
  rerender(<Field editor={f.editor} id="b" />);
  const next = screen.getByRole<HTMLInputElement>("textbox");
  fireEvent.compositionEnd(next, { data: "編集中" });
  fireEvent.blur(next);
  expect(next.value).toBe("other");
  expect(f.submitted).toHaveLength(1);
  f.editor.dispose();
});

function Text({ editor, id }: { editor: Editor; id: string }) {
  const text = useBoundText(editor, { nodeId: id, field: "body" }, { idleMs: 0 });
  return (
    <>
      <textarea aria-label="Bound text" key={text.key} ref={text.ref} defaultValue={text.value} />
      {text.problem && <div role="alert">{text.problem}</div>}
    </>
  );
}

it("TASK-36: text stays local during composition, detects a newer value, and releases across identity changes", () => {
  const f = fixture();
  const release = vi.fn();
  const original = f.session.text({ nodeId: "a", field: "body" });
  const replace = vi.fn(original.replace.bind(original));
  const session: Editor["session"] = {
    ...f.session,
    text: (at) => ({
      ...f.session.text(at),
      read: () =>
        f.session.snapshot().scene.nodes.find(({ id }) => "nodeId" in at && id === at.nodeId)
          ?.texts["body"] ?? "",
      replace,
      release,
    }),
  };
  const editor = createEditor(session, { plugins: [], newId: () => "new" });
  const { rerender } = render(<Text editor={editor} id="a" />);
  const input = screen.getByRole<HTMLTextAreaElement>("textbox");
  input.setSelectionRange(0, 3);
  fireEvent.compositionStart(input);
  fireEvent.input(input, { target: { value: "編集中" } });
  act(() => {
    f.emitScene(f.scene("remote"));
  });
  expect(screen.getByRole("textbox")).toBe(input);
  expect(input.value).toBe("編集中");
  expect(replace).not.toHaveBeenCalled();
  fireEvent.compositionEnd(input, { data: "編" });
  expect(screen.getByRole("alert").textContent).toMatch(/changed/i);
  expect(replace).not.toHaveBeenCalled();
  fireEvent.compositionStart(input);
  rerender(<Text editor={editor} id="b" />);
  expect(release).toHaveBeenCalledTimes(1);
  const next = screen.getByRole<HTMLTextAreaElement>("textbox");
  fireEvent.compositionEnd(next, { data: "編" });
  expect(next.value).toBe("other");
  expect(replace).not.toHaveBeenCalled();
  editor.dispose();
  f.editor.dispose();
});

it("TASK-36: confirmations reject changed selection, revisions, dependencies and missing objects", () => {
  const f = fixture();
  const action = vi.fn();
  const { result, rerender } = renderHook(
    ({ id }: { id: string }) =>
      useBoundConfirmation(f.editor, id, (scene) => scene.nodes.find((node) => node.id === "b")),
    { initialProps: { id: "a" } },
  );
  act(() => {
    result.current.open();
  });
  rerender({ id: "b" });
  act(() => {
    result.current.confirm(action);
  });
  expect(result.current.problem).toMatch(/selection/i);
  rerender({ id: "a" });
  act(() => {
    result.current.open();
    f.emitScene(f.scene("updated"));
  });
  act(() => {
    result.current.confirm(action);
  });
  expect(result.current.problem).toMatch(/changed/i);
  act(() => {
    result.current.open();
    f.emitScene({ ...f.scene("updated"), nodes: [makeNode("b")] });
  });
  act(() => {
    result.current.confirm(action);
  });
  expect(result.current.problem).toMatch(/exists/i);
  act(() => {
    f.emitScene(f.scene());
    result.current.open();
  });
  act(() => {
    f.emitScene({
      ...f.scene(),
      nodes: f.scene().nodes.map((n) => (n.id === "b" ? { ...n, locked: true } : n)),
    });
  });
  act(() => {
    result.current.confirm(action);
  });
  expect(result.current.problem).toMatch(/changed/i);
  expect(action).not.toHaveBeenCalled();
  act(() => {
    result.current.open();
    result.current.confirm(action);
    result.current.confirm(action);
  });
  expect(action).toHaveBeenCalledTimes(1);
  expect(action.mock.calls[0]?.[0]).toBe("a");
  f.editor.dispose();
});

it("TASK-36: connect target resolution never substitutes a different node", () => {
  const f = fixture();
  expect(resolveBoundTarget(f.scene(), "a")?.id).toBe("a");
  expect(resolveBoundTarget(makeScene([makeNode("b")]), "a")).toBeUndefined();
  f.editor.dispose();
});

function Drag({ editor, commit }: { editor: Editor; commit: (x: number) => void }) {
  const gesture = useGesture(editor, {
    preview: (id: string) => id,
    commit(id, _event, scene) {
      commit(scene.nodes.find((node) => node.id === id)?.pose.x ?? -1);
    },
  });
  return (
    <div {...gesture.handlers}>
      <button
        onPointerDown={(e) => {
          gesture.start(e, "a");
        }}
      >
        Source
      </button>
      <output>{gesture.preview ?? ""}</output>
    </div>
  );
}

it("TASK-36: only release commits using live scene; cancel, capture loss and unmount clean up", () => {
  const f = fixture();
  const commit = vi.fn();
  const { unmount } = render(<Drag editor={f.editor} commit={commit} />);
  const source = screen.getByRole("button");
  let captured = false;
  const release = vi.fn(() => {
    captured = false;
  });
  Object.assign(source, {
    hasPointerCapture: () => captured,
    setPointerCapture: () => {
      captured = true;
    },
    releasePointerCapture: release,
  });
  const pointer = (type: string, x = 0, id = 1) => {
    fireEvent(
      source,
      Object.assign(new MouseEvent(type, { bubbles: true, button: 0, clientX: x }), {
        pointerId: id,
      }),
    );
  };
  const begin = () => {
    pointer("pointerdown");
    pointer("pointermove", 12);
  };
  begin();
  expect(screen.getByRole("status").textContent).toBe("a");
  expect(commit).not.toHaveBeenCalled();
  pointer("pointercancel", 0, 2);
  expect(screen.getByRole("status").textContent).toBe("a");
  pointer("lostpointercapture");
  expect(screen.getByRole("status").textContent).toBe("");
  pointer("pointerup", 12);
  begin();
  fireEvent.keyDown(source, { key: "Escape" });
  pointer("pointerup", 12);
  begin();
  act(() => {
    f.emitScene(makeScene([makeNode("a", { pose: { x: 77, y: 0, w: 5, h: 5, r: 0 } })]));
  });
  pointer("pointerup", 12);
  pointer("pointerup", 12);
  expect(commit.mock.calls).toEqual([[77]]);
  begin();
  const before = release.mock.calls.length;
  unmount();
  expect(release.mock.calls.length).toBe(before + 1);
  expect(commit).toHaveBeenCalledTimes(1);
  f.editor.dispose();
});

it("TASK-36: a confirmation stays invalid after an observed revision is restored", () => {
  const f = fixture();
  const action = vi.fn();
  const { result } = renderHook(() => useBoundConfirmation(f.editor, "a"));
  act(() => {
    result.current.open();
    f.emitScene(f.scene("updated"));
    f.emitScene(f.scene());
  });
  expect(result.current.pending).toBe(false);
  act(() => {
    result.current.confirm(action);
  });
  expect(action).not.toHaveBeenCalled();
  expect(result.current.problem).toMatch(/changed/i);
  f.editor.dispose();
});

it("TASK-36: an old handler cannot reopen after a selection change or unmount", () => {
  const f = fixture();
  const { result, rerender, unmount } = renderHook(
    ({ id }: { id: string }) => useBoundConfirmation(f.editor, id),
    { initialProps: { id: "a" } },
  );
  const stale = result.current;
  rerender({ id: "b" });
  act(() => {
    expect(stale.open()).toBe(false);
  });
  expect(result.current.pending).toBe(false);
  const current = result.current;
  unmount();
  expect(current.open()).toBe(false);
  f.editor.dispose();
});
