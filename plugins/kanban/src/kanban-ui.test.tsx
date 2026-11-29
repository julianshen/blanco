// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createEditor, type Editor } from "@blanco/editor";
import type { Scene, SceneNode } from "@blanco/model";
import { BoardProvider, useEditor, useFocusTargets } from "@blanco/react";
import {
  createCardFocusRegistry,
  createKanbanPlugin,
  KanbanCardInspector,
  KanbanBoardSurface,
  KanbanFocusProvider,
} from "./index";

const BOARD = "blanco.kanban.board";
const COLUMN = "blanco.kanban.column";
const CARD = "blanco.kanban.card";
const MOVE = "blanco.kanban.move";

function node(
  id: string,
  type: string,
  parentId: string | null,
  overrides: Partial<SceneNode> = {},
): SceneNode {
  return {
    id,
    type,
    parentId,
    order: "a1",
    v: 1,
    pose: { x: 0, y: 0, w: 200, h: 100, r: 0 },
    props: {},
    texts: { title: id },
    assetIds: [],
    ...overrides,
  };
}

function fixture(options: { cardId?: string; wipLimit?: number } = {}) {
  const cardId = options.cardId ?? "card";
  const review = node("review", COLUMN, "board", {
    order: "a2",
    props: { wipLimit: options.wipLimit ?? 0 },
    texts: { title: "In Review" },
  });
  const card = node(cardId, CARD, "todo", {
    props: {
      taskId: options.cardId ?? "TR-46",
      assignee: "Yuki",
      deadline: "2026-12-01",
      tags: ["Web", "QA"],
      checklist: { stable: { text: "Verify map", done: false, order: "a1" } },
    },
    texts: { title: "Walking time", acceptance: "Existing" },
  });
  let scene: Scene = {
    format: "blanco",
    version: 1,
    id: "session",
    title: "Test",
    nodes: [node("board", BOARD, null), node("todo", COLUMN, "board"), review, card],
    edges: [],
    assets: [],
  };
  const listeners = new Set<Parameters<Editor["session"]["subscribe"]>[0]>();
  let value = "Existing";
  const anchors = new Map<string, number>();
  let serial = 0;
  const textListeners = new Set<
    Parameters<ReturnType<Editor["session"]["text"]>["subscribe"]>[0]
  >();
  const submit = vi.fn<Editor["session"]["submit"]>(() => ({
    ok: true,
    value: {
      txnId: "change",
      affected: ["card"],
      local: "persisted",
      settled: Promise.resolve({
        ok: true,
        value: { seq: 1, epoch: 0, outcome: "applied", skipped: [] },
      }),
    },
  }));
  const replace = vi.fn<ReturnType<Editor["session"]["text"]>["replace"]>((a, b, insert) => {
    value = value.slice(0, anchors.get(a)) + insert + value.slice(anchors.get(b));
    for (const listener of textListeners) listener(value, "local");
    return submit([]);
  });
  const unavailable = () =>
    Promise.resolve({
      ok: false as const,
      problem: {
        code: "UNAVAILABLE" as const,
        message: "Unused",
        requestId: "test",
        retryable: false,
      },
    });
  const snapshot = () => ({ scene, epoch: 0, seq: 0, pendingIds: [] });
  const session: Editor["session"] = {
    boardId: "session",
    role: "owner",
    capabilities: [],
    snapshot,
    submit,
    status: () => ({ kind: "local", durable: true }),
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    subscribeStatus: () => () => undefined,
    text(at) {
      return {
        at,
        read: () => ("nodeId" in at && at.field === "acceptance" ? value : "Walking time"),
        replace,
        anchorAt(index) {
          const key = String(++serial);
          anchors.set(key, index);
          return key;
        },
        indexOf: (key) => anchors.get(key) ?? null,
        subscribe(listener) {
          textListeners.add(listener);
          return () => {
            textListeners.delete(listener);
          };
        },
        release: () => undefined,
      };
    },
    assets: {
      read: unavailable,
      stage: unavailable,
      retry: unavailable,
      status: () => "unavailable",
    },
    close: () => Promise.resolve(),
  };
  const editor = createEditor(session, { plugins: [createKanbanPlugin()], newId: () => "unused" });
  return {
    editor,
    submit,
    replace,
    moveCard: (columnId: string) => {
      scene = {
        ...scene,
        nodes: scene.nodes.map((object) =>
          object.id === cardId ? { ...object, parentId: columnId } : object,
        ),
      };
      for (const listener of listeners)
        listener({ source: "local", snapshot: snapshot(), affected: [cardId] });
    },
    moveRemote: () => {
      scene = {
        ...scene,
        nodes: scene.nodes.map((object) =>
          object.id === "card" ? { ...object, parentId: "review" } : object,
        ),
      };
      value = `新${value}`;
      for (const [key, index] of anchors) anchors.set(key, index + 1);
      for (const listener of textListeners) listener(value, "remote");
      for (const listener of listeners)
        listener({ source: "remote", snapshot: snapshot(), affected: ["card"] });
    },
  };
}

