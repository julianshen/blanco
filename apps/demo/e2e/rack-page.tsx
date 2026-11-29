import { collectRuleSet } from "@blanco/editor";
import { createLocalAdapter, createMemoryBackend } from "@blanco/local";
import type { Op, SceneNode } from "@blanco/model";
import { createRackPlugin, rackPlanTool } from "@blanco/plugin-rack";
import { Board, BoardProvider, useEditor } from "@blanco/react";
import type { Session } from "@blanco/session";
import { color, size, type as typography } from "@blanco/theme";
import { createRoot } from "react-dom/client";
import { StrictMode, useEffect } from "react";

interface RackProbe {
  reopenPhoto: (assetId: string) => Promise<number[]>;
  select: (id: string) => void;
  update: (ops: readonly Op[]) => Promise<void>;
  rename: (nodeId: string, value: string) => Promise<void>;
  scene: () => ReturnType<Session["snapshot"]>;
  submitted: () => readonly (readonly Op[])[];
}
declare global {
  interface Window {
    __rack?: RackProbe;
  }
}

const plugin = createRackPlugin();
const plugins = [plugin];

function ActivateDrag(): null {
  const editor = useEditor();
  useEffect(() => {
    editor.execute("core.tool.set", { tool: rackPlanTool }, "host");
    const probe = window.__rack;
    if (probe)
      probe.select = (id) => {
        editor.execute("core.select.set", { ids: [id] }, "host");
      };
  }, [editor]);
  return null;
}

const seedNodes: readonly SceneNode[] = [
  {
    id: "room-1",
    type: "blanco.rack.room",
    v: 1,
    parentId: null,
    order: "a1",
    pose: { x: 20, y: 20, w: 420, h: 360, r: 0 },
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
    pose: { x: 60, y: 80, w: 140, h: 110, r: 0 },
    props: { photos: {}, annotations: {}, capacityU: 42 },
    texts: { title: "R02" },
    assetIds: [],
  },
  {
    id: "rack-r03",
    type: "blanco.rack.rack",
    v: 1,
    parentId: null,
    order: "a3",
    pose: { x: 240, y: 80, w: 140, h: 110, r: 0 },
    props: { photos: {}, annotations: {}, capacityU: 42 },
    texts: { title: "R03" },
    assetIds: [],
  },
  {
    id: "eq-switch",
    type: "blanco.rack.equipment",
    v: 1,
    parentId: null,
    order: "b1",
    pose: { x: 480, y: 40, w: 190, h: 48, r: 0 },
    props: {
      photos: {},
      annotations: {},
      equipmentAssetId: "AST-100",
      rackId: null,
      startU: null,
      heightU: 1,
      face: "front",
      depthGroup: "default",
    },
    texts: { title: "Core Switch" },
    assetIds: [],
  },
  {
    id: "eq-power",
    type: "blanco.rack.equipment",
    v: 1,
    parentId: null,
    order: "b2",
    pose: { x: 480, y: 105, w: 190, h: 48, r: 0 },
    props: {
      photos: {},
      annotations: {},
      equipmentAssetId: "AST-101",
      rackId: null,
      startU: null,
      heightU: 1,
      face: "front",
      depthGroup: "default",
    },
    texts: { title: "Power Shelf" },
    assetIds: [],
  },
  {
    id: "eq-server",
    type: "blanco.rack.equipment",
    v: 1,
    parentId: null,
    order: "b3",
    pose: { x: 480, y: 170, w: 190, h: 48, r: 0 },
    props: {
      photos: {},
      annotations: {},
      equipmentAssetId: "AST-102",
      rackId: null,
      startU: null,
      heightU: 1,
      face: "front",
      depthGroup: "default",
    },
    texts: { title: "App Server" },
    assetIds: [],
  },
];

