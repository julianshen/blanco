// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { collectRuleSet, createEditor } from "@blanco/editor";
import { sha256Utf8, type Op, type Scene, type SceneNode } from "@blanco/model";
import type { PanelProps, PresentationPlugin, PresentationRegistry } from "@blanco/react";
import { runTransaction } from "@blanco/rules";
import { OrgChartSurface, OrgPositionInspector, createOrgPlugin } from "./index";

type TestSession = Parameters<typeof createEditor>[0];
type TestChange = Parameters<Parameters<TestSession["subscribe"]>[0]>[0];
type TestTextListener = Parameters<ReturnType<TestSession["text"]>["subscribe"]>[0];

afterEach(cleanup);

function makeOrgNodes(): readonly SceneNode[] {
  return [
    {
      id: "dept-exec",
      type: "blanco.org.department",
      v: 1,
      parentId: null,
      order: "a1",
      pose: { x: 0, y: 0, w: 200, h: 80, r: 0 },
      props: {},
      texts: { name: "Product division" },
      assetIds: [],
    },
    {
      id: "dept-eng",
      type: "blanco.org.department",
      v: 1,
      parentId: null,
      order: "a2",
      pose: { x: 0, y: 0, w: 200, h: 80, r: 0 },
      props: {},
      texts: { name: "Engineering" },
      assetIds: [],
    },
    {
      id: "dept-ops",
      type: "blanco.org.department",
      v: 1,
      parentId: null,
      order: "a3",
      pose: { x: 0, y: 0, w: 200, h: 80, r: 0 },
      props: {},
      texts: { name: "Operations" },
      assetIds: [],
    },
    {
      id: "person-1",
      type: "blanco.org.person",
      v: 1,
      parentId: null,
      order: "b1",
      pose: { x: 0, y: 0, w: 180, h: 60, r: 0 },
      props: {},
      texts: { name: "Ada Lovelace", title: "Engineer" },
      assetIds: [],
    },
    {
      id: "pos-gm",
      type: "blanco.org.position",
      v: 1,
      parentId: null,
      order: "c1",
      pose: { x: 0, y: 0, w: 220, h: 96, r: 0 },
      props: { managerId: null, personId: null, departmentId: "dept-exec" },
      texts: { title: "General manager" },
      assetIds: [],
    },
    {
      id: "pos-eng",
      type: "blanco.org.position",
      v: 1,
      parentId: null,
      order: "c2",
      pose: { x: 0, y: 0, w: 220, h: 96, r: 0 },
      props: { managerId: "pos-gm", personId: "person-1", departmentId: "dept-eng" },
      texts: { title: "Engineering director" },
      assetIds: [],
    },
    {
      id: "pos-ops",
      type: "blanco.org.position",
      v: 1,
      parentId: null,
      order: "c3",
      pose: { x: 0, y: 0, w: 220, h: 96, r: 0 },
      props: { managerId: "pos-gm", personId: null, departmentId: "dept-ops" },
      texts: { title: "Operations director" },
      assetIds: [],
    },
    {
      id: "pos-platform",
      type: "blanco.org.position",
      v: 1,
      parentId: null,
      order: "c4",
      pose: { x: 0, y: 0, w: 220, h: 96, r: 0 },
      props: { managerId: "pos-eng", personId: null, departmentId: "dept-eng" },
      texts: { title: "Platform team" },
      assetIds: [],
    },
  ];
}

function openOrgFixture() {
  const plugin = createOrgPlugin();
  const rules = collectRuleSet([plugin]);
  if (!rules.ok) throw new Error(rules.problem.message);
  const ruleSet = rules.value;
  let seq = 1;
  let scene: Scene = {
    format: "blanco",
    version: 1,
    id: "org-1",
    title: "Org",
    nodes: [...makeOrgNodes()],
    edges: [],
    assets: [],
  };
  let currentSnapshot = { seq: 1, epoch: 0, pendingIds: [] as const, scene };
  const localStatus = { kind: "local", durable: true } as const;
  const listeners = new Set<(change: TestChange) => void>();
  const textContent = (nodeId: string, field: string): string =>
    scene.nodes.find((n) => n.id === nodeId)?.texts[field] ?? "";

  const submitted: (readonly Op[])[] = [];
  function apply(
    ops: readonly Op[],
    source: "local" | "remote",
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
          value: {
            seq,
            epoch: 0,
            outcome: "applied" as const,
            skipped: [],
          },
        }),
      },
    };
  }
  const session: TestSession = {
    boardId: "org-1",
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
        subscribe(listener: TestTextListener) {
          let previous = textContent(nodeId, field);
          const callback = ({ source }: TestChange) => {
            const live = textContent(nodeId, field);
            if (live === previous) return;
            previous = live;
            listener(live, source);
          };
          listeners.add(callback);
          return () => {
            listeners.delete(callback);
          };
        },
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
  editor.execute("core.select.set", { ids: ["pos-eng"] }, "host");
  return {
    session,
    editor,
    plugin,
    submitted,
    remote: (ops: readonly Op[]) => apply(ops, "remote"),
  };
}

