import { collectRuleSet } from "@blanco/editor";
import { createLocalAdapter, createMemoryBackend } from "@blanco/local";
import type { Op, SceneNode } from "@blanco/model";
import {
  createSequenceCanvasSession,
  createSequencePlugin,
  sequenceTimelineTool,
} from "@blanco/plugin-sequence";
import { Board, BoardProvider, useEditor } from "@blanco/react";
import type { Session } from "@blanco/session";
import { color, size, type as typography } from "@blanco/theme";
import { createRoot } from "react-dom/client";
import { StrictMode, useEffect } from "react";

interface SequenceProbe {
  diagram: () => ReturnType<Session["snapshot"]>;
  scene: () => ReturnType<Session["snapshot"]>;
  submitted: () => readonly (readonly Op[])[];
  select: (id: string) => void;
  update: (ops: readonly Op[]) => Promise<void>;
  rename: (id: string, label: string) => Promise<void>;
  bindingCounts: () => { acquired: number; released: number; replacements: number };
}
declare global {
  interface Window {
    __sequence?: SequenceProbe;
  }
}

const plugin = createSequencePlugin();
const plugins = [plugin];

function ActivateDrag(): null {
  const editor = useEditor();
  useEffect(() => {
    editor.execute("core.tool.set", { tool: sequenceTimelineTool }, "host");
    const probe = window.__sequence;
    if (probe) {
      probe.select = (id) => {
        editor.execute("core.select.set", { ids: [id] }, "host");
      };
    }
  }, [editor]);
  return null;
}

const seedNodes: readonly SceneNode[] = [
  {
    id: "p-app",
    type: "blanco.sequence.participant",
    v: 1,
    parentId: null,
    order: "a1",
    pose: { x: 60, y: 30, w: 120, h: 48, r: 0 },
    props: {},
    texts: { name: "App" },
    assetIds: [],
  },
  {
    id: "p-api",
    type: "blanco.sequence.participant",
    v: 1,
    parentId: null,
    order: "a2",
    pose: { x: 290, y: 30, w: 120, h: 48, r: 0 },
    props: {},
    texts: { name: "API" },
    assetIds: [],
  },
  {
    id: "p-db",
    type: "blanco.sequence.participant",
    v: 1,
    parentId: null,
    order: "a3",
    pose: { x: 520, y: 30, w: 120, h: 48, r: 0 },
    props: {},
    texts: { name: "DB" },
    assetIds: [],
  },
  {
    id: "ev-post",
    type: "blanco.sequence.event",
    v: 1,
    parentId: null,
    order: "b1",
    pose: { x: 120, y: 110, w: 230, h: 28, r: 0 },
    props: {
      kind: "sync",
      fromParticipantId: "p-app",
      toParticipantId: "p-api",
      callEventId: null,
      branchId: null,
    },
    texts: { label: "POST /favorites" },
    assetIds: [],
  },
  {
    id: "ev-lookup",
    type: "blanco.sequence.event",
    v: 1,
    parentId: null,
    order: "b2",
    pose: { x: 350, y: 160, w: 230, h: 28, r: 0 },
    props: {
      kind: "sync",
      fromParticipantId: "p-api",
      toParticipantId: "p-db",
      callEventId: null,
      branchId: null,
    },
    texts: { label: "Look up favorite" },
    assetIds: [],
  },
  {
    id: "frag-alt",
    type: "blanco.sequence.fragment",
    v: 1,
    parentId: null,
    order: "b3",
    pose: { x: 40, y: 210, w: 620, h: 170, r: 0 },
    props: {
      kind: "alt",
      branches: {
        b1: { label: "new favorite" },
        b2: { label: "already saved" },
      },
    },
    texts: { title: "alt" },
    assetIds: [],
  },
  {
    id: "ev-201",
    type: "blanco.sequence.event",
    v: 1,
    parentId: "frag-alt",
    order: "b1",
    pose: { x: 80, y: 55, w: 230, h: 28, r: 0 },
    props: {
      kind: "return",
      fromParticipantId: "p-api",
      toParticipantId: "p-app",
      callEventId: "ev-post",
      branchId: "b1",
    },
    texts: { label: "201 Created" },
    assetIds: [],
  },
  {
    id: "ev-200",
    type: "blanco.sequence.event",
    v: 1,
    parentId: "frag-alt",
    order: "b2",
    pose: { x: 80, y: 115, w: 230, h: 28, r: 0 },
    props: {
      kind: "return",
      fromParticipantId: "p-api",
      toParticipantId: "p-app",
      callEventId: "ev-post",
      branchId: "b2",
    },
    texts: { label: "200 OK" },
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
    tabId: "sequence",
  });
  const opened = await adapter.open({ boardId: "sequence-demo" });
  if (!opened.ok) throw new Error(opened.problem.message);
  const base = opened.value;
  const seed = base.submit(seedOps);
  if (!seed.ok) throw new Error(seed.problem.message);
  await seed.value.settled;

  const ops: (readonly Op[])[] = [];
  let acquired = 0,
    released = 0,
    replacements = 0;
  const session: Session = {
    ...base,
    text(at) {
      acquired++;
      const binding = base.text(at);
      return {
        ...binding,
        replace(from, to, value) {
          replacements++;
          if (value === "test delayed failure")
            return {
              ok: true,
              value: {
                txnId: "test",
                affected: [],
                local: "volatile",
                settled: Promise.resolve({
                  ok: false,
                  problem: {
                    code: "UNAVAILABLE",
                    message: "test write refused",
                    requestId: "test",
                    retryable: false,
                  },
                }),
              },
            };
          return binding.replace(from, to, value);
        },
        release() {
          released++;
          binding.release();
        },
      };
    },
    submit(txOps, metadata) {
      ops.push(txOps);
      return base.submit(txOps, metadata);
    },
  };
  const canvasSession = createSequenceCanvasSession(session);
  window.__sequence = {
    diagram: () => canvasSession.snapshot(),
    scene: () => base.snapshot(),
    submitted: () => ops,
    select: () => undefined,
    bindingCounts: () => ({ acquired, released, replacements }),
    async update(ops) {
      const tx = base.submit(ops);
      if (!tx.ok) throw Error(tx.problem.message);
      const settled = await tx.value.settled;
      if (!settled.ok) throw Error(settled.problem.message);
    },
    async rename(nodeId, value) {
      const binding = base.text({ nodeId, field: "label" });
      try {
        const tx = binding.replace(
          binding.anchorAt(0),
          binding.anchorAt(binding.read().length),
          value,
        );
        if (!tx.ok) throw Error(tx.problem.message);
        const settled = await tx.value.settled;
        if (!settled.ok) throw Error(settled.problem.message);
      } finally {
        binding.release();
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
            Saved Routes
          </span>
        </header>
        <BoardProvider session={canvasSession} plugins={plugins} selectTool={sequenceTimelineTool}>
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
