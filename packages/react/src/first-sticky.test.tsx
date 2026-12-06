// @vitest-environment jsdom
import type * as KonvaApi from "@blanco/konva";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Op, Result, Scene } from "@blanco/model";
import type { Receipt, Session } from "@blanco/session";
import { afterEach, expect, it, vi } from "vitest";
import { Board } from "./board";
import { BoardProvider } from "./board-provider";
import { useEditor } from "./hooks";
import { createFakeSession, makeScene } from "./test-fake-session";

vi.mock("@blanco/konva", async (original) => ({
  ...(await original<typeof KonvaApi>()),
  createStage: () => ({ dispose: () => undefined }),
}));

afterEach(cleanup);

function applyOps(scene: Scene, ops: readonly Op[]): Scene {
  let nodes = [...scene.nodes];
  for (const op of ops) {
    if (op.op === "node.add") nodes = [...nodes.filter((node) => node.id !== op.node.id), op.node];
    else if (op.op === "node.remove") nodes = nodes.filter((node) => node.id !== op.id);
  }
  return { ...scene, nodes };
}

function sceneSession(initial: Scene): {
  readonly session: Session;
  readonly scene: () => Scene;
  readonly submitted: { readonly ops: readonly Op[] }[];
} {
  const fake = createFakeSession({ scene: initial });
  let scene = initial;
  const session: Session = {
    ...fake.session,
    snapshot: () => ({ ...fake.session.snapshot(), scene }),
    submit(ops, settings): Result<Receipt> {
      const result = fake.session.submit(ops, settings);
      if (!result.ok) return result;
      scene = applyOps(scene, ops);
      fake.emitScene(scene);
      return result;
    },
  };
  return { session, scene: () => scene, submitted: fake.submitted };
}

let editor: ReturnType<typeof useEditor> | undefined;
function Capture() {
  editor = useEditor();
  return null;
}

function mount(session: Session, choose = vi.fn()) {
  render(
    <BoardProvider session={session} plugins={[]}>
      <Board.Canvas />
      <Board.Empty onChooseExample={choose} />
      <Capture />
    </BoardProvider>,
  );
  return choose;
}

it("R-28, G-34, product p4: the empty board keeps both choices and adds a first sticky", () => {
  const fake = sceneSession(makeScene([]));
  mount(fake.session);
  expect(screen.getByRole("button", { name: "Add object" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Add a sticky" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Choose example" })).toBeTruthy();
});

it("R-28, G-34, E-03: Add a sticky places a note in view with typing focus and clears the prompt", async () => {
  const fake = sceneSession(makeScene([]));
  mount(fake.session);
  fireEvent.click(screen.getByRole("button", { name: "Add a sticky" }));
  expect(fake.submitted.at(-1)?.ops.map(({ op }) => op)).toEqual(["node.add"]);
  const note = fake.scene().nodes[0];
  expect(note?.type).toBe("core.sticky");
  const input = await screen.findByLabelText("Edit text");
  await waitFor(() => {
    expect(document.activeElement).toBe(input);
  });
  expect(screen.queryByRole("button", { name: "Add a sticky" })).toBeNull();
});

it("R-28, G-34, K-05: Escape outside composition selects the note", async () => {
  const fake = sceneSession(makeScene([]));
  mount(fake.session);
  fireEvent.click(screen.getByRole("button", { name: "Add a sticky" }));
  const input = await screen.findByLabelText("Edit text");
  const id = fake.scene().nodes[0]?.id;
  fireEvent.keyDown(input, { key: "Escape" });
  await waitFor(() => {
    expect(screen.queryByLabelText("Edit text")).toBeNull();
  });
  expect(document.activeElement).toBe(document.querySelector("[data-blanco-stage]"));
  expect(editor?.view().selection).toEqual([id]);
});

it("R-28, G-34, hard rule 7: IME composition keeps Escape until composition ends", async () => {
  const fake = sceneSession(makeScene([]));
  mount(fake.session);
  fireEvent.click(screen.getByRole("button", { name: "Add a sticky" }));
  const input = await screen.findByLabelText("Edit text");
  fireEvent.compositionStart(input);
  fireEvent.keyDown(input, { key: "Escape" });
  expect(screen.getByLabelText("Edit text")).toBeTruthy();
  fireEvent.compositionEnd(input);
  fireEvent.keyDown(input, { key: "Escape" });
  await waitFor(() => {
    expect(screen.queryByLabelText("Edit text")).toBeNull();
  });
});

it("R-28, G-34: Choose example stays a host action on the empty board", () => {
  const fake = sceneSession(makeScene([]));
  const choose = mount(fake.session);
  fireEvent.click(screen.getByRole("button", { name: "Choose example" }));
  expect(choose).toHaveBeenCalledTimes(1);
});