describe("TASK-34 U-01 org chart UI", () => {
  it("edits writable fields, handles cross-department confirmation, rejects cycles, and keeps collapse local", async () => {
    const { session, editor } = openOrgFixture();
    render(
      <>
        <OrgChartSurface editor={editor} />
        <OrgPositionInspector editor={editor} selection={["pos-eng"]} surface="sidebar" />
      </>,
    );

    // Per-user collapse hides direct reports without changing Scene
    const seqBeforeCollapse = session.snapshot().seq;
    expect(screen.getByRole("button", { name: /Platform team/ })).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Collapse direct reports for Engineering director" }),
    );
    expect(screen.queryByRole("button", { name: /Platform team/ })).toBeNull();
    expect(session.snapshot().seq).toBe(seqBeforeCollapse);
    fireEvent.click(
      screen.getByRole("button", { name: "Expand direct reports for Engineering director" }),
    );
    expect(screen.getByRole("button", { name: /Platform team/ })).toBeTruthy();

    // Edit writable holder field to Vacant (null)
    const holderSelect = screen.getAllByLabelText("Holder")[0] as HTMLSelectElement;
    fireEvent.change(holderSelect, { target: { value: "" } });
    await waitFor(() => {
      const pos = session.snapshot().scene.nodes.find((n) => n.id === "pos-eng");
      expect(pos?.props["personId"]).toBeNull();
    });

    // Non-drag Change manager: cycle is blocked with alert
    fireEvent.click(screen.getAllByRole("button", { name: "Change manager" })[0]!);
    fireEvent.click(screen.getAllByRole("button", { name: /Platform team/ })[1]!);
    expect(screen.getByRole("alert").textContent).toContain("cycle");

    // Cross-department move shows both managers and asks for confirmation
    fireEvent.change(screen.getAllByLabelText("Search manager")[0]!, {
      target: { value: "Operations" },
    });
    fireEvent.click(screen.getAllByRole("button", { name: /Operations director/ })[1]!);
    const confirmGroup = screen.getByRole("group", { name: "Confirm cross-department move" });
    expect(confirmGroup.textContent).toContain("General manager");
    expect(confirmGroup.textContent).toContain("Operations director");
    fireEvent.click(screen.getByRole("button", { name: "Confirm move" }));

    await waitFor(() => {
      const eng = session.snapshot().scene.nodes.find((n) => n.id === "pos-eng");
      const platform = session.snapshot().scene.nodes.find((n) => n.id === "pos-platform");
      expect(eng?.props["managerId"]).toBe("pos-ops");
      expect(platform?.props["managerId"]).toBe("pos-eng");
    });

    editor.dispose();
    await session.close();
  });
});

function getPanel(plugin: PresentationPlugin, node: SceneNode, surface: PanelProps["surface"]) {
  const matches: Parameters<PresentationRegistry["registerPanel"]>[1][] = [];
  const finish = { ok: true as const, value: () => undefined };
  const registration = plugin.present({
    registerView: () => finish,
    registerPanel(_id, panel) {
      if (panel.appliesTo([node])) matches.push(panel);
      return finish;
    },
  });
  if (!registration.ok) throw new Error(registration.problem.message);
  registration.value();
  expect(matches).toHaveLength(1);
  const panel = matches[0];
  if (!panel) throw new Error(`Missing panel for ${node.type}`);
  return panel[surface];
}

it.each(["sidebar", "sheet"] as const)(
  "TASK-59: department %s keeps focused name input and submits one bound text edit",
  async (surface) => {
    const { session, editor, plugin, submitted, remote } = openOrgFixture();
    const node = session.snapshot().scene.nodes.find(({ id }) => id === "dept-eng");
    if (!node) throw new Error("Missing department fixture");
    try {
      const Panel = getPanel(plugin, node, surface);
      render(<Panel editor={editor} selection={[node.id]} surface={surface} />);
      const name = screen.getByRole<HTMLInputElement>("textbox", { name: "Name" });
      expect(name.value).toBe("Engineering");
      name.focus();
      name.setSelectionRange(name.value.length, name.value.length);
      fireEvent.compositionStart(name);
      fireEvent.input(name, { target: { value: "Engineering 部" } });
      act(() => {
        expect(
          remote([{ op: "field.set", target: "node", id: node.id, path: ["color"], value: "blue" }])
            .ok,
        ).toBe(true);
      });
      expect(screen.getByRole("textbox", { name: "Name" })).toBe(name);
      expect(document.activeElement).toBe(name);
      expect(name.value).toBe("Engineering 部");
      expect(submitted).toEqual([]);
      fireEvent.compositionEnd(name, { data: " 部" });
      await waitFor(() => {
        expect(submitted).toEqual([
          [
            {
              op: "text.replaceIf",
              at: { nodeId: node.id, field: "name" },
              expectedHash: sha256Utf8("Engineering"),
              text: "Engineering 部",
            },
          ],
        ]);
      });
      fireEvent.input(name, { target: { value: "" } });
      fireEvent.blur(name);
      await waitFor(() => {
        expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toContain(
          "name must be string",
        );
      });
      expect(session.snapshot().scene.nodes.find(({ id }) => id === node.id)?.texts["name"]).toBe(
        "Engineering 部",
      );
    } finally {
      cleanup();
      editor.dispose();
      await session.close();
    }
  },
);

