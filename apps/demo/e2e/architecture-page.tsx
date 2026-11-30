import { collectRuleSet } from "@blanco/editor";
import { createLocalAdapter, createMemoryBackend } from "@blanco/local";
import type { Op, SceneNode } from "@blanco/model";
import { ArchitectureBoardSurface, createArchitecturePlugin } from "@blanco/plugin-architecture";
import { Board, BoardProvider, useEditor } from "@blanco/react";
import type { Session } from "@blanco/session";
import { color, size, type as typography } from "@blanco/theme";
import { createRoot } from "react-dom/client";
import { StrictMode, type ReactNode } from "react";

interface ArchProbe {
  scene: () => ReturnType<Session["snapshot"]>;
  submitted: () => readonly (readonly Op[])[];
  update: (ops: readonly Op[]) => Promise<void>;
}
declare global {
  interface Window {
    __arch?: ArchProbe;
  }
}

const plugin = createArchitecturePlugin();
const plugins = [plugin];

const seedNodes: readonly SceneNode[] = [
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
    id: "svc-client",
    type: "blanco.architecture.service",
    v: 1,
    parentId: "b-app",
    order: "b1",
    pose: { x: 20, y: 40, w: 180, h: 96, r: 0 },
    props: { icon: "service" },
    texts: { name: "Client" },
    assetIds: [],
  },
  {
    id: "svc-api",
    type: "blanco.architecture.service",
    v: 1,
    parentId: "b-app",
    order: "b2",
    pose: { x: 220, y: 40, w: 180, h: 96, r: 0 },
    props: { icon: "service" },
    texts: { name: "Upload API" },
    assetIds: [],
  },
  {
    id: "q-job",
    type: "blanco.architecture.queue",
    v: 1,
    parentId: "b-img",
    order: "b3",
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
    order: "b4",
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
    order: "b5",
    pose: { x: 460, y: 320, w: 160, h: 96, r: 0 },
    props: { icon: "database" },
    texts: { name: "Object store" },
    assetIds: [],
  },
];

const seedOps: readonly Op[] = [
  ...seedNodes.map((node) => ({ op: "node.add" as const, node })),
  {
    op: "domain.run",
    command: "blanco.architecture.connect",
    input: {
      edgeId: "link-api-q",
      from: { nodeId: "svc-api", portId: "out" },
      to: { nodeId: "q-job", portId: "in" },
      event: "enqueue",
    },
  },
  {
    op: "domain.run",
    command: "blanco.architecture.connect",
    input: {
      edgeId: "link-q-wrk",
      from: { nodeId: "q-job", portId: "out" },
      to: { nodeId: "wrk-img", portId: "in" },
      event: "image.ready",
    },
  },
  {
    op: "domain.run",
    command: "blanco.architecture.connect",
    input: {
      edgeId: "link-wrk-obj",
      from: { nodeId: "wrk-img", portId: "out" },
      to: { nodeId: "db-obj", portId: "in" },
      event: "Processed image",
    },
  },
];

function Surface(): ReactNode {
  return <ArchitectureBoardSurface editor={useEditor()} />;
}

async function mount(): Promise<void> {
  const rules = collectRuleSet(plugins);
  if (!rules.ok) throw new Error(rules.problem.message);
  const adapter = createLocalAdapter({
    backend: createMemoryBackend(),
    rules: rules.value,
    clock: { now: () => Date.now(), every: () => () => undefined },
    actorId: "e2e",
    tabId: "arch",
  });
  const opened = await adapter.open({ boardId: "arch-demo" });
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
  window.__arch = {
    scene: () => base.snapshot(),
    submitted: () => ops,
    async update(ops) {
      const result = base.submit(ops);
      if (!result.ok) throw new Error(result.problem.message);
      const settled = await result.value.settled;
      if (!settled.ok) throw new Error(settled.problem.message);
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
            Image Processing
          </span>
        </header>
        <BoardProvider session={session} plugins={plugins}>
          <main
            style={{
              display: "grid",
              gridTemplateColumns: `minmax(0, 1fr) ${String(size["inspector.width"])}px`,
              gap: size.space["4"],
              padding: size.space["4"],
              alignItems: "start",
            }}
          >
            <Surface />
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
