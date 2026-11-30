// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { collectRuleSet, createEditor } from "@blanco/editor";
import { sha256Utf8, type Op, type Scene, type SceneEdge, type SceneNode } from "@blanco/model";
import type { PanelProps, PresentationPlugin, PresentationRegistry } from "@blanco/react";
import { runTransaction } from "@blanco/rules";
import { FlowChartSurface, FlowStepInspector, createFlowPlugin } from "./index";

afterEach(cleanup);

type TestSession = Parameters<typeof createEditor>[0];
type TestChange = Parameters<Parameters<TestSession["subscribe"]>[0]>[0];

function makeNodes(): readonly SceneNode[] {
  return [
    {
      id: "lane-author",
      type: "blanco.flow.lane",
      v: 1,
      parentId: null,
      order: "a1",
      pose: { x: 0, y: 0, w: 800, h: 160, r: 0 },
      props: { responsibleRole: "Author" },
      texts: { title: "Author" },
      assetIds: [],
    },
    {
      id: "lane-reviewer",
      type: "blanco.flow.lane",
      v: 1,
      parentId: null,
      order: "a2",
      pose: { x: 0, y: 180, w: 800, h: 160, r: 0 },
      props: { responsibleRole: "Reviewer" },
      texts: { title: "Reviewer" },
      assetIds: [],
    },
    {
      id: "step-revise",
      type: "blanco.flow.activity",
      v: 1,
      parentId: null,
      order: "b1",
      pose: { x: 40, y: 40, w: 160, h: 72, r: 0 },
      props: { laneId: "lane-author", responsibleRole: "Author" },
      texts: { label: "Revise content" },
      assetIds: [],
    },
    {
      id: "step-approved",
      type: "blanco.flow.decision",
      v: 1,
      parentId: null,
      order: "b2",
      pose: { x: 260, y: 220, w: 160, h: 72, r: 0 },
      props: { laneId: "lane-reviewer", responsibleRole: "Reviewer" },
      texts: { label: "Approved?" },
      assetIds: [],
    },
    {
      id: "step-publish",
      type: "blanco.flow.end",
      v: 1,
      parentId: null,
      order: "b3",
      pose: { x: 500, y: 220, w: 160, h: 72, r: 0 },
      props: { laneId: "lane-reviewer", responsibleRole: "Reviewer" },
      texts: { label: "Publish" },
      assetIds: [],
    },
  ];
}

function makeEdges(): readonly SceneEdge[] {
  return [
    {
      id: "edge-no",
      type: "blanco.flow.edge",
      v: 1,
      order: "a1",
      a: { kind: "bound", target: "step-approved", portId: "out", fallback: { x: 0, y: 0 } },
      b: { kind: "bound", target: "step-revise", portId: "in", fallback: { x: 0, y: 0 } },
      props: {},
      texts: { condition: "No" },
    },
    {
      id: "edge-yes",
      type: "blanco.flow.edge",
      v: 1,
      order: "a2",
      a: { kind: "bound", target: "step-approved", portId: "out", fallback: { x: 0, y: 0 } },
      b: { kind: "bound", target: "step-publish", portId: "in", fallback: { x: 0, y: 0 } },
      props: {},
      texts: { condition: "Yes" },
    },
  ];
}