const disposals: Editor[] = [];
afterEach(() => {
  cleanup();
  for (const editor of disposals.splice(0)) editor.dispose();
});
function renderInspector() {
  const context = fixture();
  disposals.push(context.editor);
  render(<KanbanCardInspector editor={context.editor} selection={["card"]} surface="sidebar" />);
  return context;
}

it("U-03: inspector exposes card fields and writes the checklist item by stable ID", () => {
  const { submit } = renderInspector();
  expect(screen.getByLabelText<HTMLInputElement>("Title").value).toBe("Walking time");
  expect(screen.getByLabelText<HTMLTextAreaElement>("Acceptance text").value).toBe("Existing");
  expect(screen.getByLabelText<HTMLInputElement>("Assignee").value).toBe("Yuki");
  expect(screen.getByLabelText<HTMLInputElement>("Deadline").value).toBe("2026-12-01");
  expect(screen.getByLabelText<HTMLInputElement>("Tags").value).toBe("Web, QA");
  fireEvent.click(screen.getByRole("checkbox", { name: "Verify map" }));
  expect(submit.mock.calls[0]?.[0]).toEqual([
    {
      op: "field.set",
      target: "node",
      id: "card",
      path: ["checklist", "stable", "done"],
      value: true,
    },
  ]);
});

it("U-03, hard rule 12: Move to sends one command with the chosen column and last position", () => {
  const { submit } = renderInspector();
  fireEvent.click(screen.getByRole("button", { name: "Move to" }));
  const group = screen.getByRole("group", { name: "Move to" });
  fireEvent.change(within(group).getByRole("combobox", { name: "Column" }), {
    target: { value: "review" },
  });
  expect(submit).not.toHaveBeenCalled();
  fireEvent.click(within(group).getByRole("button", { name: "Last" }));
  expect(submit).toHaveBeenCalledOnce();
  expect(submit.mock.calls[0]?.[0]).toEqual([
    {
      op: "domain.run",
      command: MOVE,
      input: { cardId: "card", columnId: "review", position: { at: "last" } },
    },
  ]);
});

it("U-03, hard rule 7: a remote move keeps the IME input and selection intact until confirmation", () => {
  const { replace, moveRemote } = renderInspector();
  const field = screen.getByLabelText<HTMLTextAreaElement>("Acceptance text");
  field.setSelectionRange(8, 8);
  fireEvent.compositionStart(field);
  fireEvent.input(field, { target: { value: "Existing卡" }, isComposing: true });
  field.setSelectionRange(8, 9);
  act(moveRemote);
  expect(screen.getByLabelText("Acceptance text")).toBe(field);
  expect(field.value).toBe("Existing卡");
  expect([field.selectionStart, field.selectionEnd]).toEqual([8, 9]);
  expect(replace).not.toHaveBeenCalled();
  fireEvent.keyDown(field, { key: "Enter", isComposing: true });
  fireEvent.compositionEnd(field, { data: "卡" });
  expect(replace).toHaveBeenCalledOnce();
  expect(field.value).toBe("新Existing卡");
});

it("U-03: the rendered column count updates from the scene and names the WIP violation", () => {
  const { editor, moveRemote } = fixture();
  disposals.push(editor);
  render(<KanbanBoardSurface editor={editor} boardId="board" />);
  const review = screen.getByRole("region", { name: "In Review" });
  expect(within(review).getByText("0 / 0")).toBeTruthy();
  act(moveRemote);
  expect(within(review).getByText("1 / 0")).toBeTruthy();
  expect(within(review).getByText("WIP limit exceeded")).toBeTruthy();
  expect(within(review).getByRole("button", { name: "TR-46 Walking time" })).toBeTruthy();
});

