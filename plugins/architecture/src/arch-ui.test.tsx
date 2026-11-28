// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { collectRuleSet, createEditor } from "@blanco/editor";
import type { Op, Scene, SceneEdge, SceneNode } from "@blanco/model";
import { runTransaction } from "@blanco/rules";
import {
  ArchitectureBoardSurface,
  ArchitectureNodeInspector,
  createArchitecturePlugin,
} from "./index";

afterEach(cleanup);

type TestSession = Parameters<typeof createEditor>[0];
type TestChange = Parameters<Parameters<TestSession["subscribe"]>[0]>[0];

function makeNodes(): readonly SceneNode[] {
  return [
    {
      id: "b-app",
      type: "blanco.architecture.boundary",
      v: 1,
      parentId: null,
      order: "a1",
      pose: { x: 0, y: 0, w: 420, h: 280, r: 0 },
      props: { icon: "boundary" },
      texts: { name: "Application services" },
      assetIds: [],
    },
    {
      id: "b-img",
      type: "blanco.architecture.boundary",
      v: 1,
      parentId: null,
      order: "a2",
      pose: { x: 460, y: 0, w: 420, h: 280, r: 0 },
      props: { icon: "boundary" },
      texts: { name: "Image processing" },
      assetIds: [],
    },
    {
      id: "svc-api",
      type: "blanco.architecture.service",
      v: 1,
      parentId: "b-app",
      order: "b1",
      pose: { x: 20, y: 40, w: 200, h: 96, r: 0 },
      props: { icon: "service" },
      texts: { name: "Upload API" },
      assetIds: [],
    },
    {
      id: "q-job",
      type: "blanco.architecture.queue",
      v: 1,
      parentId: "b-img",
      order: "b2",
      pose: { x: 20, y: 40, w: 180, h: 72, r: 0 },
      props: { icon: "queue" },
      texts: { name: "Job queue" },
      assetIds: [],
    },
    {
      id: "wrk-img",
      type: "blanco.architecture.worker",
      v: 1,
      parentId: "b-img",
      order: "b3",
      pose: { x: 220, y: 40, w: 180, h: 88, r: 0 },
      props: { icon: "worker" },
      texts: { name: "Image Worker" },
      assetIds: [],
    },
    {
      id: "db-obj",
      type: "blanco.architecture.database",
      v: 1,
      parentId: null,
      order: "b4",
      pose: { x: 460, y: 320, w: 160, h: 96, r: 0 },
      props: { icon: "database" },
      texts: { name: "Object store" },
      assetIds: [],
    },
  ];
}

function makeEdges(): readonly SceneEdge[] {
  return [
    {
      id: "e-q-wrk",
      type: "blanco.architecture.link",
      v: 1,
      order: "a1",
      a: { kind: "bound", target: "q-job", portId: "out", fallback: { x: 180, y: 36 } },
      b: { kind: "bound", target: "wrk-img", portId: "in", fallback: { x: 0, y: 44 } },
      props: { event: "image.ready" },
      texts: {},
    },
  ];
}

function openArchFixture() {
  const plugin = createArchitecturePlugin();
  const rules = collectRuleSet([plugin]);
  if (!rules.ok) throw new Error(rules.problem.message);
  let seq = 1;
  let scene: Scene = {
    format: "blanco",
    version: 1,
    id: "arch-1",
    title: "Architecture",
    nodes: [...makeNodes()],
    edges: [...makeEdges()],
    assets: [],
  };
  let currentSnapshot = { seq: 1, epoch: 0, pendingIds: [] as const, scene };
  const localStatus = { kind: "local", durable: true } as const;
  const listeners = new Set<(change: TestChange) => void>();
  const textContent = (nodeId: string, field: string): string =>
    scene.nodes.find((n) => n.id === nodeId)?.texts[field] ?? "";

  const session: TestSession = {
    boardId: "arch-1",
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

describe("TASK-34 U-04 architecture diagram UI", () => {
  it("preserves links on boundary move and icon change, connects endpoints without drag, and lists dependencies on delete", async () => {
    const { session, editor } = openArchFixture();
    render(
      <>
        <ArchitectureBoardSurface editor={editor} />
        <ArchitectureNodeInspector editor={editor} selection={["wrk-img"]} surface="sheet" />
      </>,
    );

    // Move Image Worker to Application services boundary -> e-q-wrk link survives
    fireEvent.change(screen.getByLabelText("Boundary"), { target: { value: "b-app" } });
    await waitFor(() => {
      const worker = session.snapshot().scene.nodes.find((n) => n.id === "wrk-img");
      expect(worker?.parentId).toBe("b-app");
    });
    expect(session.snapshot().scene.edges).toHaveLength(1);

    // Changing icon preserves ID and link
    fireEvent.change(screen.getByLabelText("Icon"), { target: { value: "service" } });
    await waitFor(() => {
      const worker = session.snapshot().scene.nodes.find((n) => n.id === "wrk-img");
      expect(worker?.props["icon"]).toBe("service");
    });

    // Non-drag Connect endpoints: Image Worker -> Object store
    fireEvent.click(screen.getByRole("button", { name: "Connect endpoints" }));
    fireEvent.change(screen.getByLabelText("Target component"), { target: { value: "db-obj" } });
    fireEvent.change(screen.getByLabelText("Event"), { target: { value: "Processed image" } });
    fireEvent.click(screen.getByRole("button", { name: "Create link" }));
    await waitFor(() => {
      expect(session.snapshot().scene.edges).toHaveLength(2);
    });

    // Delete component lists affected dependencies and supports leaving unbound
    fireEvent.click(screen.getByRole("button", { name: "Delete component" }));
    const depsGroup = screen.getByRole("group", { name: "Affected dependencies" });
    expect(depsGroup.textContent).toContain("Affected dependencies (2)");
    const selects = depsGroup.querySelectorAll("select");
    fireEvent.change(selects[0]!, { target: { value: "free-endpoint" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));
    expect(screen.queryByRole("alert")?.textContent ?? "").toBe("");
    await waitFor(() => {
      expect(session.snapshot().scene.nodes.find((n) => n.id === "wrk-img")).toBeUndefined();
    });
    const remaining = session.snapshot().scene.edges.find((e) => e.id === "e-q-wrk");
    expect(remaining?.b.kind).toBe("point");

    editor.dispose();
    await session.close();
  });
});
