// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { collectRuleSet, createEditor } from "@blanco/editor";
import type { Op, Scene, SceneNode } from "@blanco/model";
import { runTransaction } from "@blanco/rules";
import type { PresentationPlugin } from "@blanco/react";
import { createFabCanvasSession, fabCanvasView } from "./canvas-view";
import { usePlacement } from "./use-placement";
import { FabInspector, createFabPlugin } from "./index";

afterEach(cleanup);

type TestSession = Parameters<typeof createEditor>[0];
type TestChange = Parameters<Parameters<TestSession["subscribe"]>[0]>[0];

function makeNodes(): readonly SceneNode[] {
  return [
    {
      id: "plan-a",
      type: "blanco.fab.plan",
      v: 1,
      parentId: null,
      order: "a1",
      pose: { x: 0, y: 0, w: 900, h: 600, r: 0 },
      props: { unit: "mm", scale: 1, planVersion: "1", sourcePlanId: null },
      texts: { name: "Plan A" },
      assetIds: [],
    },
    {
      id: "eq-l07-a",
      type: "blanco.fab.equipment",
      v: 1,
      parentId: null,
      order: "a2",
      pose: { x: 400, y: 120, w: 120, h: 70, r: 0 },
      props: { planId: "plan-a", unit: "mm", clearance: 60, sourceId: null },
      texts: { name: "EQ-L07" },
      assetIds: [],
    },
    {
      id: "plan-b",
      type: "blanco.fab.plan",
      v: 1,
      parentId: null,
      order: "b1",
      pose: { x: 0, y: 0, w: 900, h: 600, r: 0 },
      props: { unit: "mm", scale: 1, planVersion: "2", sourcePlanId: "plan-a" },
      texts: { name: "Plan B" },
      assetIds: [],
    },
    {
      id: "eq-l07-b",
      type: "blanco.fab.equipment",
      v: 1,
      parentId: null,
      order: "b2",
      pose: { x: 400, y: 120, w: 120, h: 70, r: 0 },
      props: { planId: "plan-b", unit: "mm", clearance: 60, sourceId: "eq-l07-a" },
      texts: { name: "EQ-L07" },
      assetIds: [],
    },
    {
      id: "route-b",
      type: "blanco.fab.path",
      v: 1,
      parentId: null,
      order: "b3",
      pose: { x: 380, y: 230, w: 220, h: 40, r: 0 },
      props: { planId: "plan-b", unit: "mm", sourceId: null },
      texts: { name: "Main Wafer Route" },
      assetIds: [],
    },
  ];
}

