import { collectRuleSet } from "@blanco/editor";
import { createLocalAdapter, createMemoryBackend } from "@blanco/local";
import type { Op, SceneNode } from "@blanco/model";
import { FlowChartSurface, createFlowPlugin } from "@blanco/plugin-flow";
import { Board, BoardProvider, useEditor } from "@blanco/react";
import type { Session } from "@blanco/session";
import { color, size, type as typography } from "@blanco/theme";
import { createRoot } from "react-dom/client";
import { StrictMode, type ReactNode } from "react";

interface FlowProbe {
  scene: () => ReturnType<Session["snapshot"]>;
  submitted: () => readonly (readonly Op[])[];
}
declare global {
  interface Window {
    __flow?: FlowProbe;
  }
}

const plugin = createFlowPlugin();
const plugins = [plugin];

const seedNodes: readonly SceneNode[] = [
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
    id: "lane-publisher",
    type: "blanco.flow.lane",
    v: 1,
    parentId: null,
    order: "a3",
    pose: { x: 0, y: 360, w: 800, h: 160, r: 0 },
    props: { responsibleRole: "Publisher" },
    texts: { title: "Publisher" },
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
    id: "step-submit",
    type: "blanco.flow.activity",
    v: 1,
    parentId: null,
    order: "b2",
    pose: { x: 260, y: 40, w: 160, h: 72, r: 0 },
    props: { laneId: "lane-author", responsibleRole: "Author" },
    texts: { label: "Submit review" },
    assetIds: [],
  },
  {
    id: "step-review",
    type: "blanco.flow.activity",
    v: 1,
    parentId: null,
    order: "b3",
    pose: { x: 260, y: 220, w: 160, h: 72, r: 0 },
    props: { laneId: "lane-reviewer", responsibleRole: "Reviewer" },
    texts: { label: "Review copy" },
    assetIds: [],
  },
  {
    id: "step-approved",
    type: "blanco.flow.decision",
    v: 1,
    parentId: null,
    order: "b4",
    pose: { x: 480, y: 220, w: 160, h: 72, r: 0 },
    props: { laneId: "lane-reviewer", responsibleRole: "Reviewer" },
    texts: { label: "Approved?" },
    assetIds: [],
  },
  {
    id: "step-schedule",
    type: "blanco.flow.activity",
    v: 1,
    parentId: null,
    order: "b5",
    pose: { x: 480, y: 400, w: 160, h: 72, r: 0 },
    props: { laneId: "lane-publisher", responsibleRole: "Publisher" },
    texts: { label: "Schedule release" },
    assetIds: [],
  },
  {
    id: "step-publish",
    type: "blanco.flow.end",
    v: 1,
    parentId: null,
    order: "b6",
    pose: { x: 680, y: 400, w: 120, h: 72, r: 0 },
    props: { laneId: "lane-publisher", responsibleRole: "Publisher" },
    texts: { label: "Publish" },
    assetIds: [],
  },
];

const seedOps: readonly Op[] = [
  ...seedNodes.map((node) => ({ op: "node.add" as const, node })),
  {
    op: "edge.put",
    id: "edge-revise-submit",
    type: "blanco.flow.edge",
    v: 1,
    order: "a1",
    a: { kind: "bound", target: "step-revise", portId: "out", fallback: { x: 0, y: 0 } },
    b: { kind: "bound", target: "step-submit", portId: "in", fallback: { x: 0, y: 0 } },
    props: {},
    texts: {},
  },
  {
    op: "edge.put",
    id: "edge-submit-review",
    type: "blanco.flow.edge",
    v: 1,
    order: "a2",
    a: { kind: "bound", target: "step-submit", portId: "out", fallback: { x: 0, y: 0 } },
    b: { kind: "bound", target: "step-review", portId: "in", fallback: { x: 0, y: 0 } },
    props: {},
    texts: {},
  },
  {
    op: "edge.put",
    id: "edge-review-approved",
    type: "blanco.flow.edge",
    v: 1,
    order: "a3",
    a: { kind: "bound", target: "step-review", portId: "out", fallback: { x: 0, y: 0 } },
    b: { kind: "bound", target: "step-approved", portId: "in", fallback: { x: 0, y: 0 } },
    props: {},
    texts: {},
  },
  {
    op: "edge.put",
    id: "edge-no",
    type: "blanco.flow.edge",
    v: 1,
    order: "a4",
    a: { kind: "bound", target: "step-approved", portId: "out", fallback: { x: 0, y: 0 } },
    b: { kind: "bound", target: "step-revise", portId: "in", fallback: { x: 0, y: 0 } },
    props: {},
    texts: { condition: "No · revise" },
  },
  {
    op: "edge.put",
    id: "edge-yes",
    type: "blanco.flow.edge",
    v: 1,
    order: "a5",
    a: { kind: "bound", target: "step-approved", portId: "out", fallback: { x: 0, y: 0 } },
    b: { kind: "bound", target: "step-schedule", portId: "in", fallback: { x: 0, y: 0 } },
    props: {},
    texts: { condition: "Yes" },
  },
  {
    op: "edge.put",
    id: "edge-schedule-publish",
    type: "blanco.flow.edge",
    v: 1,
    order: "a6",
    a: { kind: "bound", target: "step-schedule", portId: "out", fallback: { x: 0, y: 0 } },
    b: { kind: "bound", target: "step-publish", portId: "in", fallback: { x: 0, y: 0 } },
    props: {},
    texts: {},
  },
];

function Surface(): ReactNode {
  return <FlowChartSurface editor={useEditor()} />;
}

async function mount(): Promise<void> {
  const rules = collectRuleSet(plugins);
  if (!rules.ok) throw new Error(rules.problem.message);
  const adapter = createLocalAdapter({
    backend: createMemoryBackend(),
    rules: rules.value,
    clock: { now: () => Date.now(), every: () => () => undefined },
    actorId: "e2e",
    tabId: "flow",
  });
  const opened = await adapter.open({ boardId: "flow-demo" });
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
  window.__flow = { scene: () => base.snapshot(), submitted: () => ops };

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
            Content Publishing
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