it("U-03, hard rule 7: a late composition input cannot replace a newer remote prefix", () => {
  vi.useFakeTimers();
  try {
    const { replace, moveRemote } = renderInspector();
    const field = screen.getByLabelText<HTMLTextAreaElement>("Acceptance text");
    field.setSelectionRange(8, 8);
    fireEvent.compositionStart(field);
    fireEvent.input(field, { target: { value: "Existingka" }, inputType: "insertCompositionText" });
    act(moveRemote);
    fireEvent.compositionEnd(field, { data: "卡" });
    fireEvent.input(field, { target: { value: "Existingka" }, inputType: "insertCompositionText" });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(replace).toHaveBeenCalledOnce();
    expect(field.value).toBe("新Existing卡");
  } finally {
    vi.useRealTimers();
  }
});

it("RV38-04, RV38-05: Move to focuses moved card in the initiating editor only, handles quoted IDs, and keeps phone sheet focus on trigger", async () => {
  const f1 = fixture({ wipLimit: 2 });
  const f2 = fixture({ wipLimit: 2 });
  disposals.push(f1.editor, f2.editor);
  render(
    <>
      <KanbanFocusProvider>
        <KanbanBoardSurface editor={f1.editor} boardId="board" />
      </KanbanFocusProvider>
      <KanbanFocusProvider>
        <KanbanBoardSurface editor={f2.editor} boardId="board" />
        <KanbanCardInspector editor={f2.editor} selection={["card"]} surface="sidebar" />
      </KanbanFocusProvider>
    </>,
  );
  const secondReview = screen.getAllByRole("region", { name: "In Review" })[1]!;
  const trigger = screen.getByRole("button", { name: "Move to" });
  fireEvent.click(trigger);
  fireEvent.change(screen.getByLabelText("Column"), { target: { value: "review" } });
  fireEvent.click(screen.getByRole("button", { name: "Last" }));
  f2.moveCard("review");
  await new Promise((r) => setTimeout(r, 30));
  const secondMoved = within(secondReview).getByRole("button", { name: "TR-46 Walking time" });
  expect(document.activeElement).toBe(secondMoved);

  // Phone sheet keeps focus on Move to trigger
  const f3 = fixture({ wipLimit: 2 });
  disposals.push(f3.editor);
  const { rerender } = render(
    <KanbanFocusProvider>
      <KanbanBoardSurface editor={f3.editor} boardId="board" />
      <KanbanCardInspector editor={f3.editor} selection={["card"]} surface="sheet" />
    </KanbanFocusProvider>,
  );
  const sheetTriggers = screen.getAllByRole("button", { name: "Move to" });
  const sheetTrigger = sheetTriggers[sheetTriggers.length - 1]!;
  fireEvent.click(sheetTrigger);
  const colSelects = screen.getAllByLabelText("Column");
  fireEvent.change(colSelects[colSelects.length - 1]!, { target: { value: "review" } });
  const lastBtns = screen.getAllByRole("button", { name: "Last" });
  fireEvent.click(lastBtns[lastBtns.length - 1]!);
  f3.moveCard("review");
  await new Promise((r) => setTimeout(r, 30));
  expect(document.activeElement).toBe(sheetTrigger);

  // Quoted card ID does not throw and focuses moved card
  const quotedId = 'TR-"46';
  const fq = fixture({ cardId: quotedId, wipLimit: 2 });
  disposals.push(fq.editor);
  rerender(
    <KanbanFocusProvider>
      <KanbanBoardSurface editor={fq.editor} boardId="board" />
      <KanbanCardInspector editor={fq.editor} selection={[quotedId]} surface="sidebar" />
    </KanbanFocusProvider>,
  );
  const qTrigger = screen.getAllByRole("button", { name: "Move to" }).at(-1)!;
  fireEvent.click(qTrigger);
  fireEvent.change(screen.getAllByLabelText("Column").at(-1)!, { target: { value: "review" } });
  fireEvent.click(screen.getAllByRole("button", { name: "Last" }).at(-1)!);
  fq.moveCard("review");
  await new Promise((r) => setTimeout(r, 30));
  const qCard = screen.getAllByRole("button", { name: `${quotedId} Walking time` }).at(-1)!;
  expect(document.activeElement).toBe(qCard);
});