it.each(["sidebar", "sheet"] as const)(
  "TASK-59: person %s uses independent bound fields and one position command per change",
  async (surface) => {
    const { session, editor, plugin, submitted, remote } = openOrgFixture();
    const node = session.snapshot().scene.nodes.find(({ id }) => id === "person-1");
    if (!node) throw new Error("Missing person fixture");
    try {
      const Panel = getPanel(plugin, node, surface);
      render(<Panel editor={editor} selection={[node.id]} surface={surface} />);
      const name = screen.getByRole<HTMLInputElement>("textbox", { name: "Name" });
      const title = screen.getByRole<HTMLInputElement>("textbox", { name: "Title" });
      expect(name.value).toBe("Ada Lovelace");
      expect(title.value).toBe("Engineer");
      expect(screen.getByRole("button", { name: "Unassign Engineering director" })).toBeTruthy();

      name.focus();
      name.setSelectionRange(name.value.length, name.value.length);
      fireEvent.compositionStart(name);
      fireEvent.input(name, { target: { value: "Ada Lovelace 博士" } });
      act(() => {
        expect(
          remote([
            {
              op: "text.replaceIf",
              at: { nodeId: node.id, field: "title" },
              expectedHash: sha256Utf8("Engineer"),
              text: "Lead engineer",
            },
          ]).ok,
        ).toBe(true);
      });
      expect(title.value).toBe("Lead engineer");
      expect(screen.getByRole("textbox", { name: "Name" })).toBe(name);
      expect(document.activeElement).toBe(name);
      expect(name.value).toBe("Ada Lovelace 博士");
      expect(submitted).toEqual([]);
      fireEvent.compositionEnd(name, { data: " 博士" });
      await waitFor(() => {
        expect(submitted).toHaveLength(1);
      });
      expect(submitted[0]).toEqual([
        {
          op: "text.replaceIf",
          at: { nodeId: node.id, field: "name" },
          expectedHash: sha256Utf8("Ada Lovelace"),
          text: "Ada Lovelace 博士",
        },
      ]);
      title.focus();
      fireEvent.input(title, { target: { value: "Distinguished engineer" } });
      fireEvent.blur(title);
      await waitFor(() => {
        expect(submitted).toHaveLength(2);
      });
      expect(submitted[1]).toEqual([
        {
          op: "text.replaceIf",
          at: { nodeId: node.id, field: "title" },
          expectedHash: sha256Utf8("Lead engineer"),
          text: "Distinguished engineer",
        },
      ]);

      const assign = screen.getByRole("combobox", { name: "Assign position" });
      fireEvent.change(assign, { target: { value: "pos-ops" } });
      expect(submitted).toHaveLength(3);
      expect(submitted[2]).toEqual([
        { op: "field.set", target: "node", id: "pos-ops", path: ["personId"], value: node.id },
      ]);
      expect(screen.getByRole("button", { name: "Unassign Operations director" })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Unassign Engineering director" }));
      expect(submitted).toHaveLength(4);
      expect(submitted[3]).toEqual([
        { op: "field.set", target: "node", id: "pos-eng", path: ["personId"], value: null },
      ]);
      expect(
        session.snapshot().scene.nodes.find(({ id }) => id === "pos-ops")?.props["personId"],
      ).toBe(node.id);

      act(() => {
        expect(remote([{ op: "node.lock", id: "pos-gm", locked: true }]).ok).toBe(true);
      });
      fireEvent.change(assign, { target: { value: "pos-gm" } });
      expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toContain(
        "Locked objects: Position: General manager",
      );
      expect(submitted).toHaveLength(4);
      expect(
        session.snapshot().scene.nodes.find(({ id }) => id === "pos-gm")?.props["personId"],
      ).toBeNull();
    } finally {
      cleanup();
      editor.dispose();
      await session.close();
    }
  },
);

it("TASK-59: departments and people are selectable in the Org diagram", async () => {
  const { editor, session, submitted } = openOrgFixture();
  const view = render(<OrgChartSurface editor={editor} />);
  try {
    fireEvent.click(screen.getByRole("button", { name: "Engineering" }));
    expect(editor.view().selection).toEqual(["dept-eng"]);
    fireEvent.click(screen.getByRole("button", { name: "Ada Lovelace" }));
    expect(editor.view().selection).toEqual(["person-1"]);
    expect(submitted).toEqual([]);
  } finally {
    view.unmount();
    editor.dispose();
    await session.close();
  }
});
