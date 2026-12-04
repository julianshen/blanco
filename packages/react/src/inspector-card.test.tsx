// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Plugin, ShapeDefinition } from "@blanco/editor";
import type { SceneNode } from "@blanco/model";
import { Board } from "./board";
import { BoardProvider } from "./board-provider";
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

function renderInspector(node: SceneNode, plugins: readonly Plugin[] = []) {
  const fake = createFakeSession({ scene: makeScene([node]), role: "editor" });
  const submitSpy = vi.spyOn(fake.session, "submit");
  render(
    <BoardProvider session={fake.session} plugins={plugins}>
      <SelectOnMount id={node.id} />
      <Board.Inspector />
    </BoardProvider>,
  );
  return { fake, submitSpy };
}

const cardShape: ShapeDefinition = {
  type: "blanco.kanban.card",
  v: 1,
  defaults: () => ({
    pose: { x: 0, y: 0, w: 216, h: 64, r: 0 },
    props: { taskId: "" },
    texts: { title: "Card" },
  }),
  validate: () => [],
  migrateOne: (node) => ({ ok: true, value: node }),
  geometry: {
    bounds: (node) => node.pose,
    hitTest: () => false,
    ports: () => [],
  },
  accessibleName: (node) => `Kanban card: ${node.texts["title"] ?? ""}`,
  displayId: (node) => {
    const taskId = node.props["taskId"];
    return typeof taskId === "string" && taskId.trim() !== "" ? taskId.trim() : undefined;
  },
  fieldAccess: () => "writable",
};

const cardPlugin: Plugin = {
  manifest: {
    id: "blanco.kanban",
    version: "1.0.0",
    sdkMajor: 1,
    shapeTypes: [cardShape.type],
    commands: [],
    requires: [],
    optional: [],
  },
  activate: (registry) => registry.registerShape(cardShape),
};

it("R-27, product p7: the inspector is absent with no selection and closes on its icon", () => {
  const node = makeNode("r1", { type: "core.rect" });
  render(
    <BoardProvider session={createFakeSession({ scene: makeScene([node]) }).session} plugins={[]}>
      <SelectOnMount id="r1" />
      <Board.Inspector />
    </BoardProvider>,
  );
  expect(screen.queryByRole("complementary", { name: "Inspector" })).toBeNull();
  fireEvent.click(screen.getByText("select"));
  fireEvent.click(screen.getByRole("button", { name: "Details" }));
  const inspector = screen.getByRole("complementary", { name: "Inspector" });
  expect(inspector).toBeTruthy();
  expect(inspector.textContent).toContain("Rectangle");
  expect(inspector.textContent).not.toContain("r1");
  fireEvent.click(screen.getByRole("button", { name: "Close inspector" }));
  expect(screen.queryByRole("complementary", { name: "Inspector" })).toBeNull();
});

it("R-27, product p7: a display id prefixes the object name and internal ids stay hidden", () => {
  const internal = "fe3461c2-3c0d-4a63-9f1e-1b2c3d4e5f60";
  const card = makeNode(internal, {
    type: "blanco.kanban.card",
    props: { taskId: "TR-46" },
    texts: { title: "Walking time" },
  });
  renderInspector(card, [cardPlugin]);
  fireEvent.click(screen.getByText("select"));
  const inspector = screen.getByRole("complementary", { name: "Inspector" });
  expect(inspector.textContent).toContain("TR-46 · Walking time");
  expect(inspector.textContent).not.toContain(internal);
});

it("R-27, product p7: a sticky without a display id shows only its name", () => {
  const internal = "0f9e8d7c-6b5a-4938-8271-60504f3e2d1c";
  const sticky = makeNode(internal, {
    type: "core.sticky",
    texts: { body: "Walk to station" },
  });
  renderInspector(sticky);
  fireEvent.click(screen.getByText("select"));
  fireEvent.click(screen.getByRole("button", { name: "Details" }));
  const inspector = screen.getByRole("complementary", { name: "Inspector" });
  expect(inspector.textContent).toContain("Walk to station");
  expect(inspector.textContent).not.toContain(internal);
});

it("R-27, product p7: Position and size is collapsed and opens with Enter and Space", () => {
  const node = makeNode("r1", {
    type: "core.rect",
    pose: { x: 10, y: 20, w: 100, h: 50, r: 0 },
  });
  const { submitSpy } = renderInspector(node);
  fireEvent.click(screen.getByText("select"));
  fireEvent.click(screen.getByRole("button", { name: "Details" }));
  const toggle = screen.getByRole("button", { name: "Position and size" });
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(toggle.querySelector("svg.lucide-chevron-right")?.getAttribute("aria-hidden")).toBe(
    "true",
  );
  expect(screen.queryByLabelText("X")).toBeNull();

  fireEvent.keyDown(toggle, { key: "Enter" });
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(toggle.querySelector("svg.lucide-chevron-down")).not.toBeNull();
  const x = screen.getByLabelText<HTMLInputElement>("X");
  expect(x.value).toBe("10");

  fireEvent.keyDown(toggle, { key: " " });
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByLabelText("X")).toBeNull();

  fireEvent.keyDown(toggle, { key: " " });
  fireEvent.change(screen.getByLabelText("X"), { target: { value: "42" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  expect(submitSpy).toHaveBeenCalledTimes(1);
  expect(submitSpy.mock.calls[0]?.[0]).toEqual([
    {
      op: "node.place",
      id: "r1",
      parentId: null,
      order: "h",
      pose: { x: 42, y: 20, w: 100, h: 50, r: 0 },
    },
  ]);
});

it("hard rule 7: an inspector composition survives a remote update", () => {
  const node = makeNode("s1", { type: "core.sticky", texts: { body: "hello" } });
  const { fake } = renderInspector(node);
  fireEvent.click(screen.getByText("select"));
  fireEvent.click(screen.getByRole("button", { name: "Details" }));
  const input = screen.getByLabelText<HTMLTextAreaElement>("body");
  input.focus();
  fireEvent.compositionStart(input);
  fireEvent.input(input, { target: { value: "走路" } });
  act(() => {
    fake.emitScene(makeScene([{ ...node, texts: { body: "remote" } }]), {
      source: "remote",
      affected: [node.id],
    });
  });
  expect(screen.getByLabelText("body")).toBe(input);
  expect(input.value).toBe("走路");
});
