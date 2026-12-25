// @vitest-environment jsdom
import { availableContiguousSlots } from "./rack-data";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { collectRuleSet, createEditor } from "@blanco/editor";
import type { Op, Scene, SceneNode } from "@blanco/model";
import { runTransaction } from "@blanco/rules";
import type { PresentationPlugin } from "@blanco/react";
import { RackInspector, createRackPlugin } from "./index";

afterEach(cleanup);

type TestSession = Parameters<typeof createEditor>[0];
type TestChange = Parameters<Parameters<TestSession["subscribe"]>[0]>[0];

function makeNodes(): readonly SceneNode[] {
  return [
    {
      id: "room-1",
      type: "blanco.rack.room",
      v: 1,
      parentId: null,
      order: "a1",
      pose: { x: 20, y: 20, w: 600, h: 400, r: 0 },
      props: { photos: {}, annotations: {} },
      texts: { title: "Room 1" },
      assetIds: [],
    },
    {
      id: "rack-r02",
      type: "blanco.rack.rack",
      v: 1,
      parentId: null,
      order: "a2",
      pose: { x: 60, y: 80, w: 120, h: 200, r: 0 },
      props: { photos: {}, annotations: {}, capacityU: 42 },
      texts: { title: "R02" },
      assetIds: [],
    },
    {
      id: "eq-used-17",
      type: "blanco.rack.equipment",
      v: 1,
      parentId: null,
      order: "b1",
      pose: { x: 240, y: 80, w: 180, h: 44, r: 0 },
      props: {
        photos: {},
        annotations: {},
        equipmentAssetId: "AST-100",
        rackId: "rack-r02",
        startU: 15,
        heightU: 17,
        face: "front",
        depthGroup: "default",
      },
      texts: { title: "Core Switch" },
      assetIds: [],
    },
    {
      id: "eq-used-2",
      type: "blanco.rack.equipment",
      v: 1,
      parentId: null,
      order: "b2",
      pose: { x: 240, y: 140, w: 180, h: 44, r: 0 },
      props: {
        photos: {},
        annotations: {},
        equipmentAssetId: "AST-101",
        rackId: "rack-r02",
        startU: 1,
        heightU: 2,
        face: "both",
        depthGroup: "default",
      },
      texts: { title: "Power Shelf" },
      assetIds: [],
    },
    {
      id: "eq-unassigned",
      type: "blanco.rack.equipment",
      v: 1,
      parentId: null,
      order: "b3",
      pose: { x: 240, y: 200, w: 180, h: 44, r: 0 },
      props: {
        photos: {},
        annotations: {},
        equipmentAssetId: "AST-102",
        rackId: null,
        startU: null,
        heightU: 2,
        face: "front",
        depthGroup: "default",
      },
      texts: { title: "App Server" },
      assetIds: [],
    },
  ];
}