function openFabFixture(canvas = false) {
  const plugin = createFabPlugin({ defaultClearanceMm: 0 });
  const rules = collectRuleSet([plugin]);
  if (!rules.ok) throw new Error("Rule collection failed");
  let seq = 1;
  let scene: Scene = {
    format: "blanco",
    version: 1,
    id: "fab-scene-1",
    title: "Fab Layout Alternatives",
    nodes: [...makeNodes()],
    edges: [],
    assets: [],
  };
  let currentSnapshot = { seq: 1, epoch: 0, pendingIds: [] as const, scene };
  const listeners = new Set<(change: TestChange) => void>();

  const textContent = (nodeId: string, field: string) =>
    scene.nodes.find((n) => n.id === nodeId)?.texts[field] ?? "";

  const session: TestSession = {
    boardId: "fab-1",
    role: "editor",
    capabilities: ["assets"],
    status: () => ({ kind: "local", durable: false, tabOnly: true }),
    snapshot: () => currentSnapshot,
    submit(ops: readonly Op[]) {
      const outcome = runTransaction(rules.value, {
        context: { actorId: "tester", role: "editor", scene, now: 100, readPrivate: () => null },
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
      discardStaged: vi.fn(),
      stage: (_file, name) => Promise.resolve({ ok: true, value: { assetId: `asset-${name}` } }),
      status: () => "ready",
      retry: (assetId) => Promise.resolve({ ok: true, value: { assetId } }),
      read: () => Promise.reject(new Error("unused")),
    },
    close: () => Promise.resolve(),
  };

  const boardSession = canvas ? createFabCanvasSession(session) : session;
  const editor = createEditor(boardSession, { plugins: [plugin], newId: () => "new-fab" });
  return {
    plugin,
    session: boardSession,
    editor,
    correct: (next: Scene, affected: readonly string[]) => {
      scene = next;
      currentSnapshot = { ...currentSnapshot, scene };
      for (const listener of listeners)
        listener({ source: "correction", affected, snapshot: currentSnapshot });
    },
  };
}

describe("TASK-34 U-08 Semiconductor fab layout UI", () => {
  it("registers PaintPort painters, rotates EQ-L07 in Plan B with clearance confirmation, and preserves Plan A", async () => {
    const { plugin, session, editor } = openFabFixture();
    expect(editor.painter("blanco.fab.plan")).toBeTypeOf("function");
    expect(editor.painter("blanco.fab.area")).toBeTypeOf("function");
    expect(editor.painter("blanco.fab.equipment")).toBeTypeOf("function");
    expect(editor.painter("blanco.fab.obstacle")).toBeTypeOf("function");
    expect(editor.painter("blanco.fab.path")).toBeTypeOf("function");

    const panels: string[] = [];
    const registry: Parameters<PresentationPlugin["present"]>[0] = {
      registerView: () => ({ ok: true, value: () => undefined }),
      registerPanel: (id) => {
        panels.push(id);
        return { ok: true, value: () => undefined };
      },
    };
    expect(plugin.present(registry).ok).toBe(true);
    expect(panels).toContain("blanco.fab.details");

    const { rerender } = render(
      <FabInspector editor={editor} selection={["eq-l07-b"]} surface="sheet" />,
    );

    // Compare with Plan A shows original placement
    expect(screen.getByText("Plan A: (400, 120) mm · 0°")).toBeTruthy();

    // Rotate 90° triggers clearance review for affected Main Wafer Route
    fireEvent.click(screen.getByRole("button", { name: "Rotate 90°" }));
    const confirmGroup = screen.getByRole("group", { name: "Confirm clearance review" });
    expect(confirmGroup.textContent).toContain("EQ-L07");
    expect(screen.getByRole("group", { name: "Clearance and routes" }).textContent).toContain(
      "Main Wafer Route",
    );

    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm placement" }));
    });

    await waitFor(() => {
      const b = session.snapshot().scene.nodes.find((n) => n.id === "eq-l07-b");
      expect(b?.pose.r).toBeCloseTo(Math.PI / 2, 5);
    });

    // Plan A retains its original 0° placement
    const a = session.snapshot().scene.nodes.find((n) => n.id === "eq-l07-a");
    expect(a?.pose.r).toBe(0);
    expect(a?.pose.x).toBe(400);

    // Leave a location comment
    fireEvent.change(screen.getByLabelText("Location comment"), {
      target: { value: "Verify wafer path clearance" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Leave comment" }));
    expect(screen.getByText("Verify wafer path clearance")).toBeTruthy();

    // Switch to Plan B details and search equipment
    rerender(<FabInspector editor={editor} selection={["plan-b"]} surface="sidebar" />);
    expect(screen.getByLabelText<HTMLInputElement>("Plan").value).toBe("Plan B");
    expect(screen.getByRole("searchbox", { name: "Find equipment" })).toBe(
      screen.getByLabelText("Find equipment"),
    );
    fireEvent.change(screen.getByLabelText("Find equipment"), { target: { value: "L07" } });
    expect(screen.getByRole("button", { name: /EQ-L07.*90°/ })).toBeTruthy();
  });
});

it("independent model-size probe: 60mm clearance extends each edge 60mm", () => {
  const { editor, session } = openFabFixture();
  const node = session.snapshot().scene.nodes.find((n) => n.id === "eq-l07-b");
  if (!node) throw Error("no equipment");
  const testNode = { ...node, props: { ...node.props, clearance: 60, unit: "mm" } };
  const dashed = editor
    .painter(node.type)?.(testNode, "full")
    .find((item) => item.kind === "rect" && item.dash);
  expect(dashed).toMatchObject({ x: -60, y: -60, w: node.pose.w + 120, h: node.pose.h + 120 });
});

it.each([false, true])(
  "R7-B: photo staging refusal retains only a retryable operation (%s)",
  async (retryable) => {
    const { editor, session } = openFabFixture();
    vi.spyOn(session.assets, "stage").mockResolvedValue({
      ok: false,
      problem: {
        code: retryable ? "UNAVAILABLE" : "VALIDATION",
        retryable,
        requestId: "photo",
        message: "Photo refused",
      },
    });
    render(<FabInspector editor={editor} selection={["eq-l07-b"]} surface="sheet" />);
    const input = screen.getByLabelText("Site photo file");
    fireEvent.change(input, {
      target: { files: [new File(["x"], "photo.png", { type: "image/png" })] },
    });
    await screen.findByText("Photo refused");
    expect(document.querySelector('[data-blanco-upload="photo-failed"]') !== null).toBe(retryable);
  },
);

it.each(["refused", "threw"] as const)("R7-B: staged photo attachment %s", async (mode) => {
  const { editor, session } = openFabFixture();
  vi.spyOn(session.assets, "stage").mockResolvedValue({ ok: true, value: { assetId: "photo" } });
  const execute = vi.spyOn(editor, "execute");
  if (mode === "refused")
    execute.mockReturnValueOnce({
      ok: false,
      problem: {
        code: "UNAVAILABLE",
        requestId: "attach",
        message: "Attachment refused",
        retryable: true,
      },
    });
  else
    execute.mockImplementationOnce(() => {
      throw new Error("Attachment threw");
    });
  render(<FabInspector editor={editor} selection={["eq-l07-b"]} surface="sheet" />);
  const input = screen.getByLabelText("Site photo file");
  fireEvent.change(input, {
    target: { files: [new File(["x"], "photo.png", { type: "image/png" })] },
  });
  await screen.findByText(mode === "refused" ? "Attachment refused" : "Attachment threw");
  expect(execute).toHaveBeenCalledWith(
    "blanco.fab.attachPhoto",
    { id: "eq-l07-b", value: "photo" },
    "toolbar",
  );
  expect(document.querySelector('[data-blanco-upload="photo-failed"]')).toBeTruthy();
  const discard = vi.spyOn(session.assets, "discardStaged");
  fireEvent.click(screen.getByRole("button", { name: "Dismiss photo" }));
  expect(discard).toHaveBeenCalledExactlyOnceWith("photo");
  expect(document.querySelector('[data-blanco-upload="photo-failed"]')).toBeNull();
});

it("R7-D: a confirmed rotation leaves the unapplied X field available to apply", () => {
  const { editor, session } = openFabFixture();
  render(<FabInspector editor={editor} selection={["eq-l07-b"]} surface="sidebar" />);
  const field = screen.getByLabelText<HTMLInputElement>("X (mm)");
  const before = Number(field.value);
  const next = before + 10;
  fireEvent.change(field, { target: { value: String(next) } });
  fireEvent.click(screen.getByRole("button", { name: "Rotate 90°" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm placement" }));
  const pose = () => session.snapshot().scene.nodes.find((n) => n.id === "eq-l07-b")?.pose;
  expect(pose()).toMatchObject({ x: before, r: Math.PI / 2 });
  expect(field.value).toBe(String(next));
  fireEvent.click(screen.getByRole("button", { name: "Apply placement" }));
  const confirm = screen.queryByRole("button", { name: "Confirm placement" });
  if (confirm) fireEvent.click(confirm);
  expect(pose()).toMatchObject({ x: next, r: Math.PI / 2 });
});

it.each(["rotate", "canvas"] as const)(
  "R7-D: applying a pending X after %s uses the committed pose",
  (action) => {
    const { session, editor } = openFabFixture();
    const equipment = () => session.snapshot().scene.nodes.find((node) => node.id === "eq-l07-b")!;
    const { result } = renderHook(() =>
      usePlacement(editor, equipment(), true, { defaultClearanceMm: 0 }, () => undefined),
    );
    function confirmIfNeeded() {
      if (result.current.pending)
        act(() => {
          result.current.confirm();
        });
    }
    act(() => {
      result.current.edit("rotation", "46");
    });
    act(() => {
      result.current.apply();
    });
    confirmIfNeeded();
    expect(equipment().pose.r).toBeCloseTo((46 * Math.PI) / 180, 12);
    act(() => {
      result.current.edit("x", "410");
    });
    act(() => {
      if (action === "rotate") result.current.rotate();
      else result.current.request({ ...equipment().pose, y: 100 });
    });
    confirmIfNeeded();
    const placed = equipment().pose;
    expect(placed.r).toBeCloseTo(((action === "rotate" ? 136 : 46) * Math.PI) / 180, 12);
    expect(placed).toMatchObject({ x: 400, y: action === "rotate" ? 120 : 100 });
    expect(result.current.values.x).toBe("410");
    act(() => {
      result.current.apply();
    });
    confirmIfNeeded();
    expect(equipment().pose).toMatchObject({ x: 410, y: placed.y });
    expect(equipment().pose.r).toBeCloseTo(placed.r, 12);
    editor.dispose();
  },
);

it.each(["rotation", "canvas"] as const)(
  "R8-A: a refused optimistic %s placement reports the refusal and warns before discarding the kept X",
  async (action) => {
    const { editor, session, correct } = openFabFixture(action === "canvas");
    const original = session.snapshot().scene;
    const submit = session.submit.bind(session);
    const refused = {
      ok: false,
      problem: {
        code: "QUOTA",
        message: "Placement save refused",
        retryable: true,
        requestId: "placement",
      },
    } as const;
    let refuse!: () => void;
    vi.spyOn(session, "submit").mockImplementationOnce((ops, options) => {
      const result = submit(ops, options);
      if (!result.ok) return result;
      return {
        ok: true,
        value: {
          ...result.value,
          settled: new Promise((resolve) => {
            refuse = () => {
              correct(original, result.value.affected);
              resolve(refused);
            };
          }),
        },
      };
    });
    render(<FabInspector editor={editor} selection={["eq-l07-b"]} surface="sidebar" />);
    const x = screen.getByLabelText<HTMLInputElement>("X (mm)");
    const pose = () => session.snapshot().scene.nodes.find((n) => n.id === "eq-l07-b")?.pose;
    fireEvent.change(x, { target: { value: "410" } });
    if (action === "rotation") fireEvent.click(screen.getByRole("button", { name: "Rotate 90°" }));
    else {
      const snapshot = session.snapshot();
      const eq = snapshot.scene.nodes.find((n) => n.id === "eq-l07-b")!;
      act(() => {
        fabCanvasView(session)!.request({ nodeId: eq.id, snapshot, pose: { ...eq.pose, y: 140 } });
      });
    }
    fireEvent.click(screen.getByRole("button", { name: "Confirm placement" }));
    expect(pose()).toMatchObject({
      x: 400,
      y: action === "rotation" ? 120 : 140,
      r: action === "rotation" ? Math.PI / 2 : 0,
    });
    await act(() => {
      refuse();
      return Promise.resolve();
    });
    expect(screen.getByText("Placement save refused")).toBeTruthy();
    expect(x.value).toBe("410");
    expect(pose()).toMatchObject({ x: 400, r: 0 });
    fireEvent.click(screen.getByRole("button", { name: "Apply placement" }));
    expect(
      screen.getByText(
        "Equipment placement changed while you were editing. Review the current pose.",
      ),
    ).toBeTruthy();
    expect(x.value).toBe("400");
    expect(pose()).toMatchObject({ x: 400, r: 0 });
    editor.dispose();
  },
);
