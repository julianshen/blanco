// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { collectRuleSet, createEditor } from "@blanco/editor";
import { compareOrder, type Op, type Scene, type SceneNode } from "@blanco/model";
import { runTransaction } from "@blanco/rules";
import { SequenceInspector, createSequencePlugin } from "./index";
import { layoutSequence } from "./timeline";

afterEach(cleanup);

type TestSession = Parameters<typeof createEditor>[0];
type TestChange = Parameters<Parameters<TestSession["subscribe"]>[0]>[0];

function makeNodes(): readonly SceneNode[] {
  return [
    {
      id: "p-app",
      type: "blanco.sequence.participant",
      v: 1,
      parentId: null,
      order: "a1",
      pose: { x: 40, y: 20, w: 120, h: 48, r: 0 },
      props: {},
      texts: { name: "App" },
      assetIds: [],
    },
    {
      id: "p-api",
      type: "blanco.sequence.participant",
      v: 1,
      parentId: null,
      order: "a2",
      pose: { x: 240, y: 20, w: 120, h: 48, r: 0 },
      props: {},
      texts: { name: "API" },
      assetIds: [],
    },
    {
      id: "frag-alt",
      type: "blanco.sequence.fragment",
      v: 1,
      parentId: null,
      order: "b2",
      pose: { x: 20, y: 140, w: 360, h: 140, r: 0 },
      props: { kind: "alt", branches: { b1: { label: "new favorite" } } },
      texts: { title: "alt" },
      assetIds: [],
    },
    {
      id: "ev-call",
      type: "blanco.sequence.event",
      v: 1,
      parentId: null,
      order: "b1",
      pose: { x: 100, y: 90, w: 200, h: 28, r: 0 },
      props: {
        kind: "sync",
        fromParticipantId: "p-app",
        toParticipantId: "p-api",
        callEventId: null,
        branchId: null,
      },
      texts: { label: "POST /favorites" },
      assetIds: [],
    },
    {
      id: "ev-201",
      type: "blanco.sequence.event",
      v: 1,
      parentId: "frag-alt",
      order: "b1",
      pose: { x: 100, y: 190, w: 200, h: 28, r: 0 },
      props: {
        kind: "return",
        fromParticipantId: "p-api",
        toParticipantId: "p-app",
        callEventId: "ev-call",
        branchId: "b1",
      },
      texts: { label: "201 Created" },
      assetIds: [],
    },
  ];
}

