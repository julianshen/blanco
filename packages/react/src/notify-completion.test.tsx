// @vitest-environment jsdom
import { motion } from "@blanco/theme";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Draft, DraftPort, Receipt, Session } from "@blanco/session";
import type { Op, Result, Scene } from "@blanco/model";
import { afterEach, expect, it, vi } from "vitest";
import { BoardProvider, useBoardContext } from "./board-provider";
import { useNotify } from "./notify";
import { SelectionBar } from "./selection-bar";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";

afterEach(cleanup);

function applyOps(scene: Scene, ops: readonly Op[]): Scene {
  let nodes = [...scene.nodes];
  for (const op of ops) {
    if (op.op === "node.add") nodes = [...nodes.filter((node) => node.id !== op.node.id), op.node];
    else if (op.op === "node.remove") nodes = nodes.filter((node) => node.id !== op.id);
  }
  return { ...scene, nodes };
}

function historySession(
  initial: Scene,
  options: { readonly undoable?: boolean; readonly settle?: "ok" | "fail" } = {},
): {
  readonly session: Session;
  readonly submitted: { readonly ops: readonly Op[] }[];
  readonly scene: () => Scene;
} {
  const fake = createFakeSession({ scene: initial });
  let scene = initial;
  let target: string | null = null;
  let before: Scene | null = null;
  const settle = options.settle ?? "ok";
  const session: Session = {
    ...fake.session,
    snapshot: () => ({ ...fake.session.snapshot(), scene }),
    history: {
      undoTarget: () => target,
      redoTarget: () => null,
      subscribe: () => () => undefined,
    },
    submit(ops, settings): Result<Receipt> {
      const result = fake.session.submit(ops, settings);
      if (!result.ok) return result;
      if (ops.some(({ op }) => op === "history.undo")) {
        if (before) scene = before;
        target = null;
        fake.emitScene(scene);
      } else {
        before = scene;
        scene = applyOps(scene, ops);
        target = options.undoable === false ? null : result.value.txnId;
        fake.emitScene(scene);
      }
      if (settle === "fail")
        return {
          ok: true,
          value: {
            ...result.value,
            settled: Promise.resolve({
              ok: false,
              problem: {
                code: "QUOTA",
                message: "Write exceeded storage quota",
                requestId: "notify-test",
                retryable: false,
              },
            }),
          },
        };
      return result;
    },
  };
  return { session, submitted: fake.submitted, scene: () => scene };
}

function Harness({ ids }: { readonly ids: readonly string[] }) {
  const context = useBoardContext();
  return (
    <div data-blanco-board="">
      <div data-blanco-stage="" tabIndex={0} />
      <button
        type="button"
        onClick={() => {
          context.editor.execute("core.select.set", { ids: [...ids] }, "host");
        }}
      >
        select
      </button>
      <SelectionBar />
    </div>
  );
}

function openDuplicate(): void {
  fireEvent.click(screen.getByText("select"));
  fireEvent.click(screen.getByRole("button", { name: "Selection actions" }));
}

it("R-28, G-12: Duplicate announces once with Undo, and Undo reverts it", async () => {
  const node = makeNode("sticky", { type: "core.sticky" });
  const fake = historySession(makeScene([node]));
  render(
    <BoardProvider session={fake.session} plugins={[]}>
      <Harness ids={["sticky"]} />
    </BoardProvider>,
  );
  openDuplicate();
  fireEvent.click(await screen.findByRole("menuitem", { name: "Duplicate" }));
  const status = await screen.findByRole("status");
  expect(status.textContent).toBe("Duplicated 1 object");
  expect(screen.getAllByRole("status")).toHaveLength(1);
  expect(fake.scene().nodes).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  await act(async () => {
    await Promise.resolve();
  });
  expect(fake.scene().nodes.map(({ id }) => id)).toEqual(["sticky"]);
  expect(screen.queryByText("Duplicated 1 object")).toBeNull();
});