it("RV38-06: deferred focus restoration does not steal focus if the user Shift+Tabs away before it runs", async () => {
  const f = fixture({ wipLimit: 2 });
  disposals.push(f.editor);
  render(
    <KanbanFocusProvider>
      <KanbanBoardSurface editor={f.editor} boardId="board" />
      <KanbanCardInspector editor={f.editor} selection={["card"]} surface="sidebar" />
    </KanbanFocusProvider>,
  );
  const trigger = screen.getByRole("button", { name: "Move to" });
  fireEvent.click(trigger);
  fireEvent.change(screen.getByLabelText("Column"), { target: { value: "review" } });
  fireEvent.click(screen.getByRole("button", { name: "Last" }));

  // Simulate Shift+Tab before the deferred focus callback runs
  const checkbox = screen.getByRole("checkbox");
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Tab", shiftKey: true });
  checkbox.focus();
  expect(document.activeElement).toBe(checkbox);

  f.moveCard("review");
  await new Promise((r) => setTimeout(r, 30));
  expect(document.activeElement).toBe(checkbox);
});

it("hard rule 3: two surfaces on one page cannot reach each other's buttons", async () => {
  const f = fixture({ wipLimit: 2 });
  disposals.push(f.editor);
  render(
    <>
      <KanbanFocusProvider>
        <KanbanBoardSurface editor={f.editor} boardId="other-board" />
        <KanbanCardInspector editor={f.editor} selection={["card"]} surface="sidebar" />
      </KanbanFocusProvider>
      <KanbanFocusProvider>
        <KanbanBoardSurface editor={f.editor} boardId="board" />
      </KanbanFocusProvider>
    </>,
  );
  const trigger = screen.getByRole("button", { name: "Move to" });
  fireEvent.click(trigger);
  fireEvent.change(screen.getByLabelText("Column"), { target: { value: "review" } });
  fireEvent.click(screen.getByRole("button", { name: "Last" }));
  f.moveCard("review");
  await new Promise((r) => setTimeout(r, 30));
  // Surface 2 has the moved card button, but Inspector 1 is scoped to Surface 1 and cannot reach it
  const secondSurfaceCard = screen.getByRole("button", { name: "TR-46 Walking time" });
  expect(document.activeElement).not.toBe(secondSurfaceCard);
  expect(document.activeElement).toBe(trigger);
});

function focusHarness(f: ReturnType<typeof fixture>) {
  const capture = vi.fn<(editor: Editor, port: ReturnType<typeof useFocusTargets>) => void>();
  function Capture() {
    capture(useEditor(), useFocusTargets());
    return null;
  }
  const view = render(
    <BoardProvider session={f.editor.session} plugins={[]}>
      <Capture />
    </BoardProvider>,
  );
  const [editor, port] = capture.mock.lastCall ?? [];
  if (!editor || !port) throw new Error("No BoardProvider");
  return { ...view, editor, port };
}

it("RV38-07: stale cleanup cannot remove a newer registration for the same callback", () => {
  const f = fixture();
  disposals.push(f.editor);
  const { editor, port } = focusHarness(f);
  const target = vi.fn(() => true);
  const removeFirst = port.register(editor, target);
  removeFirst();
  const removeSecond = port.register(editor, target);
  removeFirst();
  expect(port.focus(editor, "card")).toBe(true);
  expect(target).toHaveBeenCalledOnce();
  removeSecond();
  removeSecond();
  expect(port.focus(editor, "card")).toBe(false);
});

it("RV38-07: registering the same callback twice yields two independent cleanups", () => {
  const f = fixture();
  disposals.push(f.editor);
  const { editor, port } = focusHarness(f);
  const target = vi.fn(() => true);
  const removeFirst = port.register(editor, target);
  const removeSecond = port.register(editor, target);
  removeFirst();
  expect(port.focus(editor, "card")).toBe(true);
  removeSecond();
  expect(port.focus(editor, "card")).toBe(false);
});