function openRackFixture() {
  const plugin = createRackPlugin();
  const rules = collectRuleSet([plugin]);
  if (!rules.ok) throw new Error(rules.problem.message);
  let seq = 1;
  let scene: Scene = {
    format: "blanco",
    version: 1,
    id: "rack-scene-1",
    title: "Data Center Layout",
    nodes: [...makeNodes()],
    edges: [],
    assets: [],
  };
  let currentSnapshot = { seq: 1, epoch: 0, pendingIds: [] as const, scene };
  const listeners = new Set<(change: TestChange) => void>();

  const textContent = (nodeId: string, field: string) =>
    scene.nodes.find((n) => n.id === nodeId)?.texts[field] ?? "";

  const session: TestSession = {
    boardId: "rack-1",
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

  const editor = createEditor(session, { plugins: [plugin], newId: () => "new-eq" });
  return { plugin, session, editor };
}

describe("TASK-34 U-07 Rack layout UI", () => {
  it("registers PaintPort painters, shows 45% utilization, rejects conflicting slots, and mounts via slot tap", async () => {
    const { plugin, session, editor } = openRackFixture();
    expect(editor.painter("blanco.rack.room")).toBeTypeOf("function");
    expect(editor.painter("blanco.rack.rack")).toBeTypeOf("function");
    expect(editor.painter("blanco.rack.equipment")).toBeTypeOf("function");
    const panels: string[] = [];
    const registry: Parameters<PresentationPlugin["present"]>[0] = {
      registerView: () => ({ ok: true, value: () => undefined }),
      registerPanel: (id) => {
        panels.push(id);
        return { ok: true, value: () => undefined };
      },
    };
    const presented = plugin.present(registry);
    expect(presented.ok).toBe(true);
    expect(panels).toContain("blanco.rack.details");

    const { rerender } = render(
      <RackInspector editor={editor} selection={["rack-r02"]} surface="sheet" />,
    );

    rerender(<RackInspector editor={editor} selection={["room-1"]} surface="sheet" />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Find rack" }), {
      target: { value: "R02" },
    });
    rerender(<RackInspector editor={editor} selection={["rack-r02"]} surface="sheet" />);
    // 42U rack with 19U used shows 45% and dual-face occupancy
    expect(screen.getByText("19 of 42U · 45%")).toBeTruthy();
    expect(screen.getByText("Dual-face occupancy present")).toBeTruthy();

    // Claiming an occupied slot (U1) fails and leaves App Server Unassigned
    fireEvent.change(screen.getByLabelText("Start U"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Mount equipment" }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("conflict");
    });
    expect(
      session.snapshot().scene.nodes.find((n) => n.id === "eq-unassigned")?.props["rackId"],
    ).toBeNull();

    // Tap available slot U3–U14 and mount App Server
    fireEvent.click(screen.getByRole("button", { name: /Available · U3–U14/ }));
    fireEvent.click(screen.getByRole("button", { name: "Mount equipment" }));
    await waitFor(() => {
      const mounted = session.snapshot().scene.nodes.find((n) => n.id === "eq-unassigned");
      expect(mounted?.props["rackId"]).toBe("rack-r02");
      expect(mounted?.props["startU"]).toBe(3);
    });
    expect(screen.getByText("21 of 42U · 50%")).toBeTruthy();

    // Add an annotation
    fireEvent.change(screen.getByLabelText("New annotation"), {
      target: { value: "Check PDU B" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    expect(screen.getByText("Check PDU B")).toBeTruthy();

    // Switch selection to App Server: bound inputs & Unmount confirmation
    rerender(<RackInspector editor={editor} selection={["eq-unassigned"]} surface="sidebar" />);
    expect(screen.getByLabelText<HTMLInputElement>("Equipment").value).toBe("App Server");
    expect(screen.getByLabelText<HTMLInputElement>("Equipment asset ID").value).toBe("AST-102");

    fireEvent.click(screen.getByRole("button", { name: "Unmount" }));
    const confirmGroup = screen.getByRole("group", { name: "Confirm unmount" });
    expect(confirmGroup.textContent).toContain("App Server");
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm unmount" }));
    });
    await waitFor(() => {
      expect(
        session.snapshot().scene.nodes.find((n) => n.id === "eq-unassigned")?.props["rackId"],
      ).toBeNull();
    });
  });
});

it("RV34-RACK-05: a large empty rack resolves by intervals without scanning each U", () => {
  const { session } = openRackFixture();
  const scene = session.snapshot().scene;
  const rack = scene.nodes.find((node) => node.id === "rack-r02");
  if (!rack) throw new Error("Rack fixture is missing");
  const has = vi.spyOn(Set.prototype, "has");
  let lookups: number;
  let slots;
  try {
    slots = availableContiguousSlots(
      { ...scene, nodes: [{ ...rack, props: { ...rack.props, capacityU: 100_000 } }] },
      rack.id,
      "front",
    );
    lookups = has.mock.calls.length;
  } finally {
    has.mockRestore();
  }
  expect(slots).toEqual([{ startU: 1, endU: 100_000, heightU: 100_000 }]);
  expect(lookups).toBeLessThan(100);
});

it.each([false, true])(
  "R7-B: photo staging refusal retains only a retryable operation (%s)",
  async (retryable) => {
    const { editor, session } = openRackFixture();
    vi.spyOn(session.assets, "stage").mockResolvedValue({
      ok: false,
      problem: {
        code: retryable ? "UNAVAILABLE" : "VALIDATION",
        retryable,
        requestId: "photo",
        message: "Photo refused",
      },
    });
    render(<RackInspector editor={editor} selection={["rack-r02"]} surface="sheet" />);
    const input = screen.getByLabelText("Photo file");
    fireEvent.change(input, {
      target: { files: [new File(["x"], "photo.png", { type: "image/png" })] },
    });
    await screen.findByText("Photo refused");
    expect(document.querySelector('[data-blanco-upload="photo-failed"]') !== null).toBe(retryable);
  },
);

it.each(["refused", "threw"] as const)("R7-B: staged photo attachment %s", async (mode) => {
  const { editor, session } = openRackFixture();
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
  render(<RackInspector editor={editor} selection={["rack-r02"]} surface="sheet" />);
  const input = screen.getByLabelText("Photo file");
  fireEvent.change(input, {
    target: { files: [new File(["x"], "photo.png", { type: "image/png" })] },
  });
  await screen.findByText(mode === "refused" ? "Attachment refused" : "Attachment threw");
  expect(execute).toHaveBeenCalledWith(
    "blanco.rack.attachPhoto",
    { id: "rack-r02", value: "photo" },
    "toolbar",
  );
  expect(document.querySelector('[data-blanco-upload="photo-failed"]')).toBeTruthy();
  const discard = vi.spyOn(session.assets, "discardStaged");
  fireEvent.click(screen.getByRole("button", { name: "Dismiss photo" }));
  expect(discard).toHaveBeenCalledExactlyOnceWith("photo");
  expect(document.querySelector('[data-blanco-upload="photo-failed"]')).toBeNull();
});

it("R7-D: equipment mount fields mark a staged change until the form applies it", () => {
  const { editor } = openRackFixture();
  render(<RackInspector editor={editor} selection={["eq-unassigned"]} surface="sidebar" />);
  const fields = ["Rack", "Start U", "Height (U)", "Face", "Depth group"].map((name) =>
    screen.getByLabelText(name),
  );
  fireEvent.change(screen.getByLabelText("Start U"), { target: { value: "3" } });
  for (const field of fields) expect(field.getAttribute("data-blanco-pending-text")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Mount equipment" }));
  for (const field of fields) expect(field.getAttribute("data-blanco-pending-text")).toBe("false");
  editor.dispose();
});
