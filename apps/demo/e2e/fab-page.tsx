import { exportSvg } from "@blanco/export";
import { collectRuleSet } from "@blanco/editor";
import { createLocalAdapter, createMemoryBackend } from "@blanco/local";
import type { Op, SceneNode } from "@blanco/model";
import { createFabCanvasSession, createFabPlugin, fabPlacementTool } from "@blanco/plugin-fab";
import { Board, BoardProvider, useEditor } from "@blanco/react";
import type { Session } from "@blanco/session";
import { color, size, type as typography } from "@blanco/theme";
import { createRoot } from "react-dom/client";
import { StrictMode, useEffect } from "react";

interface FabProbe {
  activeTool?: () => string;
  checkExport: () => ReturnType<typeof exportSvg>;
  reopenPhoto: (assetId: string) => Promise<number[]>;
  select: (id: string) => void;
  update: (ops: readonly Op[]) => Promise<void>;
  rename: (nodeId: string, value: string) => Promise<void>;
  scene: () => ReturnType<Session["snapshot"]>;
  submitted: () => readonly (readonly Op[])[];
}
declare global {
  interface Window {
    __fab?: FabProbe;
  }
}

const plugin = createFabPlugin({ defaultClearanceMm: 0 });
const plugins = [plugin];

function ActivateDrag(): null {
  const editor = useEditor();
  useEffect(() => {
    editor.execute("core.tool.set", { tool: fabPlacementTool }, "host");
    const probe = window.__fab;
    if (probe) probe.activeTool = () => editor.view().tool;
    if (probe)
      probe.checkExport = () =>
        exportSvg({
          scene: probe.scene().scene,
          shape: (type) => editor.shape(type),
          scope: { kind: "board" },
          fallback: "placeholder",
        });
    if (probe)
      probe.select = (id) => {
        editor.execute("core.select.set", { ids: [id] }, "host");
      };
  }, [editor]);
  return null;
}

const seedNodes: readonly SceneNode[] = [
  {
    id: "plan-b",
    type: "blanco.fab.plan",
    v: 1,
    parentId: null,
    order: "a1",
    pose: { x: 20, y: 20, w: 660, h: 310, r: 0 },
    props: { unit: "mm", scale: 1, planVersion: "2", sourcePlanId: "plan-a" },
    texts: { name: "Plan B" },
    assetIds: [],
  },
  {
    id: "area-a",
    type: "blanco.fab.area",
    v: 1,
    parentId: null,
    order: "a2",
    pose: { x: 40, y: 65, w: 260, h: 240, r: 0 },
    props: { planId: "plan-b", sourceId: null },
    texts: { name: "Process area A" },
    assetIds: [],
  },
  {
    id: "area-b",
    type: "blanco.fab.area",
    v: 1,
    parentId: null,
    order: "a3",
    pose: { x: 330, y: 65, w: 320, h: 240, r: 0 },
    props: { planId: "plan-b", sourceId: null },
    texts: { name: "Process area B" },
    assetIds: [],
  },
  {
    id: "eq-l03",
    type: "blanco.fab.equipment",
    v: 1,
    parentId: null,
    order: "b1",
    pose: { x: 60, y: 110, w: 100, h: 56, r: 0 },
    props: { planId: "plan-b", unit: "mm", clearance: 0, sourceId: null },
    texts: { name: "EQ-L03" },
    assetIds: [],
  },
  {
    id: "eq-l04",
    type: "blanco.fab.equipment",
    v: 1,
    parentId: null,
    order: "b2",
    pose: { x: 180, y: 110, w: 100, h: 56, r: 0 },
    props: { planId: "plan-b", unit: "mm", clearance: 0, sourceId: null },
    texts: { name: "EQ-L04" },
    assetIds: [],
  },
  {
    id: "eq-l07-b",
    type: "blanco.fab.equipment",
    v: 1,
    parentId: null,
    order: "b3",
    pose: { x: 380, y: 120, w: 120, h: 70, r: 0 },
    props: { planId: "plan-b", unit: "mm", clearance: 60, sourceId: "eq-l07-a" },
    texts: { name: "EQ-L07" },
    assetIds: [],
  },
  {
    id: "route-b",
    type: "blanco.fab.path",
    v: 1,
    parentId: null,
    order: "b4",
    pose: { x: 360, y: 230, w: 240, h: 44, r: 0 },
    props: { planId: "plan-b", unit: "mm", sourceId: null },
    texts: { name: "Main Wafer Route" },
    assetIds: [],
  },
  {
    id: "plan-a",
    type: "blanco.fab.plan",
    v: 1,
    parentId: null,
    order: "c1",
    pose: { x: 20, y: 350, w: 660, h: 145, r: 0 },
    props: { unit: "mm", scale: 1, planVersion: "1", sourcePlanId: null },
    texts: { name: "Plan A" },
    assetIds: [],
  },
  {
    id: "eq-l07-a",
    type: "blanco.fab.equipment",
    v: 1,
    parentId: null,
    order: "c2",
    pose: { x: 380, y: 400, w: 120, h: 70, r: 0 },
    props: { planId: "plan-a", unit: "mm", clearance: 60, sourceId: null },
    texts: { name: "EQ-L07" },
    assetIds: [],
  },
];

const seedOps: readonly Op[] = seedNodes.map((node) => ({ op: "node.add" as const, node }));

async function mount(): Promise<void> {
  const rules = collectRuleSet(plugins);
  if (!rules.ok) throw new Error(rules.problem.message);
  const adapter = createLocalAdapter({
    backend: createMemoryBackend(),
    rules: rules.value,
    clock: { now: () => Date.now(), every: () => () => undefined },
    actorId: "e2e",
    tabId: "fab",
  });
  const opened = await adapter.open({ boardId: "fab-demo" });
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
  const canvasSession = createFabCanvasSession(session);
  window.__fab = {
    scene: () => base.snapshot(),
    submitted: () => ops,
    select: () => undefined,
    checkExport: () => {
      throw Error("Not mounted");
    },
    async reopenPhoto(assetId) {
      await base.close();
      const reopened = await adapter.open({ boardId: "fab-demo" });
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
      const b = base.text({ nodeId, field: "name" });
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
            Fab Layout Alternatives
          </span>
        </header>
        <BoardProvider session={canvasSession} plugins={plugins} selectTool={fabPlacementTool}>
          {new URLSearchParams(location.search).has("host-tools") && (
            <Board.Toolbar
              phonePluginTools={[{ tool: fabPlacementTool, label: "Host placement" }]}
            />
          )}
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
