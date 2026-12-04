import { collectRuleSet } from "@blanco/editor";
import "../src/fonts.css";
import { createLocalAdapter, createMemoryBackend } from "@blanco/local";
import type { Id, Op, Scene, SceneEdge, SceneNode } from "@blanco/model";
import { OrgChartSurface, createOrgPlugin } from "@blanco/plugin-org";
import { Board, BoardProvider, useEditor } from "@blanco/react";
import type { Session } from "@blanco/session";
import { breakpoint, color, size, type as typography } from "@blanco/theme";
import { createRoot } from "react-dom/client";
import { StrictMode, useEffect, type ReactNode } from "react";

interface OrgProbe {
  scene: () => ReturnType<Session["snapshot"]>;
  submitted: () => readonly (readonly Op[])[];
  reparentFromHost: (positionId: Id, managerId: Id) => Promise<void>;
  selectFromHost: (id: Id) => void;
}
declare global {
  interface Window {
    __org?: OrgProbe;
  }
}

const plugin = createOrgPlugin();
const plugins = [plugin];
const canvasMode = new URLSearchParams(location.search).get("surface") !== "dom";

const seedNodes: readonly SceneNode[] = [
  {
    id: "dept-div",
    type: "blanco.org.department",
    v: 1,
    parentId: null,
    order: "a1",
    pose: { x: 16, y: 428, w: 156, h: 64, r: 0 },
    props: {},
    texts: { name: "Product division" },
    assetIds: [],
  },
  {
    id: "dept-pm",
    type: "blanco.org.department",
    v: 1,
    parentId: null,
    order: "a2",
    pose: { x: 188, y: 428, w: 156, h: 64, r: 0 },
    props: {},
    texts: { name: "Product management" },
    assetIds: [],
  },
  {
    id: "dept-eng",
    type: "blanco.org.department",
    v: 1,
    parentId: null,
    order: "a3",
    pose: { x: 360, y: 428, w: 156, h: 64, r: 0 },
    props: {},
    texts: { name: "Engineering" },
    assetIds: [],
  },
  {
    id: "dept-ops",
    type: "blanco.org.department",
    v: 1,
    parentId: null,
    order: "a4",
    pose: { x: 532, y: 428, w: 156, h: 64, r: 0 },
    props: {},
    texts: { name: "Operations" },
    assetIds: [],
  },
  {
    id: "pos-gm",
    type: "blanco.org.position",
    v: 1,
    parentId: null,
    order: "b1",
    pose: { x: 258, y: 16, w: 184, h: 80, r: 0 },
    props: { managerId: null, personId: null, departmentId: "dept-div" },
    texts: { title: "General manager" },
    assetIds: [],
  },
  {
    id: "pos-pm",
    type: "blanco.org.position",
    v: 1,
    parentId: null,
    order: "b2",
    pose: { x: 16, y: 150, w: 184, h: 80, r: 0 },
    props: { managerId: "pos-gm", personId: null, departmentId: "dept-pm" },
    texts: { title: "Product director" },
    assetIds: [],
  },
  {
    id: "pos-eng",
    type: "blanco.org.position",
    v: 1,
    parentId: null,
    order: "b3",
    pose: { x: 258, y: 150, w: 184, h: 80, r: 0 },
    props: { managerId: "pos-gm", personId: null, departmentId: "dept-eng" },
    texts: { title: "Engineering director" },
    assetIds: [],
  },
  {
    id: "pos-ops",
    type: "blanco.org.position",
    v: 1,
    parentId: null,
    order: "b4",
    pose: { x: 500, y: 150, w: 184, h: 80, r: 0 },
    props: { managerId: "pos-gm", personId: null, departmentId: "dept-ops" },
    texts: { title: "Operations director" },
    assetIds: [],
  },
  {
    id: "pos-platform",
    type: "blanco.org.position",
    v: 1,
    parentId: null,
    order: "b5",
    pose: { x: 180, y: 284, w: 184, h: 80, r: 0 },
    props: { managerId: "pos-eng", personId: null, departmentId: "dept-eng" },
    texts: { title: "Platform team" },
    assetIds: [],
  },
  {
    id: "pos-apps",
    type: "blanco.org.position",
    v: 1,
    parentId: null,
    order: "b6",
    pose: { x: 400, y: 284, w: 184, h: 80, r: 0 },
    props: { managerId: "pos-eng", personId: null, departmentId: "dept-eng" },
    texts: { title: "Applications team" },
    assetIds: [],
  },
];

