// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { collectRuleSet, createEditor } from "@blanco/editor";
import type { Op, Scene, SceneNode } from "@blanco/model";
import { runTransaction } from "@blanco/rules";
import { OrgChartSurface, OrgPositionInspector, createOrgPlugin } from "./index";

type TestSession = Parameters<typeof createEditor>[0];
type TestChange = Parameters<Parameters<TestSession["subscribe"]>[0]>[0];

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
      texts: { name: "Ada Lovelace" },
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

  const session: TestSession = {
    boardId: "org-1",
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
            value: {
              seq,
              epoch: 0,
              outcome: "applied" as const,
              skipped: [],
            },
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
  editor.execute("core.select.set", { ids: ["pos-eng"] }, "host");
  return { session, editor, plugin };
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