const seedOps: readonly Op[] = [
  ...seedNodes.map((node) => ({ op: "node.add" as const, node })),
  {
    op: "domain.run",
    command: "blanco.rack.mount",
    input: {
      equipmentId: "eq-switch",
      rackId: "rack-r02",
      startU: 15,
      heightU: 17,
      face: "front",
      depthGroup: "default",
    },
  },
  {
    op: "domain.run",
    command: "blanco.rack.mount",
    input: {
      equipmentId: "eq-power",
      rackId: "rack-r02",
      startU: 1,
      heightU: 2,
      face: "both",
      depthGroup: "default",
    },
  },
];

async function mount(): Promise<void> {
  const rules = collectRuleSet(plugins);
  if (!rules.ok) throw new Error(rules.problem.message);
  const adapter = createLocalAdapter({
    backend: createMemoryBackend(),
    rules: rules.value,
    clock: { now: () => Date.now(), every: () => () => undefined },
    actorId: "e2e",
    tabId: "rack",
  });
  const opened = await adapter.open({ boardId: "rack-demo" });
  if (!opened.ok) throw new Error(opened.problem.message);
  const base = opened.value;
  const seed = base.submit(seedOps);
  if (!seed.ok) throw new Error(seed.problem.message);
  await seed.value.settled;

  const ops: (readonly Op[])[] = [];
  const session: Session = {
    ...base,
    submit(txOps, metadata) {
      ops.push(txOps);
      return base.submit(txOps, metadata);
    },
  };
  window.__rack = {
    scene: () => base.snapshot(),
    submitted: () => ops,
    select: () => undefined,
    async reopenPhoto(assetId) {
      await base.close();
      const reopened = await adapter.open({ boardId: "rack-demo" });
      if (!reopened.ok) throw new Error(reopened.problem.message);
      try {
        const file = await reopened.value.assets.read(assetId, "original");
        if (!file.ok) throw new Error(file.problem.message);
        return Array.from(new Uint8Array(await file.value.arrayBuffer()));
      } finally {
        await reopened.value.close();
      }
    },
    async update(ops) {
      const r = base.submit(ops);
      if (!r.ok) throw Error(r.problem.message);
      const done = await r.value.settled;
      if (!done.ok) throw Error(done.problem.message);
    },
    async rename(nodeId, value) {
      const b = base.text({ nodeId, field: "title" });
      try {
        const r = b.replace(b.anchorAt(0), b.anchorAt(b.read().length), value);
        if (!r.ok) throw Error(r.problem.message);
        const done = await r.value.settled;
        if (!done.ok) throw Error(done.problem.message);
      } finally {
        b.release();
      }
    },
  };

  const rootElement = document.getElementById("root");
  if (!rootElement) throw new Error("Missing root element");
  createRoot(rootElement).render(
    <StrictMode>
      <div
        style={{
          minHeight: "100vh",
          background: color["surface.canvas"],
          color: color["text.primary"],
          fontFamily: "system-ui",
        }}
      >
        <header
          style={{
            display: "flex",
            alignItems: "center",
            gap: size.space["3"],
            minHeight: size["header.height"],
            paddingInline: size.space["4"],
            background: color["surface.panel"],
          }}
        >
          <strong style={{ color: color["text.link"] }}>Blanco</strong>
          <span style={{ fontSize: typography.title.size, fontWeight: typography.title.weight }}>
            Data Center Layout
          </span>
        </header>
        <BoardProvider session={session} plugins={plugins} selectTool={rackPlanTool}>
          <ActivateDrag />
          <main
            style={{
              display: "grid",
              gridTemplateColumns: `minmax(0, 1fr) ${String(size["inspector.width"])}px`,
              gap: size.space["4"],
              padding: size.space["4"],
              alignItems: "start",
            }}
          >
            <div style={{ height: 520, minHeight: 520, position: "relative" }}>
              <Board.Canvas />
            </div>
            <Board.Inspector />
          </main>
          <Board.Phone followSelection />
        </BoardProvider>
      </div>
    </StrictMode>,
  );
}

void mount().catch((error: unknown) => {
  document.body.textContent = error instanceof Error ? error.message : String(error);
});