function Surface(): ReactNode {
  const editor = useEditor();
  useEffect(() => {
    const probe = window.__org;
    if (probe) {
      probe.selectFromHost = (id) => {
        editor.execute("core.select.set", { ids: [id] }, "host");
      };
    }
  }, [editor]);
  if (canvasMode) {
    return (
      <div style={{ height: 520, width: "100%" }}>
        <Board.Canvas />
      </div>
    );
  }
  return <OrgChartSurface editor={editor} />;
}

/** The canvas fixture displays reporting relationships derived from the current positions. */
function withReportingLines(scene: Scene): Scene {
  const positions = scene.nodes.filter((node) => node.type === "blanco.org.position");
  const byId = new Map(positions.map((node) => [node.id, node]));
  const edges = [...scene.edges];
  for (const position of positions) {
    const managerId = position.props["managerId"];
    const manager = typeof managerId === "string" ? byId.get(managerId) : undefined;
    if (!manager) continue;
    const edge: SceneEdge = {
      id: `reporting:${position.id}`,
      type: "core.connector",
      v: 1,
      order: position.order,
      a: {
        kind: "point",
        x: manager.pose.x + manager.pose.w / 2,
        y: manager.pose.y + manager.pose.h,
      },
      b: { kind: "point", x: position.pose.x + position.pose.w / 2, y: position.pose.y },
      props: { route: "straight", endArrow: "arrow" },
      texts: {},
    };
    edges.push(edge);
  }
  return { ...scene, edges };
}

async function mount(): Promise<void> {
  const rules = collectRuleSet(plugins);
  if (!rules.ok) throw new Error(rules.problem.message);
  const adapter = createLocalAdapter({
    backend: createMemoryBackend(),
    rules: rules.value,
    clock: { now: () => 100, every: () => () => undefined },
    actorId: "e2e",
    tabId: "org",
  });
  const opened = await adapter.open({ boardId: "org-demo" });
  if (!opened.ok) throw new Error(opened.problem.message);
  const base = opened.value;
  const addOps = seedNodes.map((node) => ({
    op: "node.add" as const,
    node:
      node.type === "blanco.org.position"
        ? { ...node, props: { ...node.props, managerId: null } }
        : node,
  }));
  const reparentOps = seedNodes
    .filter((node) => node.type === "blanco.org.position" && node.props["managerId"] !== null)
    .map((node) => ({
      op: "domain.run" as const,
      command: "blanco.org.reparent",
      input: { positionId: node.id, managerId: node.props["managerId"] ?? null },
    }));
  const seed = base.submit([...addOps, ...reparentOps]);
  if (!seed.ok) throw new Error(seed.problem.message);
  await seed.value.settled;

  const ops: (readonly Op[])[] = [];
  let sourceScene: Scene | undefined;
  let displayScene: Scene | undefined;
  const project = (snapshot: ReturnType<Session["snapshot"]>): ReturnType<Session["snapshot"]> => {
    if (!canvasMode) return snapshot;
    if (sourceScene !== snapshot.scene || !displayScene) {
      sourceScene = snapshot.scene;
      displayScene = withReportingLines(snapshot.scene);
    }
    return { ...snapshot, scene: displayScene };
  };
  const session: Session = {
    ...base,
    snapshot: () => project(base.snapshot()),
    subscribe(listener) {
      return base.subscribe((change) => {
        listener({ ...change, snapshot: project(change.snapshot) });
      });
    },
    submit(txOps, metadata) {
      ops.push(txOps);
      return base.submit(txOps, metadata);
    },
  };
  window.__org = {
    scene: () => session.snapshot(),
    submitted: () => ops,
    async reparentFromHost(positionId, managerId) {
      const submitted = base.submit([
        {
          op: "domain.run",
          command: "blanco.org.reparent",
          input: { positionId, managerId },
        },
      ]);
      if (!submitted.ok) throw new Error(submitted.problem.message);
      const settled = await submitted.value.settled;
      if (!settled.ok) throw new Error(settled.problem.message);
    },
    selectFromHost: () => undefined,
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
            Product Division
          </span>
        </header>
        <BoardProvider session={session} plugins={plugins}>
          <style>{`
            .org-demo-layout { grid-template-columns: minmax(0, 1fr) ${String(size["inspector.width"])}px; }
            @media (width < ${String(breakpoint.tablet.min)}px) {
              .org-demo-layout { grid-template-columns: minmax(0, 1fr); }
              .org-demo-tree { overflow: auto; }
            }
          `}</style>
          <main
            className="org-demo-layout"
            style={{
              display: "grid",
              gap: size.space["4"],
              padding: size.space["4"],
              alignItems: "start",
            }}
          >
            <div className="org-demo-tree">
              <Surface />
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