it("R-28, G-12, K-09: an action history cannot reverse shows no Undo", async () => {
  const node = makeNode("sticky", { type: "core.sticky" });
  const fake = historySession(makeScene([node]), { undoable: false });
  render(
    <BoardProvider session={fake.session} plugins={[]}>
      <Harness ids={["sticky"]} />
    </BoardProvider>,
  );
  openDuplicate();
  fireEvent.click(await screen.findByRole("menuitem", { name: "Duplicate" }));
  expect(await screen.findByText("Duplicated 1 object")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
});

function draft(): Draft {
  return {
    id: "draft-1",
    txnId: "draft-1",
    epoch: 1,
    isolatedAt: 1,
    description: "Edit title",
    problem: {
      code: "QUOTA",
      message: "Write exceeded storage quota",
      requestId: "quota",
      retryable: false,
    },
    ops: [{ op: "node.remove", id: "sticky" }],
    affected: ["sticky"],
    texts: [],
  };
}

it("R-28, G-12, hard rule 8: a save failure keeps its banner and never becomes a toast", async () => {
  const node = makeNode("sticky", { type: "core.sticky", texts: { body: "Recover me" } });
  const fake = historySession(makeScene([node]), { settle: "fail" });
  const port: DraftPort = {
    list: () => [draft()],
    subscribe: () => () => undefined,
    discard: () => undefined,
  };
  render(
    <BoardProvider session={{ ...fake.session, drafts: port }} plugins={[]}>
      <Harness ids={["sticky"]} />
    </BoardProvider>,
  );
  expect(screen.getByRole("alert").textContent).toContain("Write exceeded storage quota");
  openDuplicate();
  fireEvent.click(await screen.findByRole("menuitem", { name: "Duplicate" }));
  await act(async () => {
    await Promise.resolve();
  });
  expect(screen.queryByText("Duplicated 1 object")).toBeNull();
  expect(screen.getByRole("alert").textContent).toContain("Write exceeded storage quota");
});

function FocusHarness() {
  const notify = useNotify();
  return (
    <>
      <input aria-label="Working field" />
      <button
        type="button"
        onClick={() => {
          notify("Moved to Feedback");
        }}
      >
        notify
      </button>
    </>
  );
}

it("R-28, G-12, Q-04: a notice never steals focus and Escape dismisses it", async () => {
  render(
    <BoardProvider session={createFakeSession({ scene: makeScene([]) }).session} plugins={[]}>
      <FocusHarness />
    </BoardProvider>,
  );
  const field = screen.getByLabelText("Working field");
  field.focus();
  act(() => {
    screen.getByRole("button", { name: "notify" }).click();
  });
  expect(document.activeElement).toBe(field);
  expect(await screen.findByText("Moved to Feedback")).toBeTruthy();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByText("Moved to Feedback")).toBeNull();
});

it("TASK-189: the host can change one assertive alert in place and clear it", () => {
  const session = createFakeSession({ scene: makeScene([]) }).session;
  const plugins = [] as const;
  const board = (notice?: string | null) => (
    <BoardProvider
      session={session}
      plugins={plugins}
      {...(notice === undefined ? {} : { assertiveNotice: notice })}
    >
      <FocusHarness />
    </BoardProvider>
  );
  const view = render(board());
  expect(document.querySelector(".blanco-notification-lane")).toBeNull();
  for (const clear of ["", null, undefined]) {
    view.rerender(board("Saving"));
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("Saving");
    view.rerender(board("Finish editing"));
    expect(screen.getByRole("alert")).toBe(alert);
    expect(alert.textContent).toBe("Finish editing");
    view.rerender(board(clear));
    expect(screen.queryByRole("alert")).toBeNull();
  }
});

it("TASK-189: two newer toasts, Escape and the expiry timer leave the reserved alert", () => {
  vi.useFakeTimers();
  try {
    render(
      <BoardProvider
        session={createFakeSession({ scene: makeScene([]) }).session}
        plugins={[]}
        assertiveNotice="Saving"
      >
        <FocusHarness />
      </BoardProvider>,
    );
    const alert = screen.getByRole("alert");
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole("button", { name: "notify" }));
    expect(screen.getAllByText("Moved to Feedback")).toHaveLength(2);
    expect(screen.getByRole("alert")).toBe(alert);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getAllByText("Moved to Feedback")).toHaveLength(1);
    expect(screen.getByRole("alert")).toBe(alert);
    act(() => {
      vi.advanceTimersByTime(motion.toastHold);
    });
    expect(screen.queryByText("Moved to Feedback")).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByRole("alert")).toBe(alert);
  } finally {
    vi.useRealTimers();
  }
});
