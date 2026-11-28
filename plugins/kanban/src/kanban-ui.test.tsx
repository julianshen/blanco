// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createEditor, type Editor } from "@blanco/editor";
import type { Scene, SceneNode } from "@blanco/model";
import { createKanbanPlugin, KanbanCardInspector, KanbanBoardSurface } from "./index";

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

function fixture() {
  const review = node("review", COLUMN, "board", {
    order: "a2",
    props: { wipLimit: 0 },
    texts: { title: "In Review" },
  });
  const card = node("card", CARD, "todo", {
    props: {
      taskId: "TR-46",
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