it("RV38-08: retained ports from an unmounted provider cannot dispatch or register again", () => {
  const f = fixture();
  disposals.push(f.editor);
  const { editor, port, unmount } = focusHarness(f);
  const old = vi.fn(() => true);
  const later = vi.fn(() => true);
  const cleanupOld = port.register(editor, old);
  unmount();
  expect(port.focus(editor, "card")).toBe(false);
  const cleanupLater = port.register(editor, later);
  expect(port.focus(editor, "card")).toBe(false);
  expect(old).not.toHaveBeenCalled();
  expect(later).not.toHaveBeenCalled();
  cleanupOld();
  cleanupLater();
  cleanupLater();
});

it("RV38-09: card ref cleanup removes a connected button and preserves replacements", () => {
  const registry = createCardFocusRegistry();
  const first = document.createElement("button");
  const replacement = document.createElement("button");
  document.body.append(first, replacement);
  try {
    const cleanupFirst = registry.register("card", first);
    cleanupFirst();
    expect(first.isConnected).toBe(true);
    expect(registry.focus("card")).toBe(false);

    const cleanupOld = registry.register("card", first);
    const cleanupReplacement = registry.register("card", replacement);
    cleanupOld();
    cleanupOld();
    expect(registry.focus("card")).toBe(true);
    expect(document.activeElement).toBe(replacement);
    cleanupReplacement();
    expect(registry.focus("card")).toBe(false);
  } finally {
    first.remove();
    replacement.remove();
  }
});

it("RV38-10: a foreign editor's DOM surface cannot register into the enclosing board", () => {
  const ambient = fixture();
  const foreign = fixture();
  disposals.push(ambient.editor, foreign.editor);
  const capture = vi.fn<(editor: Editor, port: ReturnType<typeof useFocusTargets>) => void>();
  function Capture() {
    capture(useEditor(), useFocusTargets());
    return null;
  }
  render(
    <BoardProvider session={ambient.editor.session} plugins={[]}>
      <Capture />
      <KanbanBoardSurface editor={foreign.editor} boardId="board" />
    </BoardProvider>,
  );
  expect(screen.getByRole("button", { name: "TR-46 Walking time" })).toBeTruthy();
  const [editor, port] = capture.mock.lastCall ?? [];
  if (!editor || !port) throw new Error("No BoardProvider");
  expect(port.focus(editor, "card")).toBe(false);
  expect(port.focus(foreign.editor, "card")).toBe(false);

  const ambientTarget = vi.fn(() => true);
  const foreignTarget = vi.fn(() => true);
  const cleanupAmbient = port.register(editor, ambientTarget);
  const cleanupForeign = port.register(foreign.editor, foreignTarget);
  expect(port.focus(foreign.editor, "card")).toBe(false);
  expect(ambientTarget).not.toHaveBeenCalled();
  expect(port.focus(editor, "card")).toBe(true);
  expect(foreignTarget).not.toHaveBeenCalled();
  cleanupAmbient();
  cleanupForeign();
});

it("RV38-09: unmounting a surface releases its card refs from a registry that stays live", () => {
  const f = fixture();
  disposals.push(f.editor);
  const registry = createCardFocusRegistry();
  const view = render(
    <KanbanBoardSurface editor={f.editor} boardId="board" focusRegistry={registry} />,
  );
  const card = screen.getByRole("button", { name: "TR-46 Walking time" });
  expect(registry.focus("card")).toBe(true);
  view.unmount();

  // Reattach the original element outside the view to distinguish removal from a connectivity check.
  document.body.append(card);
  try {
    expect(registry.focus("card")).toBe(false);
  } finally {
    card.remove();
  }
});

it("RV38-10: an embedded editor can still restore focus through its own KanbanFocusProvider", () => {
  const ambient = fixture();
  const embedded = fixture({ wipLimit: 2 });
  disposals.push(ambient.editor, embedded.editor);
  render(
    <BoardProvider session={ambient.editor.session} plugins={[]}>
      <KanbanFocusProvider>
        <KanbanBoardSurface editor={embedded.editor} boardId="board" />
        <KanbanCardInspector editor={embedded.editor} selection={["card"]} surface="sidebar" />
      </KanbanFocusProvider>
    </BoardProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Move to" }));
  fireEvent.change(screen.getByLabelText("Column"), { target: { value: "review" } });
  fireEvent.click(screen.getByRole("button", { name: "Last" }));
  act(() => {
    embedded.moveCard("review");
  });
  const moved = within(screen.getByRole("region", { name: "In Review" })).getByRole("button", {
    name: "TR-46 Walking time",
  });
  expect(document.activeElement).toBe(moved);
});