function openFlowFixture() {
  const plugin = createFlowPlugin();
  const rules = collectRuleSet([plugin]);
  if (!rules.ok) throw new Error(rules.problem.message);
  let seq = 1;
  let scene: Scene = {
    format: "blanco",
    version: 1,
    id: "flow-1",
    title: "Flow",
    nodes: [...makeNodes()],
    edges: [...makeEdges()],
    assets: [],
  };
  let currentSnapshot = { seq: 1, epoch: 0, pendingIds: [] as const, scene };
  const localStatus = { kind: "local", durable: true } as const;
  const listeners = new Set<(change: TestChange) => void>();
  const textContent = (nodeId: string, field: string): string =>
    scene.nodes.find((n) => n.id === nodeId)?.texts[field] ?? "";

  const ruleSet = rules.value;
  const submitted: (readonly Op[])[] = [];
  function apply(
    ops: readonly Op[],
    source: TestChange["source"],
  ): ReturnType<TestSession["submit"]> {
    const outcome = runTransaction(ruleSet, {
      context: { actorId: "u1", role: "owner", scene, now: 100, readPrivate: () => null },
      ops,
      env: { requestId: "t" },
    });
    if (!outcome.ok) return outcome;
    seq += 1;
    scene = outcome.value.applied.scene;
    currentSnapshot = { seq, epoch: 0, pendingIds: [] as const, scene };
    const change: TestChange = {
      source,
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
  }
  const session: TestSession = {
    boardId: "flow-1",
    role: "owner",
    capabilities: [],
    snapshot: () => currentSnapshot,
    status: () => localStatus,
    submit(ops) {
      submitted.push(ops);
      return apply(ops, "local");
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
            {
              op: "text.replaceIf",
              at: { nodeId, field },
              expectedHash: sha256Utf8(cur),
              text: next,
            },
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
  return {
    session,
    editor,
    plugin,
    submitted,
    remote: (ops: readonly Op[]) => apply(ops, "remote"),
  };
}

describe("TASK-34 U-05 swimlane flowchart UI", () => {
  it("TASK-58: an output button's name starts with its visible port label", async () => {
    const { session, editor } = openFlowFixture();
    const view = render(<FlowChartSurface editor={editor} />);
    try {
      const output = screen.getByRole("button", { name: "Out, connect from Revise content" });
      expect(output.textContent).toBe("out →");
    } finally {
      view.unmount();
      editor.dispose();
      await session.close();
    }
  });

  it("moves steps across lanes updating responsibleRole, splits edges with insertStep, flags missing labels, and keys inputs across selection changes", async () => {
    const { session, editor } = openFlowFixture();
    const { rerender } = render(
      <>
        <FlowChartSurface editor={editor} />
        <FlowStepInspector editor={editor} selection={["step-approved"]} surface="sheet" />
      </>,
    );

    // Move Approved? to Author lane -> updates laneId and responsibleRole
    fireEvent.change(screen.getByLabelText("Lane"), { target: { value: "lane-author" } });
    await waitFor(() => {
      const node = session.snapshot().scene.nodes.find((n) => n.id === "step-approved");
      expect(node?.props["laneId"]).toBe("lane-author");
      expect(node?.props["responsibleRole"]).toBe("Author");
    });

    // Insert step on Yes branch -> splits edge-yes atomically keeping Yes on source side
    fireEvent.click(screen.getByRole("button", { name: "Insert step on Yes" }));
    await waitFor(() => {
      expect(session.snapshot().scene.edges).toHaveLength(3);
    });
    const sourceEdge = session.snapshot().scene.edges.find((e) => e.id === "edge-yes");
    expect(sourceEdge?.texts["condition"]).toBe("Yes");

    // Connect an unlabeled branch on decision -> surfaces missing label warning
    fireEvent.click(screen.getByRole("button", { name: "Connect branch" }));
    fireEvent.click(screen.getByRole("button", { name: "Add branch" }));
    await waitFor(() => {
      expect(screen.getByRole("status", { name: "Flow warnings" }).textContent).toContain(
        "Decision branch label is missing",
      );
    });

    // Keyed StepTextInput: switching selection to step-revise resets input to Revise content
    rerender(
      <>
        <FlowChartSurface editor={editor} />
        <FlowStepInspector editor={editor} selection={["step-revise"]} surface="sheet" />
      </>,
    );
    expect(screen.getByLabelText<HTMLInputElement>("Step").value).toBe("Revise content");

    editor.dispose();
    await session.close();
  });
});

function getPanel(plugin: PresentationPlugin, node: SceneNode, surface: PanelProps["surface"]) {
  const panels: Parameters<PresentationRegistry["registerPanel"]>[1][] = [];
  const registration = plugin.present({
    registerView: () => ({ ok: true, value: () => undefined }),
    registerPanel(_id, panel) {
      if (panel.appliesTo([node])) panels.push(panel);
      return { ok: true, value: () => undefined };
    },
  });
  if (!registration.ok) throw new Error(registration.problem.message);
  registration.value();
  expect(panels).toHaveLength(1);
  const Panel = panels[0]?.[surface];
  if (!Panel) throw new Error("Missing registered panel");
  return Panel;
}

it.each(["sidebar", "sheet"] as const)(
  "TASK-62: lane %s preserves title composition and shows the role read-only",
  async (surface) => {
    const { session, editor, plugin, submitted, remote } = openFlowFixture();
    const lane = session.snapshot().scene.nodes.find(({ id }) => id === "lane-author")!;
    try {
      const Panel = getPanel(plugin, lane, surface);
      render(<Panel editor={editor} selection={[lane.id]} surface={surface} />);
      const title = screen.getByRole<HTMLInputElement>("textbox", { name: "Title" });
      expect(title.value).toBe("Author");
      expect(screen.getByText("Responsible role")).toBeTruthy();
      expect(screen.getByText("Author")).toBeTruthy();
      expect(screen.getAllByRole("textbox")).toEqual([title]);
      expect(screen.getByText("Revise content")).toBeTruthy();
      title.focus();
      title.setSelectionRange(6, 6);
      fireEvent.compositionStart(title);
      fireEvent.input(title, { target: { value: "Author 部" } });
      act(() => {
        expect(
          remote([
            {
              op: "node.place",
              id: lane.id,
              parentId: null,
              order: lane.order,
              pose: { ...lane.pose, x: 80 },
            },
          ]).ok,
        ).toBe(true);
      });
      expect(screen.getByRole("textbox", { name: "Title" })).toBe(title);
      expect(document.activeElement).toBe(title);
      expect(title.value).toBe("Author 部");
      expect(submitted).toEqual([]);
      fireEvent.compositionEnd(title, { data: " 部" });
      expect(submitted).toEqual([
        [
          {
            op: "text.replaceIf",
            at: { nodeId: lane.id, field: "title" },
            expectedHash: sha256Utf8("Author"),
            text: "Author 部",
          },
        ],
      ]);
      fireEvent.input(title, { target: { value: "" } });
      fireEvent.blur(title);
      await waitFor(() => {
        expect(screen.getByRole("alert").textContent).toContain("title must be string");
      });
      expect(session.snapshot().scene.nodes.find(({ id }) => id === lane.id)?.texts["title"]).toBe(
        "Author 部",
      );
    } finally {
      cleanup();
      editor.dispose();
      await session.close();
    }
  },
);

it("TASK-62: selecting a lane heading changes selection without a transaction", async () => {
  const { editor, session, submitted } = openFlowFixture();
  try {
    render(<FlowChartSurface editor={editor} />);
    fireEvent.click(screen.getByRole("button", { name: "Author" }));
    expect(editor.view().selection).toEqual(["lane-author"]);
    expect(submitted).toEqual([]);
  } finally {
    cleanup();
    editor.dispose();
    await session.close();
  }
});