function openSequenceFixture(nodes = makeNodes()) {
  const plugin = createSequencePlugin();
  const rules = collectRuleSet([plugin]);
  if (!rules.ok) throw new Error(rules.problem.message);
  let seq = 1;
  let scene: Scene = {
    format: "blanco",
    version: 1,
    id: "seq-1",
    title: "Saved Routes",
    nodes,
    edges: [],
    assets: [],
  };
  let currentSnapshot = { seq: 1, epoch: 0, pendingIds: [] as const, scene };
  const localStatus = { kind: "local", durable: true } as const;
  const listeners = new Set<(change: TestChange) => void>();
  const textContent = (nodeId: string, field: string): string =>
    scene.nodes.find((n) => n.id === nodeId)?.texts[field] ?? "";

  const session: TestSession = {
    boardId: "seq-1",
    role: "owner",
    capabilities: [],
    snapshot: () => currentSnapshot,
    status: () => localStatus,
    submit(ops: readonly Op[]) {
      const outcome = runTransaction(rules.value, {
        context: { actorId: "u1", role: "owner", scene, now: 100, readPrivate: () => null },
        ops,
        env: { requestId: "t" },
      });
      if (!outcome.ok) return outcome;
      seq += 1;
      scene = outcome.value.applied.scene;
      currentSnapshot = { seq, epoch: 0, pendingIds: [] as const, scene };
      const change: TestChange = {
        source: "local",
        affected: outcome.value.applied.affected,
        snapshot: currentSnapshot,
      };
      for (const listener of listeners) listener(change);
      return {
        ok: true as const,
        value: {
          txnId: `tx-${String(seq)}`,
          affected: outcome.value.applied.affected,
          local: "persisted" as const,
          settled: Promise.resolve({
            ok: true as const,
            value: { seq, epoch: 0, outcome: "applied" as const, skipped: [] },
          }),
        },
      };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    subscribeStatus: () => () => undefined,
    text({ nodeId, field }: { readonly nodeId: string; readonly field: string }) {
      return {
        at: { nodeId, field },
        read: () => textContent(nodeId, field),
        anchorAt: (index: number) => String(index),
        indexOf: (anchor: string) => Number(anchor),
        replace(from: string, to: string, insert: string) {
          const cur = textContent(nodeId, field);
          const next = `${cur.slice(0, Number(from))}${insert}${cur.slice(Number(to))}`;
          return session.submit([
            { op: "field.set", target: "node", id: nodeId, path: ["texts", field], value: next },
          ]);
        },
        subscribe: () => () => undefined,
        release: () => undefined,
      };
    },
    assets: {
      stage: () => Promise.reject(new Error("unused")),
      status: () => "unavailable",
      retry: () => Promise.reject(new Error("unused")),
      read: () => Promise.reject(new Error("unused")),
    },
    close: () => Promise.resolve(),
  };

  const editor = createEditor(session, { plugins: [plugin], newId: () => "id" });
  return { session, editor };
}

describe("TASK-34 U-06 UML sequence diagram UI", () => {
  it("registers PaintPort painters, edits call details, shows branch-exit impact, and rejects return before call", async () => {
    const { session, editor } = openSequenceFixture();
    expect(editor.painter("blanco.sequence.participant")).toBeTypeOf("function");
    expect(editor.painter("blanco.sequence.event")).toBeTypeOf("function");
    expect(editor.painter("blanco.sequence.fragment")).toBeTypeOf("function");

    const { rerender } = render(
      <SequenceInspector editor={editor} selection={["ev-201"]} surface="sheet" />,
    );

    // Linked return cannot precede its call
    fireEvent.click(screen.getByRole("button", { name: "Move up" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm move" }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("before its call");
    });

    // Moving an event out of a fragment branch shows impact confirmation first
    fireEvent.change(screen.getByLabelText("Fragment"), { target: { value: "" } });
    const confirmGroup = screen.getByRole("group", { name: "Confirm branch impact" });
    expect(confirmGroup.textContent).toContain("201 Created");
    fireEvent.click(screen.getByRole("button", { name: "Confirm move" }));
    await waitFor(() => {
      const ev = session.snapshot().scene.nodes.find((n) => n.id === "ev-201");
      expect(ev?.parentId).toBeNull();
    });

    // Keyed Call input switches cleanly when selection changes
    rerender(<SequenceInspector editor={editor} selection={["ev-call"]} surface="sidebar" />);
    expect(screen.getByLabelText<HTMLInputElement>("Call").value).toBe("POST /favorites");

    // Add an event from the event list
    fireEvent.click(screen.getByRole("button", { name: "Add event" }));
    await waitFor(() => {
      expect(
        session.snapshot().scene.nodes.filter((n) => n.type === "blanco.sequence.event"),
      ).toHaveLength(3);
    });

    editor.dispose();
    await session.close();
  });
});

describe("Sequence display geometry", () => {
  it("RV34-SEQ-06: the PaintPort path begins at the source and its arrowhead lands on the target", () => {
    const { session, editor } = openSequenceFixture();
    const scene = session.snapshot().scene;
    const pathFor = (layout: Scene, id: string) => {
      const node = layout.nodes.find((record) => record.id === id);
      if (!node) throw new Error(`Missing event ${id}`);
      const path = editor
        .painter(node.type)?.(node, "full")
        .find((item) => item.kind === "path");
      if (!path) throw new Error(`Missing arrow ${id}`);
      return path;
    };

    expect(pathFor(layoutSequence(scene), "ev-call")).toMatchObject({
      arrow: "end",
      points: [0, 22, 200, 22],
    });
    expect(pathFor(layoutSequence(scene), "ev-201")).toMatchObject({
      arrow: "end",
      points: [200, 22, 0, 22],
      dash: [6, 4],
    });

    const moved = {
      ...scene,
      nodes: scene.nodes.map((node) =>
        node.id === "p-api" ? { ...node, pose: { ...node.pose, x: -160 } } : node,
      ),
    };
    const display = layoutSequence(moved);
    expect(pathFor(display, "ev-call")).toMatchObject({
      arrow: "end",
      points: [200, 22, 0, 22],
    });
    expect(display.nodes.find((node) => node.id === "ev-call")?.pose.x).toBe(-100);
    expect(display.nodes.find((node) => node.id === "ev-call")?.props).toMatchObject({
      fromParticipantId: "p-app",
      toParticipantId: "p-api",
    });
    expect(scene.nodes.find((node) => node.id === "ev-call")?.pose).toEqual({
      x: 100,
      y: 90,
      w: 200,
      h: 28,
      r: 0,
    });
    editor.dispose();
  });
});

it.each(["sheet", "sidebar"] as const)(
  "TASK52-02: %s moves a lifeline left and back in one write per action",
  async (surface) => {
    const { session, editor } = openSequenceFixture();
    const snapshot = () => session.snapshot();
    const initial = snapshot();
    const node = (id: string) => snapshot().scene.nodes.find((candidate) => candidate.id === id);
    const x = (id: string) => node(id)?.pose.x;
    render(<SequenceInspector editor={editor} selection={["p-api"]} surface={surface} />);

    const left = screen.getByRole<HTMLButtonElement>("button", { name: "Move left" });
    const right = screen.getByRole<HTMLButtonElement>("button", { name: "Move right" });
    expect(right.disabled).toBe(true);
    expect(screen.getByText("Already the rightmost lifeline")).toBeTruthy();
    fireEvent.click(right);
    expect(snapshot().seq).toBe(initial.seq);

    fireEvent.click(left);
    expect(snapshot().seq).toBe(initial.seq + 1);
    expect([x("p-api"), x("p-app")]).toEqual([40, 240]);
    expect(node("ev-call")).toEqual(initial.scene.nodes.find((n) => n.id === "ev-call"));
    expect(left.disabled).toBe(true);
    expect(screen.getByText("Already the leftmost lifeline")).toBeTruthy();

    fireEvent.click(right);
    expect(snapshot().seq).toBe(initial.seq + 2);
    expect(snapshot().scene).toEqual(initial.scene);
    editor.dispose();
    await session.close();
  },
);

it("TASK52-02: crossing a neighbour snaps the drag to the same two lifeline slots", async () => {
  const { session, editor } = openSequenceFixture();
  const before = session.snapshot();
  editor.execute("core.tool.set", { tool: "blanco.sequence.timeline" }, "host");
  function pointer(x: number, buttons: number) {
    return {
      world: { x, y: 44 },
      pointerType: "mouse" as const,
      buttons,
      modifiers: { shift: false, alt: false, meta: false },
      targets: ["p-api"],
    };
  }
  editor.pointer("down", pointer(300, 1));
  editor.pointer("move", pointer(90, 1));
  expect(session.snapshot()).toEqual(before);
  expect(editor.preview()?.nodes.map(({ id, pose }) => [id, pose.x])).toEqual([
    ["p-api", 40],
    ["p-app", 240],
  ]);
  editor.pointer("up", pointer(90, 0));
  expect(editor.preview()).toBeNull();
  expect(session.snapshot().seq).toBe(before.seq + 1);
  const participants = session.snapshot().scene.nodes.filter((n) => n.id.startsWith("p-"));
  expect(participants.map(({ id, pose }) => [id, pose.x])).toEqual([
    ["p-app", 240],
    ["p-api", 40],
  ]);
  expect(session.snapshot().scene.nodes.filter((n) => n.id.startsWith("ev-"))).toEqual(
    before.scene.nodes.filter((n) => n.id.startsWith("ev-")),
  );
  editor.dispose();
  await session.close();
});

it("TASK52-02: tied lifelines reorder by stable ID without changing their X slots", async () => {
  const nodes = makeNodes().map((node) =>
    node.id === "p-api" ? { ...node, order: "a1", pose: { ...node.pose, x: 40 } } : node,
  );
  const { session, editor } = openSequenceFixture(nodes);
  render(<SequenceInspector editor={editor} selection={["p-app"]} surface="sheet" />);
  const left = screen.getByRole<HTMLButtonElement>("button", { name: "Move left" });
  expect(left.disabled).toBe(false);
  fireEvent.click(left);
  const participants = session
    .snapshot()
    .scene.nodes.filter((n) => n.id.startsWith("p-"))
    .sort(compareOrder);
  expect(participants.map(({ id, pose }) => [id, pose.x])).toEqual([
    ["p-app", 40],
    ["p-api", 40],
  ]);
  expect(left.disabled).toBe(true);
  editor.dispose();
  await session.close();
});

it("TASK52-02: a locked neighbour disables movement before submit", async () => {
  const nodes = makeNodes().map((node) => (node.id === "p-app" ? { ...node, locked: true } : node));
  const { session, editor } = openSequenceFixture(nodes);
  const before = session.snapshot();
  render(<SequenceInspector editor={editor} selection={["p-api"]} surface="sheet" />);
  const left = screen.getByRole<HTMLButtonElement>("button", { name: "Move left" });
  expect(left.disabled).toBe(true);
  expect(screen.getByText("A lifeline in the move is locked")).toBeTruthy();
  fireEvent.click(left);
  expect(session.snapshot()).toEqual(before);
  editor.dispose();
  await session.close();
});
