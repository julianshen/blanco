import { collectRuleSet } from "@blanco/editor";
import { createLocalAdapter, createMemoryBackend } from "@blanco/local";
import type { Op, SceneNode } from "@blanco/model";
import { WorkshopBoardSurface, createWorkshopPlugin } from "@blanco/plugin-workshop";
import { Board, BoardProvider, useEditor } from "@blanco/react";
import type { Session } from "@blanco/session";
import { breakpoint, color, size, type as typography } from "@blanco/theme";
import { createRoot } from "react-dom/client";
import { StrictMode, type ReactNode } from "react";

interface WorkshopProbe {
  scene: () => ReturnType<Session["snapshot"]>;
  submitted: () => readonly (readonly Op[])[];
}
declare global {
  interface Window {
    __workshop?: WorkshopProbe;
  }
}

const actorId = "demo";
const params = new URLSearchParams(location.search);
const sharedMode = params.get("shared");
const twoRounds = params.has("twoRounds");
const timed = params.has("timed");
const plugin = createWorkshopPlugin({ actorId });
const plugins = [plugin];

const seedNodes: readonly SceneNode[] = [
  {
    id: "theme-before",
    type: "blanco.workshop.theme",
    v: 1,
    parentId: null,
    order: "a1",
    pose: { x: 0, y: 0, w: 320, h: 180, r: 0 },
    props: {},
    texts: { title: "Before the trip" },
    assetIds: [],
  },
  {
    id: "theme-street",
    type: "blanco.workshop.theme",
    v: 1,
    parentId: null,
    order: "a2",
    pose: { x: 340, y: 0, w: 320, h: 180, r: 0 },
    props: {},
    texts: { title: "On the street" },
    assetIds: [],
  },
  {
    id: "theme-after",
    type: "blanco.workshop.theme",
    v: 1,
    parentId: null,
    order: "a3",
    pose: { x: 680, y: 0, w: 320, h: 180, r: 0 },
    props: {},
    texts: { title: "After the walk" },
    assetIds: [],
  },
  {
    id: "idea-1",
    type: "blanco.workshop.sticky",
    v: 1,
    parentId: null,
    order: "b1",
    pose: { x: 0, y: 0, w: 180, h: 120, r: 0 },
    props: { themeId: "theme-before" },
    texts: { body: "Offline checklist" },
    assetIds: [],
  },
  {
    id: "idea-2",
    type: "blanco.workshop.sticky",
    v: 1,
    parentId: null,
    order: "b2",
    pose: { x: 0, y: 0, w: 180, h: 120, r: 0 },
    props: { themeId: "theme-street" },
    texts: { body: "Walking time" },
    assetIds: [],
  },
  {
    id: "idea-3",
    type: "blanco.workshop.sticky",
    v: 1,
    parentId: null,
    order: "b3",
    pose: { x: 0, y: 0, w: 180, h: 120, r: 0 },
    props: { themeId: "theme-after" },
    texts: { body: "Share a route" },
    assetIds: [],
  },
  {
    id: "round-1",
    type: "blanco.workshop.round",
    v: 1,
    parentId: null,
    order: "c1",
    pose: { x: 0, y: 220, w: 260, h: 120, r: 0 },
    props: {
      budgetPerMember: 3,
      deadline: timed ? Date.now() + 12000 : null,
      closed: twoRounds,
      localPractice: !sharedMode,
    },
    texts: { title: "Which idea to test?" },
    assetIds: [],
  },
  {
    id: "cand-1",
    type: "blanco.workshop.candidate",
    v: 1,
    parentId: null,
    order: "d1",
    pose: { x: 0, y: 0, w: 180, h: 72, r: 0 },
    props: { roundId: "round-1", ideaId: "idea-1", votes: {} },
    texts: {},
    assetIds: [],
  },
  {
    id: "cand-2",
    type: "blanco.workshop.candidate",
    v: 1,
    parentId: null,
    order: "d2",
    pose: { x: 0, y: 0, w: 180, h: 72, r: 0 },
    props: { roundId: "round-1", ideaId: "idea-2", votes: {} },
    texts: {},
    assetIds: [],
  },
  {
    id: "cand-3",
    type: "blanco.workshop.candidate",
    v: 1,
    parentId: null,
    order: "d3",
    pose: { x: 0, y: 0, w: 180, h: 72, r: 0 },
    props: { roundId: "round-1", ideaId: "idea-3", votes: {} },
    texts: {},
    assetIds: [],
  },
];

function Surface(): ReactNode {
  return <WorkshopBoardSurface editor={useEditor()} actorId={actorId} />;
}

async function mount(): Promise<void> {
  const rules = collectRuleSet(plugins);
  if (!rules.ok) throw new Error(rules.problem.message);
  const adapter = createLocalAdapter({
    backend: createMemoryBackend(),
    rules: rules.value,
    clock: { now: () => Date.now(), every: () => () => undefined },
    actorId,
    tabId: "ws",
  });
  const opened = await adapter.open({ boardId: "ws-demo" });
  if (!opened.ok) throw new Error(opened.problem.message);
  const base = opened.value;
  const nodes = [...seedNodes];
  const originalRound = nodes.find((n) => n.id === "round-1");
  const originalCandidate = nodes.find((n) => n.id === "cand-1");
  if (twoRounds && originalRound && originalCandidate) {
    nodes.push(
      {
        ...originalRound,
        id: "round-2",
        order: "c2",
        texts: { title: "Second round" },
        props: { ...originalRound.props, closed: false },
      },
      {
        ...originalCandidate,
        id: "second-candidate",
        order: "d4",
        props: { ...originalCandidate.props, roundId: "round-2" },
      },
    );
  }
  const seed = base.submit(nodes.map((node) => ({ op: "node.add", node })));
  if (!seed.ok) throw new Error(seed.problem.message);
  await seed.value.settled;

  const ops: (readonly Op[])[] = [];
  const session: Session = {
    ...base,
    ...(sharedMode
      ? {
          capabilities: [...base.capabilities, "sharedVoting" as const],
          status: () => ({
            kind: sharedMode === "offline" ? ("offline" as const) : ("online" as const),
            pending: 0,
          }),
        }
      : {}),
    submit(txOps, metadata) {
      ops.push(txOps);
      return base.submit(txOps, metadata);
    },
  };
  window.__workshop = { scene: () => base.snapshot(), submitted: () => ops };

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
            Rainy City Walk
          </span>
        </header>
        <BoardProvider session={session} plugins={plugins}>
          <style>{`
            .workshop-demo-layout { grid-template-columns: minmax(0, 1fr) ${String(size["inspector.width"])}px; }
            @media (width < ${String(breakpoint.tablet.min)}px) {
              .workshop-demo-layout { grid-template-columns: minmax(0, 1fr); }
            }
          `}</style>
          <main
            className="workshop-demo-layout"
            style={{
              display: "grid",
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
