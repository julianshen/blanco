// @vitest-environment jsdom
import type * as KonvaApi from "@blanco/konva";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import type { Editor, Plugin } from "@blanco/editor";
import { createStage } from "@blanco/konva";
import type { PresenceValue } from "@blanco/model";
import type { PresencePort } from "@blanco/session";
import { afterEach, expect, it, vi } from "vitest";
import { Board } from "./board";

vi.mock("@blanco/konva", async (original) => ({
  ...(await original<typeof KonvaApi>()),
  createStage: vi.fn(() => ({ dispose: () => undefined })),
}));
import { BoardProvider, useBoardContext } from "./board-provider";
import { useBoundText } from "./bound-text";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";

type Members = Parameters<Parameters<PresencePort["subscribe"]>[0]>[0];
const address = { nodeId: "n1", field: "body" } as const;

function fixture() {
  const fake = createFakeSession({
    scene: makeScene([makeNode("n1", { type: "core.sticky", texts: { body: "foo" } })]),
  });
  const listeners = new Set<(members: Members) => void>();
  const set = vi.fn<PresencePort["set"]>(() => ({ ok: true, value: undefined }));
  const anchor = vi.fn((index: number) => `opaque-${String(index)}`);
  return {
    set,
    anchor,
    session: {
      ...fake.session,
      text(at: Parameters<typeof fake.session.text>[0]) {
        return {
          ...fake.session.text(at),
          read: () => "foo",
          anchorAt: anchor,
          indexOf: (token: string) => Number(token.slice(7)),
        };
      },
      presence: {
        set,
        subscribe(listener: (members: Members) => void) {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
      },
    },
    emit(members: Members) {
      for (const listener of listeners) listener(members);
    },
  };
}

function phoneLayout(phone: boolean): void {
  vi.stubGlobal("matchMedia", () => ({
    matches: phone,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("C-07 and D-05: committed selection publishes on change, and disposing one provider clears only its port", () => {
  phoneLayout(false);
  const a = fixture(),
    b = fixture();
  const editors: Editor[] = [];
  function Capture() {
    const { editor } = useBoardContext();
    if (!editors.includes(editor)) editors.push(editor);
    return null;
  }
  function App({ left }: { left: boolean }) {
    return (
      <>
        {left && (
          <BoardProvider key="a" session={a.session} plugins={plugins}>
            <Capture />
          </BoardProvider>
        )}
        <BoardProvider key="b" session={b.session} plugins={plugins}>
          <Capture />
        </BoardProvider>
      </>
    );
  }
  const plugins = [] as const;
  const view = render(<App left />);
  expect(a.set).toHaveBeenCalledExactlyOnceWith({ device: "desktop", selection: [] });
  expect(b.set).toHaveBeenCalledExactlyOnceWith({ device: "desktop", selection: [] });
  act(() => {
    editors[0]?.execute("core.select.set", { ids: ["n1"] }, "toolbar");
    editors[0]?.execute("core.select.set", { ids: ["n1"] }, "toolbar");
  });
  expect(a.set.mock.calls.map(([value]) => value?.selection)).toEqual([[], ["n1"]]);
  expect(b.set).toHaveBeenCalledTimes(1);
  view.rerender(<App left={false} />);
  expect(a.set).toHaveBeenLastCalledWith(null);
  expect(b.set).toHaveBeenCalledTimes(1);
});

it.each([
  [false, 4],
  [true, 2],
] as const)("C-07: avatar stack caps visible members (phone=%s)", (phone, cap) => {
  phoneLayout(phone);
  const f = fixture();
  render(
    <BoardProvider session={f.session} plugins={[]}>
      <Board.Header />
    </BoardProvider>,
  );
  const names = ["Alice", "Bob", "Celine", "Dorothy", "Ella", "Fran"];
  const value = { device: "phone", selection: [] } as const;
  act(() => {
    f.emit(names.map((name) => ({ name, actorId: name, value })));
  });
  const avatars = () =>
    screen.queryAllByRole("button").filter((button) => button.hasAttribute("data-blanco-avatar"));
  expect(avatars()).toHaveLength(cap);
  for (const name of names.slice(0, cap)) expect(screen.getByRole("button", { name })).toBeTruthy();
  expect(screen.getByText(`+${String(names.length - cap)}`)).toBeTruthy();
  act(() => {
    f.emit([]);
  });
  expect(avatars()).toHaveLength(0);
});

it("C-07 and hard rule 7: field presence uses binding anchors, freezes during composition and decorates the same input", () => {
  phoneLayout(false);
  const f = fixture();
  function Field() {
    const { editor } = useBoardContext();
    const field = useBoundText(editor, address);
    return <textarea aria-label="Body" ref={field.ref} key={field.key} />;
  }
  const rendered = render(
    <BoardProvider session={f.session} plugins={[]}>
      <Field />
    </BoardProvider>,
  );
  const input = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Body" });
  input.setSelectionRange(1, 1);
  act(() => {
    input.focus();
  });
  const last = (): PresenceValue | null | undefined => f.set.mock.lastCall?.[0];
  expect(last()?.text).toMatchObject({ at: address, anchor: "opaque-1" });
  fireEvent.compositionStart(input);
  const before = f.set.mock.calls.length;
  const remote = {
    actorId: "b",
    name: "Yuki",
    value: { device: "phone", selection: [], text: { at: address, anchor: "remote" } },
  } as const;
  fireEvent.input(input, { target: { value: "f候oo" } });
  input.setSelectionRange(3, 3);
  fireEvent.select(input);
  act(() => {
    f.emit([remote]);
  });
  expect(screen.getByText("Yuki · phone")).toBeTruthy();
  expect(screen.getByRole("textbox", { name: "Body" })).toBe(input);
  expect(input.value).toBe("f候oo");
  expect(f.set).toHaveBeenCalledTimes(before);
  expect(last()?.text?.anchor).toBe("opaque-1");
  act(() => {
    f.emit([]);
  });
  expect(screen.queryByText("Yuki · phone")).toBeNull();
  act(() => {
    input.blur();
  });
  expect(last()?.text).toBeUndefined();
  rendered.unmount();
  expect(f.set).toHaveBeenLastCalledWith(null);
});

it("hard rule 6: preview selection and cursor movement stay private until the gesture ends", () => {
  phoneLayout(false);
  const f = fixture();
  const capture = vi.fn<(context: ReturnType<typeof useBoardContext>) => void>();
  function Capture() {
    capture(useBoardContext());
    return null;
  }
  const id = "test.presence.drag";
  const plugin: Plugin = {
    manifest: {
      id: "test.presence",
      version: "1.0.0",
      sdkMajor: 1,
      shapeTypes: [],
      commands: [],
      requires: [],
      optional: [],
    },
    activate(registry) {
      return registry.registerTool({
        id,
        onPointerDown(context) {
          context.setPreview({ nodes: [], edges: [], marquee: { x: 0, y: 0, w: 10, h: 10 } });
          context.setView({ selection: ["preview"] });
        },
        onPointerMove() {
          /* The test advances the cursor through the same provider as the canvas. */
        },
        onPointerUp(context) {
          context.setView({ selection: ["n1"] });
          context.setPreview(null);
        },
        cancel(context) {
          context.setPreview(null);
        },
      });
    },
  };
  render(
    <BoardProvider session={f.session} plugins={[plugin]}>
      <Capture />
    </BoardProvider>,
  );
  const context = capture.mock.lastCall?.[0];
  if (!context?.presence) throw new Error("Missing provider presence");
  const { editor, presence } = context;
  const pointer = {
    world: { x: 10, y: 10 },
    pointerType: "mouse",
    buttons: 1,
    modifiers: { shift: false, alt: false, meta: false },
    targets: [],
  } as const;
  act(() => {
    editor.execute("core.tool.set", { tool: id }, "host");
    editor.pointer("down", pointer);
    presence.cursor({ x: 42, y: 17 });
  });
  expect(f.set).toHaveBeenCalledTimes(1);
  act(() => {
    editor.pointer("up", pointer);
  });
  expect(f.set).toHaveBeenLastCalledWith({
    device: "desktop",
    selection: ["n1"],
    cursor: { x: 42, y: 17 },
  });
  expect(f.set).toHaveBeenCalledTimes(2);
});

it("C-07: member updates preserve join colours and run no editor availability work", async () => {
  phoneLayout(false);
  const f = fixture();
  const notify = vi.fn();
  function Capture() {
    const { editor } = useBoardContext();
    useEffect(() => editor.subscribeAvailability(notify), [editor]);
    return null;
  }
  render(
    <BoardProvider session={f.session} plugins={[]}>
      <Board.Header />
      <Capture />
    </BoardProvider>,
  );
  await act(async () => {
    await Promise.resolve();
  });
  notify.mockClear();
  const alice = {
    actorId: "a",
    name: "Alice",
    value: { device: "desktop", selection: [] },
  } as const;
  const bob = { ...alice, actorId: "b", name: "Bob" };
  act(() => {
    f.emit([alice, bob]);
  });
  const prior = screen.getByRole("button", { name: "Bob" }).style.background;
  expect(prior).not.toBe("");
  act(() => {
    f.emit([bob]);
  });
  expect(screen.getByRole("button", { name: "Bob" }).style.background).toBe(prior);
  expect(screen.queryByRole("button", { name: "Alice" })).toBeNull();
  expect(notify).not.toHaveBeenCalled();
  expect(f.set).toHaveBeenCalledTimes(1);
});

it("C-07: Canvas converts pointer coordinates to world space and clears its cursor on leave", () => {
  phoneLayout(false);
  vi.stubGlobal("PointerEvent", MouseEvent);
  const f = fixture();
  render(
    <BoardProvider session={f.session} plugins={[]}>
      <Board.Canvas />
    </BoardProvider>,
  );
  const canvas = screen.getByRole("region", { name: "Whiteboard" });
  vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue({
    x: 100,
    y: 50,
    left: 100,
    top: 50,
    right: 400,
    bottom: 350,
    width: 300,
    height: 300,
    toJSON: () => ({}),
  });
  fireEvent.pointerMove(canvas, { clientX: 110, clientY: 70 });
  expect(f.set).toHaveBeenLastCalledWith({
    device: "desktop",
    selection: [],
    cursor: { x: 10, y: 20 },
  });
  fireEvent.pointerLeave(canvas);
  expect(f.set).toHaveBeenLastCalledWith({ device: "desktop", selection: [] });
});

it("TASK45-C01: a viewer follows the remote centre and zoom, and pan or Escape stops following", () => {
  phoneLayout(false);
  const f = fixture();
  const session = { ...f.session, role: "viewer" as const };
  const capture = vi.fn<(editor: Editor) => void>();
  function Capture() {
    capture(useBoardContext().editor);
    return null;
  }
  render(
    <BoardProvider session={session} plugins={[]}>
      <Capture />
      <Board.Header />
      <Board.Canvas />
    </BoardProvider>,
  );
  const editor = capture.mock.lastCall?.[0];
  if (!editor) throw new Error("Missing editor");
  act(() => {
    vi.mocked(createStage).mock.lastCall?.[2]?.onViewport?.({ width: 600, height: 300 });
  });
  expect(f.set).toHaveBeenLastCalledWith({
    device: "desktop",
    selection: [],
    view: { center: { x: 300, y: 150 }, zoom: 1 },
  });
  const member = (x: number, zoom: number): Members[number] => ({
    actorId: "y",
    name: "Yuki",
    value: { device: "phone", selection: [], view: { center: { x, y: 30 }, zoom } },
  });
  act(() => {
    f.emit([member(80, 2)]);
  });
  const follow = (): void => {
    fireEvent.click(screen.getByRole("button", { name: "Yuki" }));
    fireEvent.click(screen.getByRole("button", { name: /^Follow$/ }));
  };
  follow();
  expect(editor.view().camera).toEqual({ offsetX: 140, offsetY: 90, zoom: 2 });
  expect(f.set.mock.lastCall?.[0]).toMatchObject({
    following: "y",
    view: { center: { x: 80, y: 30 }, zoom: 2 },
  });
  expect(screen.getByText("Following Yuki")).toBeTruthy();
  act(() => {
    f.emit([member(100, 3)]);
  });
  expect(editor.view().camera).toEqual({ offsetX: 0, offsetY: 60, zoom: 3 });
  act(() => {
    editor.execute("core.view.pan", { dx: 20, dy: 5 }, "touch");
  });
  expect(f.set.mock.lastCall?.[0]?.following).toBeUndefined();
  act(() => {
    f.emit([member(150, 3)]);
  });
  expect(editor.view().camera).toEqual({ offsetX: 20, offsetY: 65, zoom: 3 });
  follow();
  expect(editor.view().camera).toEqual({ offsetX: -150, offsetY: 60, zoom: 3 });
  fireEvent.keyDown(screen.getByRole("region", { name: "Whiteboard" }), { key: "Escape" });
  expect(f.set.mock.lastCall?.[0]?.following).toBeUndefined();
  expect(screen.queryByText("Following Yuki")).toBeNull();
});

it.each([
  ["", "peer-42", "p"],
  [" \t ", "peer-42", "p"],
  ["  Yuki \t ", "Yuki", "Y"],
])(
  "TASK45-01: one display name feeds avatars, canvas tags, and field labels for %j",
  (name, display, initial) => {
    phoneLayout(false);
    const f = fixture();
    function Field() {
      const { editor } = useBoardContext();
      const field = useBoundText(editor, address);
      return <textarea aria-label="Body" ref={field.ref} key={field.key} />;
    }
    render(
      <BoardProvider session={f.session} plugins={[]}>
        <Board.Header />
        <Board.Canvas />
        <Field />
      </BoardProvider>,
    );
    const peer = {
      actorId: "peer-42",
      name,
      value: {
        device: "phone",
        selection: ["n1"],
        cursor: { x: 10, y: 15 },
        text: { at: address, anchor: "remote" },
      },
    } as const;
    act(() => {
      f.emit([peer]);
    });
    const avatar = screen.getByRole<HTMLButtonElement>("button", { name: display });
    expect(avatar.title).toBe(display);
    expect(avatar.textContent).toBe(initial);
    expect(screen.getByText(`${display} · phone`)).toBeTruthy();
    const stage = vi.mocked(createStage).mock.lastCall?.[2];
    expect(stage?.presence?.read()).toMatchObject([{ actorId: "peer-42", name: display }]);
    expect(peer.name).toBe(name);
  },
);

it("TASK45-02: removing a followed Canvas retracts its advertised view with the provider still mounted", () => {
  phoneLayout(false);
  const f = fixture();
  const plugins = [] as const;
  function App({ canvas }: { readonly canvas: boolean }) {
    return (
      <BoardProvider session={f.session} plugins={plugins}>
        <Board.Header />
        {canvas && <Board.Canvas />}
      </BoardProvider>
    );
  }
  const rendered = render(<App canvas />);
  const reportViewport = (): void => {
    act(() => {
      vi.mocked(createStage).mock.lastCall?.[2]?.onViewport?.({ width: 600, height: 300 });
    });
  };
  reportViewport();
  function emitMember(center: { readonly x: number; readonly y: number }): void {
    act(() => {
      f.emit([
        {
          actorId: "y",
          name: "Yuki",
          value: {
            device: "phone",
            selection: [],
            view: { center, zoom: 2 },
          },
        },
      ]);
    });
  }
  emitMember({ x: 80, y: 30 });
  fireEvent.click(screen.getByRole("button", { name: "Yuki" }));
  fireEvent.click(screen.getByRole("button", { name: /^Follow$/ }));
  expect(f.set.mock.lastCall?.[0]).toMatchObject({
    following: "y",
    view: { center: { x: 80, y: 30 }, zoom: 2 },
  });
  rendered.rerender(<App canvas={false} />);
  expect(screen.queryByRole("region", { name: "Whiteboard" })).toBeNull();
  expect(f.set).toHaveBeenLastCalledWith({ device: "desktop", selection: [], following: "y" });
  emitMember({ x: 90, y: 35 });
  expect(f.set).toHaveBeenLastCalledWith({ device: "desktop", selection: [], following: "y" });
  rendered.rerender(<App canvas />);
  reportViewport();
  expect(f.set.mock.lastCall?.[0]).toMatchObject({
    following: "y",
    view: { center: { x: 90, y: 35 }, zoom: 2 },
  });
});

it("hard rule 4: removing one Follow listener twice leaves the other subscribed", () => {
  const f = fixture();
  let presence: ReturnType<typeof useBoardContext>["presence"];
  function Capture() {
    const context = useBoardContext();
    useEffect(() => {
      presence = context.presence;
    }, [context.presence]);
    return null;
  }

  render(
    <BoardProvider session={f.session} plugins={[]}>
      <Capture />
    </BoardProvider>,
  );
  const follow = presence;
  if (!follow) throw new Error("Missing view presence");
  const first = vi.fn();
  const second = vi.fn();
  const stopFirst = follow.subscribeFollow(first);
  const stopSecond = follow.subscribeFollow(second);
  try {
    act(() => {
      follow.viewport({ width: 500, height: 400 });
      f.emit([
        {
          actorId: "alice",
          name: "Alice",
          value: { device: "desktop", selection: [], view: { center: { x: 9, y: 8 }, zoom: 1 } },
        },
      ]);
      follow.follow("alice");
    });
    expect(follow.readFollow()?.actorId).toBe("alice");
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);

    stopFirst();
    stopFirst();
    act(() => {
      follow.stopFollowing();
    });
    expect(follow.readFollow()).toBeUndefined();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(2);
  } finally {
    stopSecond();
  }
});

it("TASK52-13: Follow skips a listener removed during the same dispatch", () => {
  const f = fixture();
  let presence: ReturnType<typeof useBoardContext>["presence"];
  function Capture() {
    const context = useBoardContext();
    useEffect(() => {
      presence = context.presence;
    }, [context.presence]);
    return null;
  }

  render(
    <BoardProvider session={f.session} plugins={[]}>
      <Capture />
    </BoardProvider>,
  );
  const follow = presence;
  if (!follow) throw new Error("Missing view presence");

  const removed = vi.fn();
  const remaining = vi.fn();
  const first = vi.fn(() => {
    stopRemoved();
  });
  const stopFirst = follow.subscribeFollow(first);
  const stopRemoved = follow.subscribeFollow(removed);
  const stopRemaining = follow.subscribeFollow(remaining);
  try {
    act(() => {
      follow.viewport({ width: 500, height: 400 });
      f.emit([
        {
          actorId: "alice",
          name: "Alice",
          value: { device: "desktop", selection: [], view: { center: { x: 9, y: 8 }, zoom: 1 } },
        },
      ]);
      follow.follow("alice");
    });
    expect(follow.readFollow()?.actorId).toBe("alice");
    expect(first).toHaveBeenCalledTimes(1);
    expect(removed).not.toHaveBeenCalled();
    expect(remaining).toHaveBeenCalledTimes(1);

    act(() => {
      follow.stopFollowing();
    });
    expect(first).toHaveBeenCalledTimes(2);
    expect(removed).not.toHaveBeenCalled();
    expect(remaining).toHaveBeenCalledTimes(2);
  } finally {
    stopFirst();
    stopRemoved();
    stopRemaining();
  }
});
